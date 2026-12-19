from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_staff
from app.models import User
from app.models.finance import PaymentProvider
from app.schemas.differentiators import (
    PaymentLinkCreate,
    PaymentLinkCreated,
    WebhookResult,
)
from app.services import payments

router = APIRouter(tags=["payment links (sandbox)"])


async def raw_body(request: Request) -> bytes:
    """The signature covers the exact bytes, so they must not be parsed first."""
    return await request.body()


@router.post(
    "/enrollments/{enrollment_id}/payment-links",
    status_code=201,
    summary="Register a UPI link, so its payment can be matched",
)
def create_link(
    enrollment_id: UUID,
    body: PaymentLinkCreate,
    user: User = Depends(require_staff),
    db: Session = Depends(get_db),
) -> PaymentLinkCreated:
    link = payments.create_link(db, user, enrollment_id, body.provider, body.amount)
    db.commit()
    return PaymentLinkCreated.model_validate(link)


@router.post(
    "/webhooks/payments/{provider}",
    summary="For the gateway. Authenticated by its signature",
)
def receive_webhook(
    provider: PaymentProvider,
    request: Request,
    body: bytes = Depends(raw_body),
    db: Session = Depends(get_db),
) -> dict[str, WebhookResult]:
    result = payments.reconcile(db, provider, request.headers, body)
    db.commit()
    return {"status": result}
