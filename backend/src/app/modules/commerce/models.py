from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.courses.models import Course
from app.modules.users.models import User

PAYMENT_PROVIDERS: tuple[str, ...] = ("ESEWA", "KHALTI", "MANUAL_BANK")
ORDER_STATUSES: tuple[str, ...] = ("PENDING", "PAID", "FAILED", "REFUNDED", "CANCELLED")
TRANSACTION_STATUSES: tuple[str, ...] = ("PENDING", "SUCCEEDED", "FAILED", "REFUNDED")


class Order(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Paid course order tracked across gateway initiation, verification, and refunds."""

    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("amount_npr > 0", name="amount_positive"),
        CheckConstraint(
            "provider IN ('ESEWA', 'KHALTI', 'MANUAL_BANK')",
            name="provider_valid",
        ),
        CheckConstraint(
            "status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'CANCELLED')",
            name="status_valid",
        ),
        Index("ix_orders_user_created", "user_id", text("created_at DESC")),
        Index("ix_orders_status_created", "status", text("created_at DESC")),
    )

    order_number: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    course_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("courses.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    amount_npr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3),
        nullable=False,
        default="NPR",
        server_default="NPR",
    )
    provider: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="PENDING",
        server_default="PENDING",
    )
    manual_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    manual_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    verified_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    refunded_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    refund_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    user: Mapped[User] = relationship("User", foreign_keys=[user_id], lazy="selectin")
    course: Mapped[Course] = relationship("Course", foreign_keys=[course_id], lazy="selectin")
    transactions: Mapped[list["PaymentTransaction"]] = relationship(
        "PaymentTransaction",
        back_populates="order",
        cascade="all, delete-orphan",
        order_by="PaymentTransaction.created_at",
    )


class PaymentTransaction(UUIDPrimaryKeyMixin, Base):
    """Append-only ledger of payment gateway & manual verification events."""

    __tablename__ = "payment_transactions"
    __table_args__ = (
        CheckConstraint(
            "provider IN ('ESEWA', 'KHALTI', 'MANUAL_BANK')",
            name="provider_valid",
        ),
        CheckConstraint(
            "status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED')",
            name="status_valid",
        ),
        Index("ix_payment_transactions_order_created", "order_id", "created_at"),
    )

    order_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider: Mapped[str] = mapped_column(String(20), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(160), nullable=False, unique=True)
    provider_ref: Mapped[str | None] = mapped_column(String(160), nullable=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    amount_npr: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    raw_response: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    order: Mapped[Order] = relationship("Order", back_populates="transactions")
