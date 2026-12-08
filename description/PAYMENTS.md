> Integration handover notes. Statements about deployed credentials, switch state and tests are historical; verify current settings in the authorized environment. Use a separate sandbox for tests.

# Card payment — Bank of Georgia

What exists, how it behaves, and how to test it in BoG's sandbox.

## What this is

Until 2026-11-03 the shop took **cash on delivery only**. The database had
always been ready for a card (`payments.provider in ('CASH','TBC','BOG')`,
§40) and the sales team could *record* a card payment by hand, but there was
no gateway code of any kind: no bank host appeared anywhere in `src/`.

This adds the real thing for BoG. TBC is still only a hand-recorded method.

## The flow

1. The customer picks „ბარათით ახლავე" in the checkout.
2. `POST /api/checkout` places the order **first** (`place_order`, status
   `NEW`, `payment_status UNPAID`, `payment_method BOG`), then opens a BoG
   order and writes a `PENDING` row in `payments` carrying the bank's order id
   as `provider_reference`.
3. The browser is sent to `_links.redirect.href` on `payment.bog.ge`.
4. BoG POSTs `/api/payments/bog/callback`.
5. The customer lands on `/checkout/done?order=…&t=…&r=…`.

**A failure at step 2 is not a failed order.** The order exists, the stock is
reserved and the sales team has been emailed; the checkout says so and offers
cash on delivery. The shop loses nothing it would not have lost before.

## What is believed, and what is not

🔴 **The callback body is a notification, not evidence.** BoG documents
`Callback-Signature` as *optional*, which leaves no safe way to treat the body
as authoritative — refusing unsigned callbacks would drop real payments, and
trusting them would let anyone who knows a BoG order id mark an order paid. So
the only thing taken from the body is **which order to look at**. The amount
and the status are then read back from `GET /payments/v1/receipt/{id}` over our
own authenticated connection. A forged callback can achieve exactly one thing:
make the server re-read the truth.

The signature is still verified when present (SHA256withRSA over the **raw
bytes**, against the key BoG publishes — committed in `bog-callback.ts` and
asserted to be a real 2048-bit RSA key by `tests/bog-callback.test.ts`). A
mismatch is logged and alerted, because it means either a forgery attempt or a
change at BoG worth knowing about.

Other rules worth knowing:

- **Only `completed` is paid; only `rejected` is failed.** `created`,
  `processing`, `auth_requested` and `blocked` are „not yet" — treating one as
  a failure would kill a card waiting for a 3-D Secure code. An **unknown**
  status is „not yet" too, so a status BoG adds later cannot settle an order by
  surprise.
- **`partial_completed` and the refund states go to a person.** The money moved
  but not the order's amount, and the shop has no automatic answer to that.
- **The amount the bank confirms must equal the order's**, or the payment is
  recorded `FAILED` and alerted. Trusting the amount we asked for would mark a
  3,000 ₾ order paid on a 1 ₾ transfer.
- **A repeated callback changes nothing and does not error.** The bank retries
  until it gets a 200, so `settle_gateway_payment` returns the settled state
  unchanged. A unique index (`payments_provider_reference_once`) makes a second
  paid row impossible even if the application were wrong.
- **A lost callback is recovered.** The return page asks BoG directly whenever
  it finds an unsettled payment (`reconcile.ts`). This is the common case in
  sandbox testing, where the bank often cannot reach the callback URL.
- **An order that is already paid cannot start a second payment**
  (`ORDER_ALREADY_PAID`), which is the only way one basket could be charged
  twice.

## Turning it on

Two things, and neither works alone:

| | where | today |
|---|---|---|
| credentials | Vercel: `BOG_PUBLIC_KEY`, `BOG_SECRET_KEY` | **set** (sandbox) |
| the switch | `/admin/promotions` → `payment.card_enabled` | **off** |

Credentials with the switch off is the correct state while the integration is
being tested: `/admin/launch` reports it as „ასე უნდა იყოს sandbox-ის
ტესტირებამდე" rather than as a gap. The switch on with no credentials is the
one payment state that **blocks** a launch — it would put a card button in the
checkout that reaches a bank refusal.

🔴 **The switch is deliberately not an environment variable.** It was one
(`PAYMENT_PROVIDER`) and it could not work: the storefront is prerendered, so
the root layout reads the environment at **build** time. Measured — with the
variable set, the built footer still said cash only. `tests/client-env.sh`
guards the related trap, a client component reading a server variable.

## State on 2026-11-03 (applied and deployed)

Migration `0030` is **applied** to production and every function in it was
exercised against the live database inside a transaction that was then rolled
back — amount mismatch refused, a repeated callback proven to be a no-op with
no second row, `ORDER_ALREADY_PAID` on a second attempt, an unknown reference
refused, a refused card leaving the order alive, and
`order_payment_outcome` returning exactly two fields. A deliberately negated
copy of that probe was run first to prove its assertions actually bite.

The code is **deployed**. Verified on production: the callback answers 405 to
GET, 400 with no order id, and refuses a forged „completed" callback claiming
999 999 ₾; the return page refuses an unsigned and a made-up token; the
storefront still offers cash only, because the switch is off.

✅ **RESOLVED — it was the HOST, not the key.**

For a day this document said the secret was wrong. It was not. BoG runs a
**parallel set of sandbox hosts**, and a sandbox credential offered to the
*live* OAuth server comes back as

```
401 {"error":"unauthorized_client","error_description":"Invalid client secret"}
```

— word for word the refusal a genuinely wrong secret produces. The experiment
that „proved" the secret was at fault (an unknown id gives `invalid_client`,
ours gives `unauthorized_client`) was sound and its conclusion was still wrong:
the client really was found, because the sandbox client id also exists in the
live realm's error path. Nothing in the error names the environment.

The same pair, sent to `oauth2-sandbox.bog.ge`, returns `200` and a Bearer
token. **Do not change `BOG_PUBLIC_KEY` or `BOG_SECRET_KEY`.**

The hosts, which move together and are never mixed:

| | live | sandbox |
|---|---|---|
| OAuth | `oauth2.bog.ge` | `oauth2-sandbox.bog.ge` |
| API | `api.bog.ge` | `api-sandbox.bog.ge` |
| payment page | `payment.bog.ge` | `payment-sandbox.bog.ge` |
| callback signing key | `MIIB…u4RUyAw3+Cdk…` | `MIIB…qczfAuhtxw2i…` |

🔴 **The callback signing keys are different too.** Verifying a sandbox
callback against the live key returns `invalid` for a perfectly genuine
callback — and in this app an invalid signature raises „someone is forging
callbacks" in the owner's journal. Both keys are committed in
`src/lib/payments/bog-callback.ts`; the route verifies with the environment's.

Which set is used is `BOG_ENVIRONMENT`:

| value | hosts |
|---|---|
| unset, `live`, `production`, `prod` | live |
| `sandbox`, `test` | sandbox |
| anything else | live, and `/admin/launch` prints the word that was set |

Both possible mistakes are loud, because credentials are environment-specific:
live keys offered to the sandbox are refused, and sandbox keys offered to live
are refused. Neither can move money by accident. The one failure that is
*silent* is a shop **taking real orders while pointed at the sandbox** — the
card form works, the receipt prints, the order is marked `PAID`, and no money
exists. That is why `/admin/launch` shows a blocking row for it, and why
`tests/bog-one-host.sh` refuses a BoG hostname written anywhere but
`src/lib/payments/bog-env.ts`.

Validate a pair before saving it (nothing is stored; swap the host for live):

```bash
read -p "BoG client id: " ID; read -s -p "BoG secret: " SEC; echo
curl -s -u "$ID:$SEC" -d 'grant_type=client_credentials' \
  https://oauth2-sandbox.bog.ge/auth/realms/bog/protocol/openid-connect/token | head -c 200
```

An `access_token` in the reply means the pair is right **for that host**.

## Sandbox testing

Set `BOG_ENVIRONMENT=sandbox` in Vercel first — sandbox credentials do not work
against the live hosts (see above).

1. Apply migration `0030_bog_payments.sql`.
2. Deploy, then open `/admin/launch`. The „ბარათით გადახდა (BOG)" row should
   read *keys set, payment off*. If it says the credentials are missing, they
   are not reaching the deployment.
3. Switch `payment.card_enabled` on at `/admin/promotions`. The footer and the
   product page's payment tab start naming the card at once.
4. Place a real order on the site with a cheap product, choose the card, and
   complete the payment with one of BoG's published test cards. Any future
   expiry and any CVV; only card payment exists in the sandbox:

   | card | result |
   |---|---|
   | `4000 0000 0000 0001` | payment succeeds (VISA) |
   | `4000 0000 0000 0002` | refused — insufficient funds |
   | `5300 0000 0000 0001` | payment succeeds (Mastercard) |
   | `5300 0000 0000 0002` | refused — insufficient funds |
   | `3700 0000 0000 0001` | payment succeeds (AMEX) |
5. Check `/admin/payments`: one `BOG` row, `PAID`, with the bank's reference
   and transaction id; and the order's payment status is `PAID`.
6. Repeat and **cancel** at the bank's page. The payment should read `FAILED`
   and the order should still exist, orderable on delivery.
7. Switch `payment.card_enabled` back off until the live keys are in place.
8. **Going live:** set `BOG_ENVIRONMENT=live` (or remove it) *and* the live
   credentials, in the same deployment. Leaving the sandbox hosts with card
   payment on is the one state `/admin/launch` blocks outright.

What to watch while testing:

- `/api/payments/bog/callback` must be reachable from the internet over
  **HTTPS**. BoG refuses a non-HTTPS `callback_url`, and the code says so
  itself (`CALLBACK_NOT_HTTPS`) rather than letting the bank return an opaque
  400 — which is also why a local `http://localhost` deployment cannot be
  tested end to end.
- Failures are written to the owner's journal with these names:
  `BOG_START_FAILED`, `BOG_CALLBACK_SIGNATURE`, `BOG_SETTLEMENT_FAILED`,
  `BOG_AMOUNT_MISMATCH`, `BOG_PAYMENT_NEEDS_REVIEW`.
- An abandoned payment leaves a `PENDING` row for ever. That is harmless — the
  order is simply unpaid — but `/admin/payments` will accumulate them.

## Not built

- **TBC.** A database column and a hand-recorded method, no gateway.
- **Refunds through the bank.** `refunds` records one; BoG's refund endpoint is
  not called. A refund is made in the bank's own portal and recorded here.
- **Pre-authorisation** (`capture: "manual"`). Every order is captured
  automatically.
- **Apple Pay / Google Pay / instalments / BNPL.** BoG offers them on the same
  order endpoint; none is requested.
- **A sweep for abandoned `PENDING` payments.** The return page recovers the
  realistic case; a customer who pays and never comes back is not recovered
  until someone looks.
