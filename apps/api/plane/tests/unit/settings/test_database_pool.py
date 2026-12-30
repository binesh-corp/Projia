# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Unit tests for the optional psycopg connection pool settings."""

import importlib

import pytest

from plane.settings import common
from plane.settings.common import _database_pool_options


@pytest.fixture
def load_settings(monkeypatch):
    """Re-execute settings/common.py with the DATABASE_POOL env vars set."""
    keys = ("DATABASE_POOL", "DATABASE_POOL_MIN_SIZE", "DATABASE_POOL_MAX_SIZE")

    def _load(**env):
        for key in keys:
            monkeypatch.delenv(key, raising=False)
        for key, value in env.items():
            monkeypatch.setenv(key, value)
        return importlib.reload(common)

    yield _load
    monkeypatch.undo()
    importlib.reload(common)


@pytest.mark.unit
class TestDatabasePoolOptions:
    def test_off_by_default(self):
        assert _database_pool_options({}) is None
        assert _database_pool_options({"DATABASE_POOL": "0"}) is None
        assert _database_pool_options({"DATABASE_POOL": "false"}) is None

    def test_defaults_are_small_and_capped_at_10(self):
        assert _database_pool_options({"DATABASE_POOL": "1"}) == {"min_size": 2, "max_size": 10}
        assert _database_pool_options({"DATABASE_POOL": "on", "DATABASE_POOL_MIN_SIZE": "4"}) == {
            "min_size": 4,
            "max_size": 10,
        }
        # max size is capped per process
        assert _database_pool_options({"DATABASE_POOL": "true", "DATABASE_POOL_MAX_SIZE": "99"}) == {
            "min_size": 2,
            "max_size": 10,
        }

    def test_invalid_or_inconsistent_sizes_are_normalized(self):
        assert _database_pool_options(
            {"DATABASE_POOL": "1", "DATABASE_POOL_MIN_SIZE": "nope", "DATABASE_POOL_MAX_SIZE": "5"}
        ) == {"min_size": 2, "max_size": 5}
        assert _database_pool_options(
            {"DATABASE_POOL": "1", "DATABASE_POOL_MIN_SIZE": "8", "DATABASE_POOL_MAX_SIZE": "3"}
        ) == {"min_size": 3, "max_size": 3}
        assert _database_pool_options({"DATABASE_POOL": "1", "DATABASE_POOL_MAX_SIZE": "0"}) == {
            "min_size": 1,
            "max_size": 1,
        }

    def test_settings_off_has_no_pool(self, load_settings):
        databases = load_settings().DATABASES

        for config in databases.values():
            assert "pool" not in config.get("OPTIONS", {})

    def test_settings_on_enables_pool_and_keeps_conn_max_age_zero(self, load_settings):
        databases = load_settings(DATABASE_POOL="1", DATABASE_POOL_MIN_SIZE="3", DATABASE_POOL_MAX_SIZE="7").DATABASES

        assert databases
        for config in databases.values():
            assert config["OPTIONS"]["pool"] == {"min_size": 3, "max_size": 7}
            assert config.get("CONN_MAX_AGE", 0) == 0
