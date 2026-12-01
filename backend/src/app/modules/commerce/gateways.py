import base64
import hashlib
import hmac
import json
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any, Protocol

import httpx

from app.core.config import Settings
from app.core.exceptions import ValidationAppError
from app.modules.commerce.models import Order
from app.modules.commerce.schemas import ManualBankInstructions, PaymentProvider
from app.modules.courses.models import Course
from app.modules.users.models import User


@dataclass(frozen=True, slots=True)
class GatewayInitiationResult:
    """Normalized initiation output returned by a PaymentGateway adapter."""

    provider_ref: str | None = None
    redirect_url: str | None = None
    form_action_url: str | None = None
    form_fields: dict[str, str] | None = None
    manual_instructions: ManualBankInstructions | None = None
    raw_response: dict[str, Any] | None = None


@dataclass(frozen=True, slots=True)
class GatewayVerificationResult:
    """Normalized verification output returned by a PaymentGateway adapter."""

    verified: bool
    provider_ref: str | None
    idempotency_key: str
    raw_response: dict[str, Any]
    failure_reason: str | None = None


class PaymentGateway(Protocol):
    """Decoupled payment gateway interface for course checkout & verification."""

    provider_name: PaymentProvider

    async def initiate_payment(
        self,
        *,
        order: Order,
        course: Course,
        user: User,
        return_url: str,
        failure_url: str,
    ) -> GatewayInitiationResult: ...

    async def verify_payment(
        self,
        *,
        order: Order,
        payload: dict[str, Any],
    ) -> GatewayVerificationResult: ...


def format_npr_amount(amount: Decimal) -> str:
    """Format NPR Decimal cleanly for eSewa string fields (e.g. '1500.00' or '1500')."""
    normalized = amount.quantize(Decimal("0.01"))
    if normalized == normalized.to_integral():
        return str(normalized.to_integral())
    return str(normalized)


def parse_npr_amount(value: Any) -> Decimal | None:
    """Parse gateway amount strings (including comma-formatted numbers) into Decimal."""
    if value is None:
        return None
    try:
        cleaned = str(value).replace(",", "").strip()
        return Decimal(cleaned).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        return None


def sign_esewa_payload(
    fields: dict[str, str],
    signed_field_names: str,
    secret_key: str,
) -> str:
    """Compute eSewa ePay v2 Base64(HMAC-SHA256) signature."""
    parts = [f"{name}={fields[name]}" for name in signed_field_names.split(",")]
    message = ",".join(parts)
    digest = hmac.new(
        secret_key.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return base64.b64encode(digest).decode("ascii")


def verify_esewa_signature(
    payload: dict[str, Any],
    secret_key: str,
) -> bool:
    """Validate eSewa callback/webhook HMAC-SHA256 signature in constant time."""
    signed_field_names = payload.get("signed_field_names")
    received_sig = payload.get("signature")
    if not isinstance(signed_field_names, str) or not isinstance(received_sig, str):
        return False
    field_list = [name.strip() for name in signed_field_names.split(",") if name.strip()]
    if not field_list:
        return False
    try:
        fields = {name: str(payload[name]) for name in field_list}
    except KeyError:
        return False
    expected_sig = sign_esewa_payload(fields, ",".join(field_list), secret_key)
    return hmac.compare_digest(expected_sig, received_sig)


def decode_esewa_callback_data(encoded_data: str) -> dict[str, Any]:
    """Decode Base64 JSON callback payload returned by eSewa ePay v2."""
    try:
        padded = encoded_data + "=" * (-len(encoded_data) % 4)
        raw_bytes = base64.b64decode(padded, validate=True)
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except Exception as exc:
        raise ValidationAppError(
            "Invalid eSewa callback data payload",
            code="INVALID_GATEWAY_PAYLOAD",
        ) from exc
    if not isinstance(parsed, dict):
        raise ValidationAppError(
            "Invalid eSewa callback payload structure",
            code="INVALID_GATEWAY_PAYLOAD",
        )
    return parsed


class EsewaGateway:
    """eSewa ePay v2 adapter with HMAC signing and server-to-server status verification."""

    provider_name: PaymentProvider = "ESEWA"

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def initiate_payment(
        self,
        *,
        order: Order,
        course: Course,
        user: User,
        return_url: str,
        failure_url: str,
    ) -> GatewayInitiationResult:
        amount_str = format_npr_amount(order.amount_npr)
        signed_field_names = "total_amount,transaction_uuid,product_code"
        fields = {
            "amount": amount_str,
            "tax_amount": "0",
            "total_amount": amount_str,
            "transaction_uuid": str(order.id),
            "product_code": self._settings.ESEWA_PRODUCT_CODE,
            "product_service_charge": "0",
            "product_delivery_charge": "0",
            "success_url": return_url,
            "failure_url": failure_url,
            "signed_field_names": signed_field_names,
        }
        fields["signature"] = sign_esewa_payload(
            fields,
            signed_field_names,
            self._settings.ESEWA_SECRET_KEY,
        )
        return GatewayInitiationResult(
            provider_ref=str(order.id),
            form_action_url=self._settings.ESEWA_FORM_URL,
            form_fields=fields,
            raw_response={"form_action_url": self._settings.ESEWA_FORM_URL},
        )

    async def verify_payment(
        self,
        *,
        order: Order,
        payload: dict[str, Any],
    ) -> GatewayVerificationResult:
        data_dict = (
            decode_esewa_callback_data(payload["data"])
            if isinstance(payload.get("data"), str) and payload["data"]
            else payload
        )

        if not verify_esewa_signature(data_dict, self._settings.ESEWA_SECRET_KEY):
            return GatewayVerificationResult(
                verified=False,
                provider_ref=str(data_dict.get("transaction_code") or ""),
                idempotency_key=f"esewa:invalid-sig:{order.id}",
                raw_response=data_dict,
                failure_reason="Invalid eSewa signature",
            )

        tx_uuid = str(data_dict.get("transaction_uuid") or "")
        product_code = str(data_dict.get("product_code") or "")
        callback_amount = parse_npr_amount(data_dict.get("total_amount"))
        expected_amount = order.amount_npr.quantize(Decimal("0.01"))

        if (
            tx_uuid != str(order.id)
            or product_code != self._settings.ESEWA_PRODUCT_CODE
            or callback_amount != expected_amount
        ):
            return GatewayVerificationResult(
                verified=False,
                provider_ref=str(data_dict.get("transaction_code") or ""),
                idempotency_key=f"esewa:mismatch:{order.id}",
                raw_response=data_dict,
                failure_reason="eSewa order reference or amount mismatch",
            )

        params = {
            "product_code": self._settings.ESEWA_PRODUCT_CODE,
            "total_amount": format_npr_amount(order.amount_npr),
            "transaction_uuid": str(order.id),
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(self._settings.ESEWA_STATUS_URL, params=params)

        if resp.status_code != 200:
            return GatewayVerificationResult(
                verified=False,
                provider_ref=str(data_dict.get("transaction_code") or ""),
                idempotency_key=f"esewa:http-{resp.status_code}:{order.id}",
                raw_response={"callback": data_dict, "status_http": resp.status_code},
                failure_reason="eSewa status verification failed",
            )

        status_data = resp.json()
        verified_status = str(status_data.get("status") or "").upper()
        verified_amount = parse_npr_amount(status_data.get("total_amount"))
        ref_id = str(
            status_data.get("ref_id")
            or data_dict.get("transaction_code")
            or order.id
        )

        if verified_status != "COMPLETE" or verified_amount != expected_amount:
            return GatewayVerificationResult(
                verified=False,
                provider_ref=ref_id,
                idempotency_key=f"esewa:unverified:{order.id}:{ref_id}",
                raw_response={"callback": data_dict, "status_check": status_data},
                failure_reason=f"eSewa status is {verified_status or 'UNKNOWN'}",
            )

        return GatewayVerificationResult(
            verified=True,
            provider_ref=ref_id,
            idempotency_key=f"esewa:{order.id}:{ref_id}",
            raw_response={"callback": data_dict, "status_check": status_data},
        )


class KhaltiGateway:
    """Khalti ePayment v2 adapter with server-to-server initiation & lookup."""

    provider_name: PaymentProvider = "KHALTI"

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Key {self._settings.KHALTI_SECRET_KEY}",
            "Content-Type": "application/json",
        }

    async def initiate_payment(
        self,
        *,
        order: Order,
        course: Course,
        user: User,
        return_url: str,
        failure_url: str,
    ) -> GatewayInitiationResult:
        amount_paisa = int((order.amount_npr * 100).to_integral_value())
        body = {
            "return_url": return_url,
            "website_url": self._settings.FRONTEND_URL,
            "amount": amount_paisa,
            "purchase_order_id": str(order.id),
            "purchase_order_name": course.title[:100],
            "customer_info": {
                "name": user.full_name,
                "email": user.email,
            },
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{self._settings.KHALTI_BASE_URL.rstrip('/')}/epayment/initiate/",
                headers=self._headers(),
                json=body,
            )

        if resp.status_code not in (200, 201):
            raise ValidationAppError(
                "Unable to initiate Khalti payment session",
                code="GATEWAY_INITIATION_FAILED",
                details={"status_code": resp.status_code},
            )

        data = resp.json()
        pidx = str(data.get("pidx") or "")
        payment_url = data.get("payment_url")
        if not pidx or not isinstance(payment_url, str):
            raise ValidationAppError(
                "Khalti did not return a valid payment session",
                code="GATEWAY_INITIATION_FAILED",
            )

        return GatewayInitiationResult(
            provider_ref=pidx,
            redirect_url=payment_url,
            raw_response=data,
        )

    async def verify_payment(
        self,
        *,
        order: Order,
        payload: dict[str, Any],
    ) -> GatewayVerificationResult:
        pidx = str(payload.get("pidx") or "")
        if not pidx:
            return GatewayVerificationResult(
                verified=False,
                provider_ref=None,
                idempotency_key=f"khalti:missing-pidx:{order.id}",
                raw_response=payload,
                failure_reason="Missing Khalti pidx",
            )

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{self._settings.KHALTI_BASE_URL.rstrip('/')}/epayment/lookup/",
                headers=self._headers(),
                json={"pidx": pidx},
            )

        if resp.status_code != 200:
            return GatewayVerificationResult(
                verified=False,
                provider_ref=pidx,
                idempotency_key=f"khalti:http-{resp.status_code}:{pidx}",
                raw_response={"lookup_http": resp.status_code},
                failure_reason="Khalti lookup verification failed",
            )

        lookup = resp.json()
        expected_paisa = int((order.amount_npr * 100).to_integral_value())
        actual_paisa = lookup.get("total_amount")
        status_str = str(lookup.get("status") or "")
        tx_id = str(lookup.get("transaction_id") or pidx)

        if status_str != "Completed" or actual_paisa != expected_paisa:
            return GatewayVerificationResult(
                verified=False,
                provider_ref=tx_id,
                idempotency_key=f"khalti:unverified:{pidx}",
                raw_response=lookup,
                failure_reason=f"Khalti status is {status_str or 'UNKNOWN'} or amount mismatch",
            )

        return GatewayVerificationResult(
            verified=True,
            provider_ref=tx_id,
            idempotency_key=f"khalti:{pidx}",
            raw_response=lookup,
        )


class ManualBankGateway:
    """Manual bank transfer instructions adapter (verified by Admin)."""

    provider_name: PaymentProvider = "MANUAL_BANK"

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def initiate_payment(
        self,
        *,
        order: Order,
        course: Course,
        user: User,
        return_url: str,
        failure_url: str,
    ) -> GatewayInitiationResult:
        instructions = ManualBankInstructions(
            bank_name=self._settings.MANUAL_BANK_NAME,
            account_name=self._settings.MANUAL_BANK_ACCOUNT_NAME,
            account_number=self._settings.MANUAL_BANK_ACCOUNT_NUMBER,
            branch=self._settings.MANUAL_BANK_BRANCH,
            reference_code=order.order_number,
            amount_npr=order.amount_npr,
        )
        return GatewayInitiationResult(
            provider_ref=order.order_number,
            manual_instructions=instructions,
            raw_response={"reference_code": order.order_number},
        )

    async def verify_payment(
        self,
        *,
        order: Order,
        payload: dict[str, Any],
    ) -> GatewayVerificationResult:
        return GatewayVerificationResult(
            verified=False,
            provider_ref=order.manual_reference,
            idempotency_key=f"manual:self-verify-blocked:{order.id}",
            raw_response=payload,
            failure_reason="Manual bank transfers require admin verification",
        )


def get_payment_gateway(provider: PaymentProvider, settings: Settings) -> PaymentGateway:
    """Resolve the configured PaymentGateway adapter for a provider."""
    if provider == "ESEWA":
        return EsewaGateway(settings)
    if provider == "KHALTI":
        return KhaltiGateway(settings)
    if provider == "MANUAL_BANK":
        return ManualBankGateway(settings)
    raise ValidationAppError("Unsupported payment provider", code="UNSUPPORTED_PROVIDER")
