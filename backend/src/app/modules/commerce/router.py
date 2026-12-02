from typing import Annotated, Any, cast
from uuid import UUID

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Query, Request
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.exceptions import ValidationAppError
from app.core.pagination import Page, PaginationParams, get_pagination_params
from app.core.redis import get_arq_pool, get_redis
from app.modules.auth.dependencies import (
    AuthenticatedUser,
    get_current_user,
    require_permission,
)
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
    PaymentVerifyRequest,
    PaymentVerifyResponse,
)
from app.modules.commerce.service import (
    admin_list_orders,
    admin_refund_order,
    admin_reject_manual_order,
    admin_verify_manual_order,
    create_order,
    get_order_detail,
    list_my_orders,
    submit_manual_proof,
    verify_or_handle_webhook,
)
from app.modules.users.permissions import Permission

router = APIRouter(tags=["commerce"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _normalize_provider(provider: str) -> PaymentProvider:
    upper = provider.strip().upper()
    if upper not in ("ESEWA", "KHALTI", "MANUAL_BANK"):
        raise ValidationAppError("Unsupported payment provider", code="UNSUPPORTED_PROVIDER")
    return cast(PaymentProvider, upper)


@router.post("/orders", response_model=OrderInitiationResponse, status_code=201)
async def create_paid_order(
    payload: OrderCreateRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> OrderInitiationResponse:
    """Create a paid course order and initialize gateway checkout."""
    return await create_order(
        db,
        payload=payload,
        user=current.user,
        settings=settings,
        ip_address=_client_ip(request),
    )


@router.get("/orders/me", response_model=list[OrderResponse])
async def get_my_orders(
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrderResponse]:
    """List orders belonging to the authenticated user."""
    return await list_my_orders(db, user_id=current.user.id)


@router.get("/orders/{order_id}", response_model=OrderResponse)
async def get_single_order(
    order_id: UUID,
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrderResponse:
    """Return a single order for its owner or an admin with orders:manage."""
    can_manage = Permission.ORDERS_MANAGE.value in current.permissions
    return await get_order_detail(
        db,
        order_id=order_id,
        user=current.user,
        can_manage_orders=can_manage,
    )


@router.post("/orders/{order_id}/manual-proof", response_model=OrderResponse)
async def post_manual_proof(
    order_id: UUID,
    payload: ManualProofRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrderResponse:
    """Submit or update a bank transfer reference for a pending manual order."""
    return await submit_manual_proof(
        db,
        order_id=order_id,
        payload=payload,
        user=current.user,
        ip_address=_client_ip(request),
    )


@router.post("/payments/{provider}/verify", response_model=PaymentVerifyResponse)
async def verify_payment_callback(
    provider: str,
    payload: PaymentVerifyRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> PaymentVerifyResponse:
    """Verify a payment callback from eSewa or Khalti on behalf of the order owner."""
    normalized = _normalize_provider(provider)
    return await verify_or_handle_webhook(
        db,
        provider=normalized,
        payload=payload,
        settings=settings,
        arq_pool=arq_pool,
        redis=redis,
        actor_user=current.user,
        event_type="VERIFY",
        ip_address=_client_ip(request),
    )


@router.post("/payments/{provider}/webhook", response_model=PaymentVerifyResponse)
async def handle_payment_webhook(
    provider: str,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
    redis: Annotated[Redis, Depends(get_redis)],
) -> PaymentVerifyResponse:
    """Idempotent public webhook endpoint verified cryptographically & server-to-server."""
    normalized = _normalize_provider(provider)
    body: dict[str, Any] = {}
    try:
        parsed = await request.json()
        if isinstance(parsed, dict):
            body = parsed
    except Exception:
        body = dict(request.query_params)

    order_id_val: UUID | None = None
    if body.get("order_id"):
        try:
            order_id_val = UUID(str(body["order_id"]))
        except ValueError as exc:
            raise ValidationAppError("Invalid order_id", code="INVALID_ORDER_REFERENCE") from exc

    verify_payload = PaymentVerifyRequest(
        order_id=order_id_val,
        data=body.get("data") if isinstance(body.get("data"), str) else None,
        pidx=body.get("pidx") if isinstance(body.get("pidx"), str) else None,
        raw_params=body,
    )
    return await verify_or_handle_webhook(
        db,
        provider=normalized,
        payload=verify_payload,
        settings=settings,
        arq_pool=arq_pool,
        redis=redis,
        actor_user=None,
        event_type="WEBHOOK",
        ip_address=_client_ip(request),
    )


@router.get("/admin/orders", response_model=Page[OrderResponse])
async def list_orders_admin(
    _: Annotated[AuthenticatedUser, Depends(require_permission(Permission.ORDERS_MANAGE))],
    db: Annotated[AsyncSession, Depends(get_db)],
    pagination: Annotated[PaginationParams, Depends(get_pagination_params)],
    status: Annotated[OrderStatus | None, Query()] = None,
    provider: Annotated[PaymentProvider | None, Query()] = None,
    q: Annotated[str | None, Query()] = None,
) -> Page[OrderResponse]:
    """List and filter all orders in the admin console."""
    return await admin_list_orders(
        db,
        pagination=pagination,
        status=status,
        provider=provider,
        q=q,
    )


@router.post("/admin/orders/{order_id}/verify-manual", response_model=OrderResponse)
async def verify_manual_order_admin(
    order_id: UUID,
    payload: AdminOrderVerifyManualRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(require_permission(Permission.ORDERS_MANAGE))],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> OrderResponse:
    """Approve a pending manual bank transfer order and unlock enrollment."""
    return await admin_verify_manual_order(
        db,
        order_id=order_id,
        payload=payload,
        admin_user=current.user,
        settings=settings,
        arq_pool=arq_pool,
        ip_address=_client_ip(request),
    )


@router.post("/admin/orders/{order_id}/reject-manual", response_model=OrderResponse)
async def reject_manual_order_admin(
    order_id: UUID,
    payload: AdminOrderRejectManualRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(require_permission(Permission.ORDERS_MANAGE))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrderResponse:
    """Reject a pending manual bank transfer order."""
    return await admin_reject_manual_order(
        db,
        order_id=order_id,
        payload=payload,
        admin_user=current.user,
        ip_address=_client_ip(request),
    )


@router.post("/admin/orders/{order_id}/refund", response_model=OrderResponse)
async def refund_order_admin(
    order_id: UUID,
    payload: AdminOrderRefundRequest,
    request: Request,
    current: Annotated[AuthenticatedUser, Depends(require_permission(Permission.ORDERS_MANAGE))],
    db: Annotated[AsyncSession, Depends(get_db)],
    arq_pool: Annotated[ArqRedis, Depends(get_arq_pool)],
) -> OrderResponse:
    """Refund a paid order and revoke the student's enrollment."""
    return await admin_refund_order(
        db,
        order_id=order_id,
        payload=payload,
        admin_user=current.user,
        arq_pool=arq_pool,
        ip_address=_client_ip(request),
    )
