"""Background rewrite of snapshot history after a metric-rule change.

One in-process asyncio task (ADR-0002: no queue). A new schedule stops
the running task and restarts with the union of pending scopes, so the
latest rules always win. Each scope is rewritten in its own session and
transaction: a stop or failure never leaves a scope half old, half new.
A stop never cancels the task: a cancel does not stop a statement already
running in aiosqlite's worker thread, and can leak the connection with its
write transaction open, so every later commit fails with "database is
locked". The task stops at the next scope boundary instead, and a stopped
run never writes a finish status, so it can't clobber the restarted run's.
The organization row's recompute status is the durable record — the
lifespan resumes any organization a restart left "running".

ponytail: one runner per process with a global cancel-and-restart. Move to
a job table + worker if recomputes outgrow one process.
"""

import asyncio
import logging
from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.deps import metric_rules_service_for, snapshot_service_for
from app.application.metric_rules.service import ScopeRef

logger = logging.getLogger(__name__)


def _scope_key(scope: ScopeRef) -> str:
    return f"{scope.team_id}:{scope.project_id}"


class RecomputeRunner:
    """Runs snapshot-history recomputes one task at a time."""

    def __init__(self, sessionmaker: async_sessionmaker[AsyncSession]) -> None:
        self._sessionmaker = sessionmaker
        self._pending: dict[UUID, set[ScopeRef]] = {}
        self._task: asyncio.Task[None] | None = None
        self._stop = asyncio.Event()  # the running task's; each run gets its own
        self._lock = asyncio.Lock()

    async def schedule(self, organization_id: UUID, scopes: Iterable[ScopeRef]) -> None:
        """Queue `scopes` and (re)start the run; returns without waiting for it."""
        async with self.paused() as queue:
            queue(organization_id, scopes)

    @asynccontextmanager
    async def paused(self) -> AsyncIterator[Callable[[UUID, Iterable[ScopeRef]], None]]:
        """Stop the running task (keeping its pending scopes) while the caller saves.

        SQLite allows one writer and a scope rewrite holds the write lock until
        it commits, so a save must stop the run BEFORE it writes: it waits for
        the running scope (or finish) to commit, never cancels it. The body
        calls the yielded `queue(organization_id, scopes)` after committing;
        on exit — even if the body raised — the run restarts with every
        pending scope.
        """
        async with self._lock:
            try:
                await self._halt()
                yield self._queue
            finally:  # also when the caller is cancelled while _halt() still waits
                if self._pending:
                    self._start()

    def _queue(self, organization_id: UUID, scopes: Iterable[ScopeRef]) -> None:
        self._pending.setdefault(organization_id, set()).update(scopes)

    async def resume(self) -> None:
        """Re-run every organization a restart left mid-recompute (lifespan)."""
        try:
            async with self._sessionmaker() as session:
                service = metric_rules_service_for(session)
                plans = [
                    (organization_id, await service.organization_scopes(organization_id))
                    for organization_id in await service.running_organizations()
                ]
        except Exception:
            logger.exception("Could not resume pending metric-rule recomputes")
            return
        for organization_id, scopes in plans:
            await self.schedule(organization_id, scopes)

    async def wait_idle(self) -> None:
        """Until no run is in flight (tests, shutdown), a `paused()` body included."""
        async with self._lock:  # a paused() body restarts the run before it releases this
            pass
        while (task := self._task) is not None and not task.done():
            await asyncio.gather(task, return_exceptions=True)

    async def close(self) -> None:
        """Cancel the run at shutdown, so a hung scope can't block it.

        The one safe cancel: the engine is disposed right after, so a
        connection the cancel leaks dies with it.
        """
        async with self._lock:
            task = self._task
            if task is not None and not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)

    async def _halt(self) -> None:
        """Ask the running task to stop at its next scope boundary; wait until it has."""
        task = self._task
        if task is not None and not task.done():
            self._stop.set()
            # wait, not gather: a cancelled caller must not cancel the task.
            await asyncio.wait([task])

    def _start(self) -> None:
        """Start a run; after the previous one, if a cancelled caller left it stopping."""
        self._stop = asyncio.Event()
        self._task = asyncio.create_task(self._run(self._stop, self._task))

    async def _run(self, stop: asyncio.Event, previous: asyncio.Task[None] | None) -> None:
        if previous is not None:
            await asyncio.wait([previous])
        for organization_id in list(self._pending):
            error = await self._rewrite(organization_id, stop)
            if self._pending[organization_id] and error is None:
                return  # stopped mid-organization: the restarted run finishes it
            try:
                await self._finish(organization_id, error=error)
            except Exception:
                logger.exception("Could not record the recompute result for %s", organization_id)
            del self._pending[organization_id]
            if stop.is_set():
                return

    async def _rewrite(self, organization_id: UUID, stop: asyncio.Event) -> str | None:
        """Rewrite the pending scopes until asked to stop; the error message, if one failed."""
        scopes = self._pending[organization_id]
        try:
            for scope in sorted(scopes, key=_scope_key):
                if stop.is_set():
                    return None
                await self._recompute(scope)
                scopes.discard(scope)
        except Exception as exc:
            logger.exception("Metric-rule recompute failed for organization %s", organization_id)
            return str(exc) or type(exc).__name__
        return None

    async def _recompute(self, scope: ScopeRef) -> None:
        async with self._sessionmaker() as session:
            await snapshot_service_for(session).recompute_scope(
                team_id=scope.team_id, project_id=scope.project_id
            )
            await session.commit()

    async def _finish(self, organization_id: UUID, *, error: str | None) -> None:
        async with self._sessionmaker() as session:
            await metric_rules_service_for(session).finish_recompute(organization_id, error=error)
            await session.commit()


def get_recompute_runner(request: Request) -> RecomputeRunner:
    runner: RecomputeRunner | None = getattr(request.app.state, "recompute_runner", None)
    if runner is None:  # no lifespan ran (tests): create on first use
        runner = RecomputeRunner(request.app.state.sessionmaker)
        request.app.state.recompute_runner = runner
    return runner


RecomputeRunnerDep = Annotated[RecomputeRunner, Depends(get_recompute_runner)]
