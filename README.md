# QwerySMP Store

## Run locally

```sh
npm install
npm run dev
```

## Connect Stripe in test mode

1. In Stripe Dashboard, switch to **Test mode** and copy the test secret key (`sk_test_...`).
2. Copy `.env.example` to `.env.local`, then set `STRIPE_SECRET_KEY` and `APP_URL=http://localhost:5173`.
3. Restart the Vite server and use Stripe's test card details on the hosted Checkout page.

The secret key is only read by server code and must never use a `VITE_` prefix or be committed. The API rejects live keys. For Vercel deployment, set `STRIPE_SECRET_KEY` and `APP_URL` as server environment variables; `APP_URL` must be the canonical HTTPS store URL.

This integration is test-only. It does not confirm orders or deliver Minecraft items. Do not enable live payments until verified Stripe webhooks, persistent order handling, refund/subscription handling, and the Minecraft plugin/API delivery endpoint are implemented and tested.
