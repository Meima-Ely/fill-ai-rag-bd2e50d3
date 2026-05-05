import { createClient } from "npm:@supabase/supabase-js@2";
import { createStripeClient, type StripeEnv } from "../_shared/stripe.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const env = (url.searchParams.get("env") || "sandbox") as StripeEnv;
  if (env !== "sandbox" && env !== "live") return new Response("Invalid env", { status: 400 });

  const stripe = createStripeClient(env);
  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  const secret = env === "sandbox"
    ? Deno.env.get("PAYMENTS_SANDBOX_WEBHOOK_SECRET")
    : Deno.env.get("PAYMENTS_LIVE_WEBHOOK_SECRET");
  if (!secret) return new Response("Webhook secret not configured", { status: 500 });

  const body = await req.text();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, secret);
  } catch (e) {
    return new Response(`Invalid signature: ${(e as Error).message}`, { status: 400 });
  }

  try {
    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const sub = event.data.object as any;
      const userId = sub.metadata?.userId;
      if (!userId) {
        console.log("No userId in subscription metadata", sub.id);
        return new Response("ok", { status: 200 });
      }
      const item = sub.items?.data?.[0];
      const price = item?.price;
      const priceLookupKey = price?.lookup_key || null;
      const productId = typeof price?.product === "string" ? price.product : price?.product?.id || null;
      const periodEnd = item?.current_period_end || sub.current_period_end;

      await supabase.from("subscriptions").upsert(
        {
          user_id: userId,
          stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
          stripe_subscription_id: sub.id,
          status: sub.status,
          price_id: priceLookupKey,
          product_id: productId,
          current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
          cancel_at_period_end: !!sub.cancel_at_period_end,
          environment: env,
        },
        { onConflict: "stripe_subscription_id" },
      );
    }
    return new Response("ok", { status: 200 });
  } catch (e) {
    console.error("webhook error", e);
    return new Response(`Error: ${(e as Error).message}`, { status: 500 });
  }
});
