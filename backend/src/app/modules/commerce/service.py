from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any, cast
from uuid import UUID

import structlog
from arq.connections import ArqRedis
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationAppError,
)
from app.core.pagination import Page, PageMeta, PaginationParams
from app.modules.audit.service import record_audit_event
from app.modules.commerce.gateways import (
    decode_esewa_callback_data,
    get_payment_gateway,
)
from app.modules.commerce.models import Order, PaymentTransaction
from app.modules.commerce.schemas import (
    AdminOrderRefundRequest,
    AdminOrderRejectManualRequest,
    AdminOrderVerifyManualRequest,
    ManualProofRequest,
    OrderCreateRequest,
    OrderInitiationResponse,
    OrderResponse,
    OrderStatus,
    PaymentProvider,
    PaymentTransactionResponse,
    PaymentVerifyRequest,
    PaymentVerifyResponse,
    TransactionStatus,
)
from app.modules.courses.models import Course
from app.modules.enrollments.models import Enrollment
from app.modules.notifications.service import enqueue_email
from app.modules.notifications.templates import (
    build_order_refunded_email,
    build_payment_receipt_email,
)
from app.modules.users.models import User

logger = structlog.get_logger(__name__)


def _to_transaction_response(tx: PaymentTransaction) -> PaymentTransactionResponse:
    return PaymentTransactionResponse(
        id=tx.id,
        provider=cast(PaymentProvider, tx.provider),
        provider_ref=tx.provider_ref,
        event_type=tx.event_type,
        status=cast(TransactionStatus, tx.status),
        amount_npr=tx.amount_npr,
        created_at=tx.created_at,
    )


def to_order_response(order: Order, *, include_user: bool = False) -> OrderResponse:
    """Serialize an Order ORM instance into an OrderResponse."""
    return OrderResponse(
        id=order.id,
        order_number=order.order_number,
        user_id=order.user_id,
        course_id=order.course_id,
        course_slug=order.course.slug,
        course_title=order.course.title,
        amount_npr=order.amount_npr,
        currency=order.currency,
        provider=cast(PaymentProvider, order.provider),
        status=cast(OrderStatus, order.status),
        manual_reference=order.manual_reference,
        manual_note=order.manual_note,
        paid_at=order.paid_at,
        refunded_at=order.refunded_at,
        refund_reason=order.refund_reason,
        created_at=order.created_at,
        updated_at=order.updated_at,
        user_name=order.user.full_name if include_user else None,
        user_email=order.user.email if include_user else None,
        transactions=[_to_transaction_response(tx) for tx in (order.transactions or [])],
    )


async def _unlock_enrollment_for_paid_order(
    db: AsyncSession,
    *,
    order: Order,
) -> Enrollment:
    """Create or reactivate an ACTIVE enrollment linked to a paid order."""
    existing = (
        await db.execute(
            select(Enrollment)
            .where(
                Enrollment.user_id == order.user_id,
                Enrollment.course_id == order.course_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()

    now = datetime.now(UTC)
    if existing is not None:
        existing.status = "ACTIVE"
        existing.order_id = order.id
        existing.revoked_at = None
        if existing.enrolled_at is None:
            existing.enrolled_at = now
        return existing

    enrollment = Enrollment(
        id=uuid7(),
        user_id=order.user_id,
        course_id=order.course_id,
        order_id=order.id,
        status="ACTIVE",
        progress_percent=0,
        enrolled_at=now,
    )
    db.add(enrollment)
    return enrollment


async def _record_transaction_if_absent(
    db: AsyncSession,
    *,
    order_id: UUID,
    provider: str,
    idempotency_key: str,
    provider_ref: str | None,
    event_type: str,
    status: str,
    amount_npr: Any,
    raw_response: dict[str, Any],
) -> PaymentTransaction:
    existing = (
        await db.execute(
            select(PaymentTransaction).where(
                PaymentTransaction.idempotency_key == idempotency_key
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing

    tx = PaymentTransaction(
        id=uuid7(),
        order_id=order_id,
        provider=provider,
        idempotency_key=idempotency_key,
        provider_ref=provider_ref,
        event_type=event_type,
        status=status,
        amount_npr=amount_npr,
        raw_response=raw_response,
    )
    db.add(tx)
    return tx


async def create_order(
    db: AsyncSession,
    *,
    payload: OrderCreateRequest,
    user: User,
    settings: Settings,
    ip_address: str | None = None,
) -> OrderInitiationResponse:
    """Create a PENDING paid course order and initiate payment with the chosen gateway."""
    course = (
        await db.execute(
            select(Course).where(
                Course.id == payload.course_id,
                Course.is_published.is_(True),
                Course.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if course is None:
        raise NotFoundError("Course not found", code="COURSE_NOT_FOUND")

    if course.is_free or course.price_npr <= 0:
        raise ValidationAppError(
            "Free courses do not require a paid order",
            code="FREE_COURSE_NO_ORDER",
        )

    active_enrollment = (
        await db.execute(
            select(Enrollment).where(
                Enrollment.user_id == user.id,
                Enrollment.course_id == course.id,
                Enrollment.status == "ACTIVE",
            )
        )
    ).scalar_one_or_none()
    if active_enrollment is not None:
        raise ConflictError(
            "You are already enrolled in this course",
            code="ALREADY_ENROLLED",
        )

    order_id = uuid7()
    order_number = f"ORD-{datetime.now(UTC):%Y%m%d}-{str(order_id).split('-')[0].upper()}"
    order = Order(
        id=order_id,
        order_number=order_number,
        user_id=user.id,
        course_id=course.id,
        amount_npr=course.price_npr,
        currency=course.currency,
        provider=payload.provider,
        status="PENDING",
        manual_reference=(
            payload.manual_reference.strip() if payload.manual_reference else None
        ),
        manual_note=payload.manual_note.strip() if payload.manual_note else None,
    )
    db.add(order)
    await db.flush()

    gateway = get_payment_gateway(payload.provider, settings)
    base_frontend = settings.FRONTEND_URL.rstrip("/")
    return_url = (
        f"{base_frontend}/payments/callback?provider={payload.provider.lower()}&order_id={order.id}"
    )
    failure_url = f"{base_frontend}/courses/{course.slug}/checkout?error=payment_failed"

    init_result = await gateway.initiate_payment(
        order=order,
        course=course,
        user=user,
        return_url=return_url,
        failure_url=failure_url,
    )

    await _record_transaction_if_absent(
        db,
        order_id=order.id,
        provider=order.provider,
        idempotency_key=f"init:{order.id}",
        provider_ref=init_result.provider_ref,
        event_type="INITIATE",
        status="PENDING",
        amount_npr=order.amount_npr,
        raw_response=init_result.raw_response or {},
    )
    await record_audit_event(
        db,
        actor_id=user.id,
        action="order.created",
        resource_type="order",
        resource_id=str(order.id),
        metadata={
            "order_number": order.order_number,
            "course_id": str(course.id),
            "provider": order.provider,
            "amount_npr": str(order.amount_npr),
        },
        ip_address=ip_address,
    )
    await db.commit()

    refreshed = await _load_order(db, order.id)
    return OrderInitiationResponse(
        order=to_order_response(refreshed),
        redirect_url=init_result.redirect_url,
        form_action_url=init_result.form_action_url,
        form_fields=init_result.form_fields,
        manual_instructions=init_result.manual_instructions,
    )


async def _load_order(db: AsyncSession, order_id: UUID, *, for_update: bool = False) -> Order:
    stmt = (
        select(Order)
        .options(
            selectinload(Order.course),
            selectinload(Order.user),
            selectinload(Order.transactions),
        )
        .where(Order.id == order_id)
    )
    if for_update:
        stmt = stmt.with_for_update(of=Order)
    order = (await db.execute(stmt)).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Order not found", code="ORDER_NOT_FOUND")
    return order


async def submit_manual_proof(
    db: AsyncSession,
    *,
    order_id: UUID,
    payload: ManualProofRequest,
    user: User,
    ip_address: str | None = None,
) -> OrderResponse:
    """Attach or update a bank transfer reference on a PENDING MANUAL_BANK order."""
    order = await _load_order(db, order_id, for_update=True)
    if order.user_id != user.id:
        raise ForbiddenError("Not authorized to update this order", code="FORBIDDEN")
    if order.provider != "MANUAL_BANK":
        raise ValidationAppError(
            "Manual proof is only applicable to MANUAL_BANK orders",
            code="INVALID_PROVIDER",
        )
    if order.status != "PENDING":
        raise ConflictError(
            "Only pending orders can accept transfer proof",
            code="ORDER_NOT_PENDING",
        )

    order.manual_reference = payload.manual_reference.strip()
    order.manual_note = payload.manual_note.strip() if payload.manual_note else None

    await record_audit_event(
        db,
        actor_id=user.id,
        action="order.manual_proof_submitted",
        resource_type="order",
        resource_id=str(order.id),
        metadata={"manual_reference": order.manual_reference},
        ip_address=ip_address,
    )
    await db.commit()
    refreshed = await _load_order(db, order.id)
    return to_order_response(refreshed)


def _resolve_order_id_from_payload(
    provider: PaymentProvider,
    payload: PaymentVerifyRequest,
) -> tuple[UUID, dict[str, Any]]:
    raw: dict[str, Any] = dict(payload.raw_params)
    if payload.data:
        raw["data"] = payload.data
    if payload.pidx:
        raw["pidx"] = payload.pidx

    if payload.order_id is not None:
        return payload.order_id, raw

    if provider == "ESEWA":
        if payload.data:
            decoded = decode_esewa_callback_data(payload.data)
            tx_uuid = decoded.get("transaction_uuid")
        else:
            tx_uuid = raw.get("transaction_uuid")
        if tx_uuid:
            try:
                return UUID(str(tx_uuid)), raw
            except ValueError as exc:
                raise ValidationAppError(
                    "Invalid eSewa transaction_uuid",
                    code="INVALID_ORDER_REFERENCE",
                ) from exc

    if provider == "KHALTI":
        po_id = raw.get("purchase_order_id")
        if po_id:
            try:
                return UUID(str(po_id)), raw
            except ValueError as exc:
                raise ValidationAppError(
                    "Invalid Khalti purchase_order_id",
                    code="INVALID_ORDER_REFERENCE",
                ) from exc

    raise ValidationAppError(
        "Unable to resolve order_id from payment payload",
        code="MISSING_ORDER_REFERENCE",
    )


@asynccontextmanager
async def _webhook_idempotency_lock(
    redis: Redis | None,
    *,
    provider: str,
    order_id: UUID,
    ttl_seconds: int = 30,
) -> AsyncIterator[None]:
    """Acquire a short-lived Redis lock to serialize concurrent webhook callbacks (fail-open)."""
    if redis is None:
        yield
        return

    lock_key = f"lock:webhook:{provider}:{order_id}"
    acquired = False
    try:
        acquired = bool(await redis.set(lock_key, "1", nx=True, ex=ttl_seconds))
    except (RedisError, TimeoutError, OSError) as exc:
        logger.warning("webhook_lock_redis_unavailable", lock_key=lock_key, error=str(exc))
        yield
        return

    if not acquired:
        raise ConflictError(
            "Payment verification already in progress",
            code="WEBHOOK_IN_PROGRESS",
        )

    try:
        yield
    finally:
        try:
            await redis.delete(lock_key)
        except (RedisError, TimeoutError, OSError) as exc:
            logger.warning("webhook_lock_release_failed", lock_key=lock_key, error=str(exc))


async def verify_or_handle_webhook(
    db: AsyncSession,
    *,
    provider: PaymentProvider,
    payload: PaymentVerifyRequest,
    settings: Settings,
    arq_pool: ArqRedis,
    redis: Redis | None = None,
    actor_user: User | None = None,
    event_type: str = "VERIFY",
    ip_address: str | None = None,
) -> PaymentVerifyResponse:
    """Verify gateway payment server-to-server and idempotently unlock enrollment."""
    order_id, gateway_payload = _resolve_order_id_from_payload(provider, payload)
    async with _webhook_idempotency_lock(redis, provider=provider, order_id=order_id):
        return await _verify_or_handle_webhook_locked(
            db,
            order_id=order_id,
            gateway_payload=gateway_payload,
            provider=provider,
            settings=settings,
            arq_pool=arq_pool,
            actor_user=actor_user,
            event_type=event_type,
            ip_address=ip_address,
        )


async def _verify_or_handle_webhook_locked(
    db: AsyncSession,
    *,
    order_id: UUID,
    gateway_payload: dict[str, Any],
    provider: PaymentProvider,
    settings: Settings,
    arq_pool: ArqRedis,
    actor_user: User | None,
    event_type: str,
    ip_address: str | None,
) -> PaymentVerifyResponse:
    snapshot = await _load_order(db, order_id, for_update=False)

    if actor_user is not None and snapshot.user_id != actor_user.id:
        raise ForbiddenError("Not authorized to verify this order", code="FORBIDDEN")

    if snapshot.provider != provider:
        raise ValidationAppError(
            "Order payment provider mismatch",
            code="PROVIDER_MISMATCH",
        )

    if snapshot.status == "PAID":
        existing_enrollment = (
            await db.execute(
                select(Enrollment).where(
                    Enrollment.user_id == snapshot.user_id,
                    Enrollment.course_id == snapshot.course_id,
                )
            )
        ).scalar_one_or_none()
        return PaymentVerifyResponse(
            order=to_order_response(snapshot),
            enrollment_id=existing_enrollment.id if existing_enrollment else None,
            already_processed=True,
        )

    if snapshot.status in ("REFUNDED", "CANCELLED"):
        raise ConflictError(
            "Order cannot be verified in its current state",
            code="ORDER_INVALID_STATE",
        )

    gateway = get_payment_gateway(provider, settings)
    verification = await gateway.verify_payment(order=snapshot, payload=gateway_payload)

    locked_order = await _load_order(db, order_id, for_update=True)
    if locked_order.status == "PAID":
        existing_enrollment = (
            await db.execute(
                select(Enrollment).where(
                    Enrollment.user_id == locked_order.user_id,
                    Enrollment.course_id == locked_order.course_id,
                )
            )
        ).scalar_one_or_none()
        await db.commit()
        return PaymentVerifyResponse(
            order=to_order_response(locked_order),
            enrollment_id=existing_enrollment.id if existing_enrollment else None,
            already_processed=True,
        )

    if not verification.verified:
        await _record_transaction_if_absent(
            db,
            order_id=locked_order.id,
            provider=locked_order.provider,
            idempotency_key=verification.idempotency_key,
            provider_ref=verification.provider_ref,
            event_type=event_type,
            status="FAILED",
            amount_npr=locked_order.amount_npr,
            raw_response=verification.raw_response,
        )
        await db.commit()
        raise ValidationAppError(
            verification.failure_reason or "Payment verification failed",
            code="PAYMENT_VERIFICATION_FAILED",
        )

    now = datetime.now(UTC)
    locked_order.status = "PAID"
    locked_order.paid_at = now

    await _record_transaction_if_absent(
        db,
        order_id=locked_order.id,
        provider=locked_order.provider,
        idempotency_key=verification.idempotency_key,
        provider_ref=verification.provider_ref,
        event_type=event_type,
        status="SUCCEEDED",
        amount_npr=locked_order.amount_npr,
        raw_response=verification.raw_response,
    )
    enrollment = await _unlock_enrollment_for_paid_order(db, order=locked_order)
    await record_audit_event(
        db,
        actor_id=actor_user.id if actor_user else locked_order.user_id,
        action="order.paid",
        resource_type="order",
        resource_id=str(locked_order.id),
        metadata={
            "order_number": locked_order.order_number,
            "provider": locked_order.provider,
            "provider_ref": verification.provider_ref,
            "event_type": event_type,
        },
        ip_address=ip_address,
    )
    await db.commit()

    base_url = settings.FRONTEND_URL.rstrip("/")
    course_url = f"{base_url}/dashboard/courses/{locked_order.course.slug}/learn"
    email = build_payment_receipt_email(
        full_name=locked_order.user.full_name,
        order_number=locked_order.order_number,
        course_title=locked_order.course.title,
        amount_npr=f"{locked_order.amount_npr:,.2f}",
        provider=locked_order.provider,
        course_url=course_url,
    )
    await enqueue_email(
        arq_pool,
        to_email=locked_order.user.email,
        subject=email.subject,
        html_body=email.html_body,
        text_body=email.text_body,
    )

    refreshed = await _load_order(db, locked_order.id)
    return PaymentVerifyResponse(
        order=to_order_response(refreshed),
        enrollment_id=enrollment.id,
        already_processed=False,
    )


async def list_my_orders(db: AsyncSession, *, user_id: UUID) -> list[OrderResponse]:
    """List all orders belonging to the authenticated user."""
    stmt = (
        select(Order)
        .options(
            selectinload(Order.course),
            selectinload(Order.user),
            selectinload(Order.transactions),
        )
        .where(Order.user_id == user_id)
        .order_by(Order.created_at.desc())
    )
    orders = (await db.execute(stmt)).scalars().all()
    return [to_order_response(order) for order in orders]


async def get_order_detail(
    db: AsyncSession,
    *,
    order_id: UUID,
    user: User,
    can_manage_orders: bool,
) -> OrderResponse:
    """Return order details if owned by user or caller has orders:manage."""
    order = await _load_order(db, order_id)
    if order.user_id != user.id and not can_manage_orders:
        raise ForbiddenError("Not authorized to view this order", code="FORBIDDEN")
    return to_order_response(order, include_user=can_manage_orders)


async def admin_list_orders(
    db: AsyncSession,
    *,
    pagination: PaginationParams,
    status: OrderStatus | None = None,
    provider: PaymentProvider | None = None,
    q: str | None = None,
) -> Page[OrderResponse]:
    """List orders for admin console with filtering and pagination."""
    base = (
        select(Order)
        .join(Order.user)
        .join(Order.course)
        .options(
            selectinload(Order.course),
            selectinload(Order.user),
            selectinload(Order.transactions),
        )
    )
    count_base = select(func.count(Order.id)).join(Order.user).join(Order.course)

    filters = []
    if status:
        filters.append(Order.status == status)
    if provider:
        filters.append(Order.provider == provider)
    if q and q.strip():
        term = f"%{q.strip()}%"
        filters.append(
            or_(
                Order.order_number.ilike(term),
                Order.manual_reference.ilike(term),
                User.email.ilike(term),
                User.full_name.ilike(term),
                Course.title.ilike(term),
            )
        )

    if filters:
        base = base.where(*filters)
        count_base = count_base.where(*filters)

    total_items = int((await db.execute(count_base)).scalar_one() or 0)
    orders = (
        await db.execute(
            base.order_by(Order.created_at.desc())
            .offset(pagination.offset)
            .limit(pagination.page_size)
        )
    ).scalars().all()

    total_pages = max(1, (total_items + pagination.page_size - 1) // pagination.page_size)
    return Page[OrderResponse](
        items=[to_order_response(o, include_user=True) for o in orders],
        meta=PageMeta(
            page=pagination.page,
            page_size=pagination.page_size,
            total_items=total_items,
            total_pages=total_pages,
            has_next=pagination.page < total_pages,
            has_prev=pagination.page > 1,
        ),
    )


async def admin_verify_manual_order(
    db: AsyncSession,
    *,
    order_id: UUID,
    payload: AdminOrderVerifyManualRequest,
    admin_user: User,
    settings: Settings,
    arq_pool: ArqRedis,
    ip_address: str | None = None,
) -> OrderResponse:
    """Admin approves a PENDING manual bank transfer, unlocking course enrollment."""
    order = await _load_order(db, order_id, for_update=True)
    if order.provider != "MANUAL_BANK":
        raise ValidationAppError(
            "Only MANUAL_BANK orders can be manually verified",
            code="INVALID_PROVIDER",
        )
    if order.status != "PENDING":
        raise ConflictError(
            "Only PENDING orders can be manually verified",
            code="ORDER_NOT_PENDING",
        )

    now = datetime.now(UTC)
    order.status = "PAID"
    order.paid_at = now
    order.verified_by = admin_user.id
    if payload.note:
        order.manual_note = payload.note.strip()

    await _record_transaction_if_absent(
        db,
        order_id=order.id,
        provider=order.provider,
        idempotency_key=f"manual-approve:{order.id}",
        provider_ref=order.manual_reference or order.order_number,
        event_type="MANUAL_APPROVE",
        status="SUCCEEDED",
        amount_npr=order.amount_npr,
        raw_response={"verified_by": str(admin_user.id), "note": order.manual_note},
    )
    await _unlock_enrollment_for_paid_order(db, order=order)
    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action="order.manual_verified",
        resource_type="order",
        resource_id=str(order.id),
        metadata={
            "order_number": order.order_number,
            "manual_reference": order.manual_reference,
        },
        ip_address=ip_address,
    )
    await db.commit()

    course_url = f"{settings.FRONTEND_URL.rstrip('/')}/dashboard/courses/{order.course.slug}/learn"
    email = build_payment_receipt_email(
        full_name=order.user.full_name,
        order_number=order.order_number,
        course_title=order.course.title,
        amount_npr=f"{order.amount_npr:,.2f}",
        provider=order.provider,
        course_url=course_url,
    )
    await enqueue_email(
        arq_pool,
        to_email=order.user.email,
        subject=email.subject,
        html_body=email.html_body,
        text_body=email.text_body,
    )

    refreshed = await _load_order(db, order.id)
    return to_order_response(refreshed, include_user=True)


async def admin_reject_manual_order(
    db: AsyncSession,
    *,
    order_id: UUID,
    payload: AdminOrderRejectManualRequest,
    admin_user: User,
    ip_address: str | None = None,
) -> OrderResponse:
    """Admin rejects a PENDING manual bank transfer order."""
    order = await _load_order(db, order_id, for_update=True)
    if order.provider != "MANUAL_BANK":
        raise ValidationAppError(
            "Only MANUAL_BANK orders can be manually rejected",
            code="INVALID_PROVIDER",
        )
    if order.status != "PENDING":
        raise ConflictError(
            "Only PENDING orders can be rejected",
            code="ORDER_NOT_PENDING",
        )

    order.status = "FAILED"
    order.verified_by = admin_user.id
    if payload.reason:
        order.manual_note = payload.reason.strip()

    await _record_transaction_if_absent(
        db,
        order_id=order.id,
        provider=order.provider,
        idempotency_key=f"manual-reject:{order.id}",
        provider_ref=order.manual_reference or order.order_number,
        event_type="MANUAL_REJECT",
        status="FAILED",
        amount_npr=order.amount_npr,
        raw_response={"rejected_by": str(admin_user.id), "reason": order.manual_note},
    )
    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action="order.manual_rejected",
        resource_type="order",
        resource_id=str(order.id),
        metadata={"order_number": order.order_number, "reason": order.manual_note},
        ip_address=ip_address,
    )
    await db.commit()
    refreshed = await _load_order(db, order.id)
    return to_order_response(refreshed, include_user=True)


async def admin_refund_order(
    db: AsyncSession,
    *,
    order_id: UUID,
    payload: AdminOrderRefundRequest,
    admin_user: User,
    arq_pool: ArqRedis,
    ip_address: str | None = None,
) -> OrderResponse:
    """Refund a PAID order and automatically revoke the associated enrollment."""
    order = await _load_order(db, order_id, for_update=True)
    if order.status != "PAID":
        raise ConflictError(
            "Only PAID orders can be refunded",
            code="ORDER_NOT_PAID",
        )

    now = datetime.now(UTC)
    order.status = "REFUNDED"
    order.refunded_at = now
    order.refunded_by = admin_user.id
    order.refund_reason = payload.reason.strip()

    await _record_transaction_if_absent(
        db,
        order_id=order.id,
        provider=order.provider,
        idempotency_key=f"refund:{order.id}",
        provider_ref=order.order_number,
        event_type="REFUND",
        status="REFUNDED",
        amount_npr=order.amount_npr,
        raw_response={"refunded_by": str(admin_user.id), "reason": order.refund_reason},
    )

    enrollment = (
        await db.execute(
            select(Enrollment)
            .where(
                Enrollment.user_id == order.user_id,
                Enrollment.course_id == order.course_id,
            )
            .with_for_update()
        )
    ).scalar_one_or_none()
    if enrollment is not None and enrollment.status == "ACTIVE":
        enrollment.status = "REVOKED"
        enrollment.revoked_at = now

    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action="order.refunded",
        resource_type="order",
        resource_id=str(order.id),
        metadata={
            "order_number": order.order_number,
            "reason": order.refund_reason,
            "enrollment_revoked": enrollment is not None,
        },
        ip_address=ip_address,
    )
    await db.commit()

    email = build_order_refunded_email(
        full_name=order.user.full_name,
        order_number=order.order_number,
        course_title=order.course.title,
        amount_npr=f"{order.amount_npr:,.2f}",
        reason=order.refund_reason,
    )
    await enqueue_email(
        arq_pool,
        to_email=order.user.email,
        subject=email.subject,
        html_body=email.html_body,
        text_body=email.text_body,
    )

    refreshed = await _load_order(db, order.id)
    return to_order_response(refreshed, include_user=True)
