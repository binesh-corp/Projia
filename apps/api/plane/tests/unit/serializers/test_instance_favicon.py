# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import base64
import struct
import zlib

import pytest

from plane.license.api.serializers.instance import InstanceSerializer, FAVICON_DATA_URL_PREFIX


def _png(width: int, height: int) -> bytes:
    """A minimal valid PNG of the given size (single black row per line, no real pixels needed)"""

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    raw = b"".join(b"\x00" + b"\x00" * width for _ in range(height))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


def _data_url(width: int, height: int) -> str:
    return FAVICON_DATA_URL_PREFIX + base64.b64encode(_png(width, height)).decode()


def _favicon(**overrides):
    payload = {"32": _data_url(32, 32), "180": _data_url(180, 180), "512": _data_url(512, 512)}
    payload.update(overrides)
    return payload


def _validate(value):
    serializer = InstanceSerializer(data={"favicon": value}, partial=True)
    is_valid = serializer.is_valid()
    return is_valid, serializer.errors


@pytest.mark.unit
class TestInstanceFaviconValidation:
    def test_accepts_all_three_square_pngs(self):
        is_valid, errors = _validate(_favicon())
        assert is_valid, errors

    def test_accepts_null_to_clear_the_favicon(self):
        is_valid, errors = _validate(None)
        assert is_valid, errors

    def test_rejects_missing_size(self):
        payload = _favicon()
        del payload["180"]
        is_valid, errors = _validate(payload)
        assert not is_valid
        assert "favicon" in errors

    def test_rejects_unknown_size(self):
        is_valid, errors = _validate(_favicon(**{"64": _data_url(64, 64)}))
        assert not is_valid
        assert "favicon" in errors

    def test_rejects_non_png_data_url(self):
        is_valid, errors = _validate(_favicon(**{"32": "data:image/svg+xml;base64,PHN2Zz4="}))
        assert not is_valid
        assert "favicon" in errors

    def test_rejects_wrong_dimensions(self):
        is_valid, errors = _validate(_favicon(**{"32": _data_url(64, 64)}))
        assert not is_valid
        assert "favicon" in errors

    def test_rejects_invalid_base64(self):
        is_valid, errors = _validate(_favicon(**{"32": FAVICON_DATA_URL_PREFIX + "!!not-base64!!"}))
        assert not is_valid
        assert "favicon" in errors

    def test_rejects_bytes_that_are_not_png(self):
        not_png = FAVICON_DATA_URL_PREFIX + base64.b64encode(b"GIF89a" + b"\x00" * 32).decode()
        is_valid, errors = _validate(_favicon(**{"32": not_png}))
        assert not is_valid
        assert "favicon" in errors

    def test_rejects_non_object_payload(self):
        is_valid, errors = _validate("data:image/png;base64,AAAA")
        assert not is_valid
        assert "favicon" in errors
