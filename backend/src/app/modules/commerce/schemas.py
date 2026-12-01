from datetime import datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

PaymentProvider = Literal["ESEWA", "KHALTI", "MANUAL_BANK"]
OrderStatus = Literal["PENDING", "PAID", "FAILED", "REFUNDED", "CANCELLED"]
TransactionStatus = Literal["PENDING", "SUCCEEDED", "FAILED", "REFUNDED"]


class OrderCreateRequest(BaseModel):
    """Request payload to initiate a paid course order."""

    course_id: UUID
    provider: PaymentProvider
    manual_reference: str | None = Field(default=None, max_length=120)
    manual_note: str | None = Field(default=None, max_length=500)


class ManualProofRequest(BaseModel):
    """Student submission of manual bank transfer reference/voucher."""

    manual_reference: str = Field(min_length=3, max_length=120)
    manual_note: str | None = Field(default=None, max_length=500)


class ManualBankInstructions(BaseModel):
    """Bank account details displayed for manual bank transfer orders."""

    bank_name: str
    account_name: str
    account_number: str
    branch: str
    reference_code: str
    amount_npr: Decimal


class PaymentTransactionResponse(BaseModel):
    """Public/admin summary of a payment transaction event."""

    id: UUID
    provider: PaymentProvider
    provider_ref: str | None
    event_type: str
    status: TransactionStatus
    amount_npr: Decimal
    created_at: datetime


class OrderResponse(BaseModel):
    """Order summary returned to students and admins."""

    id: UUID
    order_number: str
    user_id: UUID
    course_id: UUID
    course_slug: str
    course_title: str
    amount_npr: Decimal
    currency: str
    provider: PaymentProvider
    status: OrderStatus
    manual_reference: str | None = None
    manual_note: str | None = None
    paid_at: datetime | None = None
    refunded_at: datetime | None = None
    refund_reason: str | None = None
    created_at: datetime
    updated_at: datetime
    user_name: str | None = None
    user_email: str | None = None
    transactions: list[PaymentTransactionResponse] = Field(default_factory=list)


class OrderInitiationResponse(BaseModel):
    """Order creation response containing gateway-specific checkout instructions."""

    order: OrderResponse
    redirect_url: str | None = None
    form_action_url: str | None = None
    form_fields: dict[str, str] | None = None
    manual_instructions: ManualBankInstructions | None = None


class PaymentVerifyRequest(BaseModel):
    """Callback verification payload submitted by frontend or gateway."""

    order_id: UUID | None = None
    data: str | None = None
    pidx: str | None = None
    raw_params: dict[str, Any] = Field(default_factory=dict)


class PaymentVerifyResponse(BaseModel):
    """Outcome of payment verification or idempotent webhook processing."""

    order: OrderResponse
    enrollment_id: UUID | None = None
    already_processed: bool = False


class AdminOrderVerifyManualRequest(BaseModel):
    """Optional admin note when approving a manual bank transfer."""

    note: str | None = Field(default=None, max_length=500)


class AdminOrderRejectManualRequest(BaseModel):
    """Reason provided when rejecting a manual bank transfer."""

    reason: str | None = Field(default=None, max_length=500)


class AdminOrderRefundRequest(BaseModel):
    """Required reason when refunding a paid order."""

    reason: str = Field(min_length=3, max_length=500)
