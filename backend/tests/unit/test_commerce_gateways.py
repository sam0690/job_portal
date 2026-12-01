import base64
import json
from decimal import Decimal

from app.modules.commerce.gateways import (
    decode_esewa_callback_data,
    format_npr_amount,
    parse_npr_amount,
    sign_esewa_payload,
    verify_esewa_signature,
)


def test_esewa_signature_roundtrip_and_tamper_detection() -> None:
    secret = "8gBm/:&EnhH.1/q"
    fields = {
        "total_amount": "2500",
        "transaction_uuid": "01950000-0000-7000-8000-000000000001",
        "product_code": "EPAYTEST",
    }
    signed_fields = "total_amount,transaction_uuid,product_code"
    sig = sign_esewa_payload(fields, signed_fields, secret)

    payload = {
        **fields,
        "signed_field_names": signed_fields,
        "signature": sig,
    }
    assert verify_esewa_signature(payload, secret) is True

    tampered = {**payload, "total_amount": "1"}
    assert verify_esewa_signature(tampered, secret) is False

    wrong_secret_sig = {**payload, "signature": "invalid-signature=="}
    assert verify_esewa_signature(wrong_secret_sig, secret) is False


def test_decode_esewa_callback_data_and_amount_helpers() -> None:
    raw = {"transaction_code": "TX123", "total_amount": "1,500.00", "status": "COMPLETE"}
    encoded = base64.b64encode(json.dumps(raw).encode("utf-8")).decode("ascii")
    decoded = decode_esewa_callback_data(encoded)
    assert decoded["transaction_code"] == "TX123"
    assert parse_npr_amount(decoded["total_amount"]) == Decimal("1500.00")
    assert format_npr_amount(Decimal("1500.00")) == "1500"
    assert format_npr_amount(Decimal("1500.50")) == "1500.50"
