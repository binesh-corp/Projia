# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import base64
import binascii
import struct

# Third party imports
from rest_framework import serializers

# Module imports
from plane.license.models import Instance
from plane.app.serializers import BaseSerializer
from plane.app.serializers import UserAdminLiteSerializer

FAVICON_SIZES = ("32", "180", "512")
FAVICON_DATA_URL_PREFIX = "data:image/png;base64,"
FAVICON_MAX_BYTES = 512 * 1024
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _png_dimensions(data: bytes) -> tuple[int, int] | None:
    """Width and height from the IHDR chunk, None when the bytes are not a PNG"""
    if len(data) < 24 or not data.startswith(PNG_SIGNATURE) or data[12:16] != b"IHDR":
        return None
    return struct.unpack(">II", data[16:24])


def validate_favicon_payload(value):
    """A favicon is None (no custom icon) or one square PNG data url per standard size"""
    if value is None:
        return None
    if not isinstance(value, dict) or set(value.keys()) != set(FAVICON_SIZES):
        raise serializers.ValidationError(f"favicon must contain exactly the sizes {', '.join(FAVICON_SIZES)}")

    for size in FAVICON_SIZES:
        encoded = value[size]
        if not isinstance(encoded, str) or not encoded.startswith(FAVICON_DATA_URL_PREFIX):
            raise serializers.ValidationError(f"favicon {size} must be a PNG data url")
        try:
            data = base64.b64decode(encoded[len(FAVICON_DATA_URL_PREFIX) :], validate=True)
        except (binascii.Error, ValueError):
            raise serializers.ValidationError(f"favicon {size} is not valid base64")
        if len(data) > FAVICON_MAX_BYTES:
            raise serializers.ValidationError(f"favicon {size} is larger than 512 KB")
        dimensions = _png_dimensions(data)
        if dimensions != (int(size), int(size)):
            raise serializers.ValidationError(f"favicon {size} must be a {size}x{size} PNG")
    return value


class InstanceSerializer(BaseSerializer):
    primary_owner_details = UserAdminLiteSerializer(source="primary_owner", read_only=True)

    class Meta:
        model = Instance
        fields = "__all__"
        read_only_fields = ["id", "email", "last_checked_at", "is_setup_done"]

    def validate_favicon(self, value):
        return validate_favicon_payload(value)
