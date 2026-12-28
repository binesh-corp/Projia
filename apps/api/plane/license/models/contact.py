# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import models

# Module imports
from plane.db.models import BaseModel


class ContactMessage(BaseModel):
    """What a visitor of the marketing site left for us to call or write back."""

    name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20)
    email = models.EmailField(blank=True, default="")
    message = models.TextField(blank=True, default="")
    # the language of the page, so the answer can be in the same one
    language = models.CharField(max_length=10, blank=True, default="")
    is_handled = models.BooleanField(default=False)

    class Meta:
        verbose_name = "Contact Message"
        verbose_name_plural = "Contact Messages"
        db_table = "contact_messages"
        ordering = ("-created_at",)

    def __str__(self) -> str:
        return str(self.id)
