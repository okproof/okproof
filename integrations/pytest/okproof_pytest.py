"""Opt-in pytest plugin that copies per-case markers into JUnit XML."""

from argparse import ArgumentTypeError
import re
from urllib.parse import urlsplit

import pytest


_CRITERION = re.compile(r"[A-Za-z0-9_-]+\.[a-z0-9-]+")
_COMMIT = re.compile(r"[0-9a-fA-F]{7,64}")


def _commit(value):
    if not _COMMIT.fullmatch(value):
        raise ArgumentTypeError("expected an explicitly tested commit (7 to 64 hexadecimal digits)")
    return value.lower()


def _origin(value):
    error = "expected an HTTP(S) origin without credentials, a path, query, or fragment"
    if len(value) > 2048 or any(ord(c) <= 32 or c in "\\?#" for c in value):
        raise ArgumentTypeError(error)
    try:
        url = urlsplit(value)
        url.port  # Validates a supplied port.
    except ValueError:
        raise ArgumentTypeError(error) from None
    if (url.scheme not in ("http", "https") or not url.hostname
            or url.username is not None or url.path not in ("", "/")):
        raise ArgumentTypeError(error)
    return f"{url.scheme}://{url.netloc}"


def pytest_addoption(parser):
    group = parser.getgroup("okproof")
    group.addoption("--okproof-tested-commit", type=_commit, help="Commit actually tested, recorded in JUnit")
    group.addoption("--okproof-tested-origin", type=_origin, help="HTTP(S) origin actually tested, recorded in JUnit")


def pytest_configure(config):
    config.addinivalue_line("markers", "okproof(*ids): claim named okproof acceptance criteria")


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(config, items):
    # Testcase properties travel with each report; suite properties are not
    # reliably forwarded from workers by pytest-xdist.
    metadata = [
        ("okproof.commit", config.getoption("--okproof-tested-commit")),
        ("okproof.url", config.getoption("--okproof-tested-origin")),
    ]
    for item in items:
        requested = []
        for mark in item.iter_markers("okproof"):
            if mark.kwargs or not mark.args or any(
                not isinstance(value, str) or not _CRITERION.fullmatch(value) for value in mark.args
            ):
                raise pytest.UsageError("okproof markers take one or more literal criterion IDs, such as '7.login'")
            requested.extend(("okproof", value) for value in mark.args)
        for name, value in metadata:
            if value is None:
                continue
            if any(key == name and old != value for key, old in item.user_properties):
                raise pytest.UsageError(f"conflicting {name} testcase property")
            requested.append((name, value))
        for prop in requested:
            if prop not in item.user_properties:
                item.user_properties.append(prop)
