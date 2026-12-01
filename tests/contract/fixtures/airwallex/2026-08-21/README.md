# Airwallex recorded shapes, API version `2026-08-21`

The pinned version is `src/modules/payments/airwallex/version.ts`; this directory's name equals
it (spec 014 AC-5). No Airwallex account exists yet, so these are **Airwallex's documented
shapes**, written field for field from the API reference of the pinned version
(`airwallex.com/docs/api`: payment intents, payment attempts, refunds, payment disputes,
financial transactions, the authentication login, the webhook event envelope and the error
object), not recordings of our account. TASK-500's carry-forward re-records them against the
sandbox once the founder's sandbox credentials exist (spec 014 §12 action 5), together with
AC-9's 3DS proof.

| File | What it stands for |
|---|---|
| `login.json` | `POST /api/v1/authentication/login` response |
| `payment_intent.json` | a payment intent, `REQUIRES_PAYMENT_METHOD` |
| `payment_attempt.json` | a card attempt as `latest_payment_attempt` carries it, captured |
| `refund.json` | `POST /api/v1/pa/refunds/create` response |
| `payment_dispute.json` | `GET /api/v1/pa/payment_disputes/{id}` response |
| `financial_transaction.json` | one item of `GET /api/v1/financial_transactions` |
| `event.json` | the webhook envelope (`id`, `name`, `account_id`, `data.object`, `created_at`, `version`) |
| `error.json` | the error object (`code`, `message`, `source`) |

`tests/contract/support/airwallex-emulator.ts` serves them through MSW with the request's
values and the emulated state laid over them. Secrets and tokens are `placeholder-…` values
(the `.gitleaks.toml` placeholder rule); card values are Airwallex's documented test card
(`4111 1111 1111 1111`, last four `1111`). No name, email, phone or address appears (AC-5's scan,
`tests/contract/airwallex-adapter.test.ts`).
