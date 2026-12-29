# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Provider adapter registry. Add a provider here; the core never branches on provider name."""

from .base import BaseGitProvider


def get_provider(connection) -> BaseGitProvider:
    from .gitea import GiteaProvider
    from .github import GitHubProvider
    from .gitlab import GitLabProvider

    mapping = {
        "github": GitHubProvider,
        "gitlab": GitLabProvider,
        "gitea": GiteaProvider,
    }
    cls = mapping.get(connection.provider)
    if cls is None:
        raise ValueError(f"Unknown git provider: {connection.provider}")
    return cls(connection)


def provider_capabilities(provider: str) -> dict:
    from .gitea import GiteaProvider
    from .github import GitHubProvider
    from .gitlab import GitLabProvider

    mapping = {"github": GitHubProvider, "gitlab": GitLabProvider, "gitea": GiteaProvider}
    cls = mapping.get(provider)
    return dict(cls.CAPABILITIES) if cls else {}


def all_capabilities() -> dict:
    return {name: provider_capabilities(name) for name in ("github", "gitlab", "gitea")}
