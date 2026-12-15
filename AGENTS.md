<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Sensitive administrator mutations and their audit records must commit atomically through database RPCs; audit records are append-only and readable only by non-suspended administrators.
- Audit snapshots project only relevant administrative fields, never entire profiles or secret configuration values, to minimize sensitive data retention.
- Manual audit AI review reloads selected event IDs through the caller's RLS client and revalidates non-suspended administrator roles server-side; models receive allowlisted, contact-free snapshots and never execute administrative actions.
- AI review uses request-local Responses streaming helpers under src/lib/ai and a raw HTTP server route; terminal provider denial state is durable and blocks subsequent calls until access is restored.

- Public Lovable Cloud connection values are defined as fallbacks in vite.config.ts because .env is excluded from the saved project, so hosted builds would otherwise ship without them.

- Payment credentials are read only in server modules; Stripe checkout stays disabled until explicit activation and webhook signing configuration, to prevent unconfirmed live charges.
- Stripe must use only STRIPE_SECRET_KEY, never the legacy STRIPE_LIVE_API_KEY slot containing a SasPay credential, to prevent cross-provider secret disclosure.
- Stripe also accepts STRIPE_TEST_API_KEY only when it starts with sk_test_, and SasPay refuses sk_live_ keys unless SASPAY_ALLOW_LIVE=true, because every credential the owner supplied so far is a test key.
- The payment test journey at /admin/payment-tests is gated server-side by canReviewAudit, offers checkout only for providers whose key is a test key, and creates or deletes only the caller's own is_demo orders with TEST- references, so tests never charge real money or touch real orders.
