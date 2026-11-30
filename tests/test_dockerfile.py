import json
import re
from pathlib import Path


def test_uvicorn_replaces_the_shell_so_docker_stop_reaches_it() -> None:
    # `sh -c "a && b"` keeps sh as PID 1, and sh doesn't pass SIGTERM on: uvicorn
    # would die without its lifespan shutdown and leave data/atlas.db.lease behind,
    # refusing the next start for LEASE_TTL_SECONDS.
    cmd = re.search(r"^CMD (.+)$", Path("Dockerfile").read_text(), re.MULTILINE)
    assert cmd is not None
    assert "&& exec uvicorn " in json.loads(cmd.group(1))[-1]


def test_uvicorn_bounds_graceful_shutdown_below_docker_stop_timeout() -> None:
    # uvicorn runs the lifespan shutdown (lease.release()) only after open
    # connections close; a long request (an LLM call) can outlast Docker's 10 s SIGKILL, which
    # leaves data/atlas.db.lease behind.
    for path in ("Dockerfile", "Makefile"):
        for line in Path(path).read_text().splitlines():
            if "uvicorn app.main:app" in line:
                match = re.search(r"--timeout-graceful-shutdown (\d+)", line)
                assert match is not None, f"{path}: {line.strip()}"
                assert int(match.group(1)) < 10


def test_compose_pins_the_hostname_so_a_recreated_container_takes_over_the_lease() -> None:
    # The lease's machine id in a container is its hostname, which defaults to
    # the container id and changes on every recreate: a killed container's lease
    # then looked like another live host's and refused `make docker-up` for
    # LEASE_TTL_SECONDS. A fixed hostname makes a recreate behave like a restart.
    assert re.search(r"^    hostname: \S+$", Path("docker-compose.yml").read_text(), re.MULTILINE)
