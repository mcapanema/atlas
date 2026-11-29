"""Caps and name cleanup shared by every connector's mapper."""

import re

# people.name is String(255): a longer name would fail the insert on PostgreSQL.
_NAME_MAX = 255
_EMAIL_MAX = 320

# events.detail is String(255): a longer label name or identifier would fail
# the insert on PostgreSQL.
_DETAIL_MAX = 255

# A handle's word separators. Hyphens are left alone: "Ana-Maria" is a real name.
_HANDLE_SEPARATORS = re.compile(r"[._]+")


def _readable_name(name: str) -> str:
    # A tracker's name can be the user's email until they set a full name (or
    # a handle someone typed in). A name with a space is already real — leave it.
    if " " in name.strip():
        return name
    words = _HANDLE_SEPARATORS.split(name.split("@", 1)[0])
    readable = " ".join(w[:1].upper() + w[1:] for w in words if w)
    return readable or name


def _detail(text: str) -> str:
    return text[:_DETAIL_MAX]
