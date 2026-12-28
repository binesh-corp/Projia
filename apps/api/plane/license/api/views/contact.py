# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Messages from the contact form of the marketing site."""

# Third party imports
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

# Module imports
from plane.billing.models import FeatureFlag
from plane.license.api.serializers import ContactMessageCreateSerializer, ContactMessageSerializer
from plane.license.api.views.base import BaseAPIView
from plane.license.models import ContactMessage

FLAG_CODE = "contact_form"


def form_enabled() -> bool:
    # a visitor has no workspace and no plan, so only the system default counts
    flag = FeatureFlag.objects.filter(code=FLAG_CODE).first()
    return flag is not None and flag.on_by_default


class ContactFormThrottle(AnonRateThrottle):
    # its own budget: enough to correct a mistake, too little to fill the list
    scope = "contact_form"
    rate = "5/minute"


class ContactFormEndpoint(BaseAPIView):
    """Open to visitors, and write only: nothing that was sent can be read here."""

    # no session is read, so a signed-in visitor meets the same limit as any other
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ContactFormThrottle]

    def post(self, request):
        if not form_enabled():
            return Response({"error": "فرم تماس در دسترس نیست."}, status=status.HTTP_404_NOT_FOUND)
        serializer = ContactMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # People never see this field. A program that fills it in gets the usual answer and is not kept.
        if not request.data.get("website"):
            serializer.save()
        return Response(status=status.HTTP_201_CREATED)


class ContactMessageEndpoint(BaseAPIView):
    """The list in god mode, for instance admins (the default permission of the base view)."""

    def get(self, request):
        messages = ContactMessage.objects.order_by("-created_at", "id")
        handled = request.GET.get("is_handled")
        if handled in ("true", "false"):
            messages = messages.filter(is_handled=handled == "true")
        return self.paginate(
            request=request,
            queryset=messages,
            on_results=lambda page: ContactMessageSerializer(page, many=True).data,
            default_per_page=20,
            max_per_page=100,
        )

    def patch(self, request, pk):
        message = ContactMessage.objects.get(pk=pk)
        serializer = ContactMessageSerializer(message, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        # personal data: a deleted message leaves the database, it is not only hidden
        ContactMessage.objects.get(pk=pk).delete(soft=False)
        return Response(status=status.HTTP_204_NO_CONTENT)
