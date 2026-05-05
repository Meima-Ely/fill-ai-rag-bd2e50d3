import { useState } from "react";
import { Loader2, CreditCard, ExternalLink, Receipt, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useStripeCheckout } from "@/hooks/useStripeCheckout";
import { supabase } from "@/integrations/supabase/client";
import { getStripeEnvironment } from "@/lib/stripe";

const STATUS_LABEL: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  active: { label: "Active", variant: "default" },
  trialing: { label: "Trial", variant: "default" },
  past_due: { label: "Payment due", variant: "destructive" },
  canceled: { label: "Canceled", variant: "outline" },
  incomplete: { label: "Incomplete", variant: "secondary" },
  unpaid: { label: "Unpaid", variant: "destructive" },
  paused: { label: "Paused", variant: "secondary" },
};

export function SubscriptionCard() {
  const { user } = useAuth();
  const { subscription, isActive, loading } = useSubscription(user?.id);
  const { openCheckout, closeCheckout, isOpen, checkoutElement } = useStripeCheckout();
  const [portalLoading, setPortalLoading] = useState(false);

  async function openPortal() {
    setPortalLoading(true);
    const { data, error } = await supabase.functions.invoke("create-portal-session", {
      body: {
        returnUrl: `${window.location.origin}/workspace`,
        environment: getStripeEnvironment(),
      },
    });
    setPortalLoading(false);
    if (error || !data?.url) {
      toast.error(error?.message || "Could not open billing portal");
      return;
    }
    window.open(data.url, "_blank", "noopener");
  }

  function startCheckout() {
    if (!user) return;
    openCheckout({
      priceId: "pro_monthly",
      quantity: 1,
      customerEmail: user.email,
      userId: user.id,
      returnUrl: `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}`,
    });
  }

  const status = subscription
    ? STATUS_LABEL[subscription.status] ?? { label: subscription.status, variant: "secondary" as const }
    : null;
  const periodEnd = subscription?.current_period_end ? new Date(subscription.current_period_end) : null;

  return (
    <>
      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <CreditCard className="h-4 w-4" /> Subscription
              </h3>
              <p className="text-sm text-muted-foreground">
                Manage your plan, payment method, and invoices.
              </p>
            </div>
            {status && <Badge variant={status.variant}>{status.label}</Badge>}
          </div>

          {loading ? (
            <div className="flex items-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : subscription ? (
            <div className="space-y-3">
              <div className="rounded-md border bg-muted/30 p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Plan</span>
                  <span className="font-medium">{subscription.price_id || "Pro"}</span>
                </div>
                {periodEnd && (
                  <div className="mt-1 flex justify-between">
                    <span className="text-muted-foreground">
                      {subscription.cancel_at_period_end || subscription.status === "canceled"
                        ? "Access until"
                        : "Renews on"}
                    </span>
                    <span className="font-medium">{periodEnd.toLocaleDateString()}</span>
                  </div>
                )}
              </div>

              {subscription.cancel_at_period_end && (
                <div className="rounded-md border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950/30 dark:text-orange-200">
                  Your subscription is scheduled to end on {periodEnd?.toLocaleDateString()}. You can renew it from the billing portal.
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button onClick={openPortal} disabled={portalLoading}>
                  {portalLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-2 h-4 w-4" />}
                  {subscription.cancel_at_period_end ? "Renew subscription" : "Manage subscription"}
                </Button>
                <Button variant="outline" onClick={openPortal} disabled={portalLoading}>
                  <Receipt className="mr-2 h-4 w-4" /> Invoice history
                </Button>
                {!isActive && (
                  <Button variant="secondary" onClick={startCheckout}>
                    <Sparkles className="mr-2 h-4 w-4" /> Subscribe again
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                You are on the Free plan. Upgrade to Pro for 29€/month — 200 documents/month, unlimited RAG sources and all connectors.
              </p>
              <Button onClick={startCheckout}>
                <Sparkles className="mr-2 h-4 w-4" /> Upgrade to Pro
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isOpen} onOpenChange={(o) => !o && closeCheckout()}>
        <DialogContent className="max-w-3xl p-0 max-h-[90vh] overflow-y-auto">
          {checkoutElement}
        </DialogContent>
      </Dialog>
    </>
  );
}
