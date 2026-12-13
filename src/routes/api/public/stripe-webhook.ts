import { createFileRoute } from "@tanstack/react-router";
import { cardPaymentsReady, verifyStripeSignature } from "@/lib/stripe.server";

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["STRIPE_WEBHOOK_SECRET"];
        if (!secret || !cardPaymentsReady()) return new Response("Not configured", { status: 503 });
        const raw = await request.text();
        const ok = await verifyStripeSignature(raw, request.headers.get("stripe-signature") ?? "", secret);
        if (!ok) return new Response("Invalid signature", { status: 401 });

        const event = JSON.parse(raw) as { type?: string; data?: { object?: any } };
        if (event.type !== "checkout.session.completed") return new Response("ignored");
        const s = event.data?.object ?? {};
        const orderId = s.metadata?.order_id;
        if (!orderId || s.payment_status !== "paid" || s.currency !== "xof") return new Response("ignored");

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: order } = await supabaseAdmin
          .from("orders").select("id,total_amount,payment_status").eq("id", orderId).maybeSingle();
        // Only mark paid when Stripe collected exactly the order total.
        if (!order || Math.round(Number(order.total_amount)) !== Number(s.amount_total)) {
          console.error("[stripe-webhook] amount mismatch or unknown order", orderId);
          return new Response("mismatch");
        }
        if (order.payment_status !== "paid") {
          const { error } = await supabaseAdmin.from("orders").update({ payment_status: "paid" }).eq("id", orderId);
          if (error) return new Response("Retry later", { status: 500 });
        }
        return new Response("ok");
      },
    },
  },
});
