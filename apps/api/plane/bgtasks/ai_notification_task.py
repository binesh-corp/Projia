# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third party imports
from celery import shared_task

# Module imports
from plane.assistant import notify


# on the assistant's workers, so a slow model never delays the ordinary notifications
@shared_task(queue="assistant", ignore_result=True, soft_time_limit=120, time_limit=150)
def explain_notifications(notification_ids):
    notify.explain(notification_ids)
