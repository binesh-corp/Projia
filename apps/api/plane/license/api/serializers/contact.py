# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import re

# Third party imports
from rest_framework import serializers

# Module imports
from plane.license.models import ContactMessage

MESSAGE_LIMIT = 2000


class ContactMessageCreateSerializer(serializers.ModelSerializer):
    """The visitor's side: only what the form asks for."""

    message = serializers.CharField(required=False, allow_blank=True, max_length=MESSAGE_LIMIT)
    # longer than the column: the spaces and signs people type are taken out first
    phone = serializers.CharField(max_length=40)

    class Meta:
        model = ContactMessage
        fields = ["name", "phone", "email", "message", "language"]

    def validate_phone(self, value):
        """Keep the number the way it is dialled, whatever digits it was typed with."""
        phone = re.sub(r"[\s()./\-\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", value)
        if not re.fullmatch(r"\+?\d{7,15}", phone):
            raise serializers.ValidationError("شمارهٔ تماس معتبر نیست.")
        plus, digits = ("+", phone[1:]) if phone.startswith("+") else ("", phone)
        return plus + "".join(str(int(digit)) for digit in digits)


class ContactMessageSerializer(serializers.ModelSerializer):
    """The instance admin's side. Only the handled mark can change."""

    class Meta:
        model = ContactMessage
        fields = ["id", "name", "phone", "email", "message", "language", "is_handled", "created_at"]
        read_only_fields = ["id", "name", "phone", "email", "message", "language", "created_at"]
