# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Provider-agnostic Git integration layer.

Webhook-first and API-only: every read and write goes through the provider's
official REST API using the SSRF-safe outbound client. Nothing is cloned.
"""

from .base import (
    BaseGitProvider,
    NormalizedEvent,
    ProviderError,
    ProviderAuthError,
    ProviderNotFound,
    ProviderRateLimited,
)
from .registry import get_provider, provider_capabilities

__all__ = [
    "BaseGitProvider",
    "NormalizedEvent",
    "ProviderError",
    "ProviderAuthError",
    "ProviderNotFound",
    "ProviderRateLimited",
    "get_provider",
    "provider_capabilities",
]
