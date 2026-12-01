# eSewa & Khalti Payment Gateway Integration Setup Guide

This document lists everything required to enable live or sandbox **eSewa (ePay v2)** and **Khalti (ePayment v2)** payments in the Job & Course Portal.

---

## 1. Prerequisites & Merchant Onboarding

### eSewa (ePay v2)
1. **Merchant Account:** Register as a merchant with eSewa and request **ePay v2** API access.
2. **Credentials Issued by eSewa:**
   - **Product Code (`ESEWA_PRODUCT_CODE`):** Your assigned merchant/service code (e.g. `EPAYTEST` in UAT).
   - **HMAC Secret Key (`ESEWA_SECRET_KEY`):** Secret key used to sign checkout form payloads and verify callback signatures (`HMAC-SHA256`).
3. **Endpoints:**
   - **UAT / Sandbox:**
     - Form URL: `https://rc-epay.esewa.com.np/api/epay/main/v2/form`
     - Status Check URL: `https://rc-epay.esewa.com.np/api/epay/transaction/status/`
   - **Production:**
     - Form URL: `https://epay.esewa.com.np/api/epay/main/v2/form`
     - Status Check URL: `https://epay.esewa.com.np/api/epay/transaction/status/`

### Khalti (ePayment v2)
1. **Merchant Account:** Register on Khalti Merchant Dashboard (`test-admin.khalti.com` for sandbox, `admin.khalti.com` for production) and complete KYC verification for production.
2. **Credentials Issued by Khalti:**
   - **Live/Test Secret Key (`KHALTI_SECRET_KEY`):** Sent in `Authorization: Key <KHALTI_SECRET_KEY>` headers for `/epayment/initiate/` and `/epayment/lookup/`.
3. **Endpoints:**
   - **Sandbox:** `https://a.khalti.com/api/v2`
   - **Production:** `https://khalti.com/api/v2`

### Manual Bank Transfer (Fallback / Direct Deposit)
No external API keys required; configure your receiving bank account details in `.env` so students see them at checkout.

---

## 2. Environment Variables (`.env`)

Add or update the following variables in `.env` (loaded by `backend/src/app/core/config.py`):

```dotenv
# Public URL of the Next.js frontend (used to build return_url / failure_url)
FRONTEND_URL=http://localhost:3000

# --- eSewa (ePay v2) ---
# Defaults shown below are eSewa's public UAT test values
ESEWA_PRODUCT_CODE=EPAYTEST
ESEWA_SECRET_KEY=8gBm/:&EnhH.1/q
ESEWA_FORM_URL=https://rc-epay.esewa.com.np/api/epay/main/v2/form
ESEWA_STATUS_URL=https://rc-epay.esewa.com.np/api/epay/transaction/status/

# --- Khalti (ePayment v2) ---
# Required to initiate/verify Khalti payments
KHALTI_SECRET_KEY=your_khalti_secret_key_here
KHALTI_BASE_URL=https://a.khalti.com/api/v2

# --- Manual Bank Transfer ---
MANUAL_BANK_NAME=TechSphere Partner Bank
MANUAL_BANK_ACCOUNT_NAME=TechSphere Nepal Pvt. Ltd.
MANUAL_BANK_ACCOUNT_NUMBER=0123456789012345
MANUAL_BANK_BRANCH=Kathmandu Main
```

> **Security Note:** Never expose `ESEWA_SECRET_KEY` or `KHALTI_SECRET_KEY` in `NEXT_PUBLIC_*` variables or frontend code. Both are used strictly on the FastAPI backend.

---

## 3. Infrastructure & Network Requirements

1. **Outbound HTTPS from `api` Container:**
   - The FastAPI `api` service must have outbound HTTPS access to `rc-epay.esewa.com.np` / `epay.esewa.com.np` and `a.khalti.com` / `khalti.com` for server-to-server verification (`/epayment/lookup/` and `/api/epay/transaction/status/`).
2. **Public HTTPS `FRONTEND_URL` for Production:**
   - Gateways redirect the user's browser back to:
     - `${FRONTEND_URL}/payments/callback?provider=esewa&order_id=<uuid>`
     - `${FRONTEND_URL}/payments/callback?provider=khalti&order_id=<uuid>`
   - Failure redirect:
     - `${FRONTEND_URL}/courses/<slug>/checkout?error=payment_failed`
   - Ensure `FRONTEND_URL` uses HTTPS in staging/production and is reachable from the user's browser.
3. **Optional Async Webhook URL:**
   - If you configure server-to-server webhooks in the merchant dashboard, point them to:
     - `POST https://<your-api-domain>/api/v1/payments/esewa/webhook`
     - `POST https://<your-api-domain>/api/v1/payments/khalti/webhook`
   - Both endpoints verify signatures/status server-to-server and are idempotent (`SELECT ... FOR UPDATE` + `payment_transactions.idempotency_key`).
4. **Runtime Dependencies:**
   - `httpx` must be installed in the `api` image (already added to `backend/pyproject.toml`; rebuild with `docker compose build api worker` in an online environment).
   - Database migration `0007_commerce_orders_payments` must be applied (`alembic upgrade head`).

---

## 4. How the Flow Works in This Codebase

1. **Checkout Initiation (`POST /api/v1/orders`):**
   - Backend creates a `PENDING` order in `orders` and an `INITIATE` row in `payment_transactions`.
   - **eSewa:** Backend signs `total_amount,transaction_uuid,product_code` with `ESEWA_SECRET_KEY` and returns `form_action_url` + `form_fields`. Frontend auto-submits a hidden `POST` form to eSewa.
   - **Khalti:** Backend calls `POST {KHALTI_BASE_URL}/epayment/initiate/` with `amount` in paisa (`amount_npr * 100`) and returns `redirect_url`. Frontend redirects to Khalti.
2. **Callback Verification (`POST /api/v1/payments/{provider}/verify`):**
   - Frontend `/payments/callback` extracts `data` (eSewa) or `pidx` (Khalti) and calls the backend verify endpoint.
   - Backend validates the HMAC signature (eSewa), checks exact NPR/paisa amount, performs server-to-server status/lookup, locks the `Order` row (`FOR UPDATE`), marks it `PAID`, unlocks `Enrollment`, writes an `AuditLog`, and queues a receipt email via ARQ.

---

## 5. Quick Verification Checklist

- [ ] `.env` updated with valid `ESEWA_*`, `KHALTI_*`, and `FRONTEND_URL` values.
- [ ] `docker compose restart api worker` (or `up -d --build`) after `.env` changes.
- [ ] `alembic upgrade head` shows `0007_commerce_orders_payments (head)`.
- [ ] Test a paid course checkout at `/courses/<slug>/checkout` using sandbox wallet credentials.
- [ ] Confirm order status becomes `PAID` in `/dashboard/orders` and `/admin/orders`, and course player unlocks at `/dashboard/courses/<slug>/learn`.
- [ ] Confirm receipt email arrives in Mailpit (`http://localhost:8025`) in local dev.
