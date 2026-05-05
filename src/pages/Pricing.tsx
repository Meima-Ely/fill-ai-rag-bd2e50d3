import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Sparkles, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useStripeCheckout } from "@/hooks/useStripeCheckout";
import { useSubscription } from "@/hooks/useSubscription";

const FREE_FEATURES = [
  "5 documents / month",
  "3 RAG sources max",
  "AI field detection",
  "Basic e-signature (no remote requests)",
];

const PRO_FEATURES = [
  "200 documents / month",
  "Unlimited RAG sources",
  "All connectors (Drive, Notion, Airtable, Slack…)",
  "Remote e-signature requests",
  "MCP API tokens for AI agents",
  "Priority support",
];

export default function Pricing() {
  const { user } = useAuth();
  const { isActive } = useSubscription(user?.id);
  const { openCheckout, closeCheckout, isOpen, checkoutElement } = useStripeCheckout();
  const [interval, setInterval] = useState<"month" | "year">("month");

  const priceLabel = interval === "month" ? "29€" : "290€";
  const sub = interval === "month" ? "/month" : "/year (2 months free)";
  const priceId = interval === "month" ? "pro_monthly" : "pro_yearly";

  const startCheckout = () => {
    if (!user) {
      window.location.href = `/auth?redirect=/pricing`;
      return;
    }
    openCheckout({
      priceId,
      quantity: 1,
      customerEmail: user.email,
      userId: user.id,
      returnUrl: `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}`,
    });
  };

  return (
    <div className="min-h-screen bg-background py-12 px-6">
      <div className="max-w-5xl mx-auto">
        <Link to="/" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="mr-1 h-4 w-4" /> Back home
        </Link>

        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold tracking-tight">Simple pricing</h1>
          <p className="text-muted-foreground mt-3">Start free, scale to Pro when you need more.</p>

          <div className="inline-flex items-center gap-1 bg-muted p-1 rounded-full mt-6">
            <button
              onClick={() => setInterval("month")}
              className={`px-4 py-1.5 text-sm rounded-full transition ${interval === "month" ? "bg-background shadow" : ""}`}
            >Monthly</button>
            <button
              onClick={() => setInterval("year")}
              className={`px-4 py-1.5 text-sm rounded-full transition flex items-center gap-2 ${interval === "year" ? "bg-background shadow" : ""}`}
            >
              Yearly <Badge variant="secondary" className="text-[10px]">-17%</Badge>
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <Card>
            <CardContent className="p-8 space-y-5">
              <div>
                <h2 className="text-xl font-semibold">Free</h2>
                <p className="text-3xl font-bold mt-2">0€<span className="text-base font-normal text-muted-foreground">/month</span></p>
                <p className="text-sm text-muted-foreground mt-1">For trying things out.</p>
              </div>
              <ul className="space-y-2 text-sm">
                {FREE_FEATURES.map((f) => (
                  <li key={f} className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />{f}</li>
                ))}
              </ul>
              <Button variant="outline" className="w-full" disabled>
                Current plan
              </Button>
            </CardContent>
          </Card>

          <Card className="border-primary shadow-lg">
            <CardContent className="p-8 space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-semibold flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-primary" /> Pro
                  </h2>
                  <p className="text-3xl font-bold mt-2">{priceLabel}<span className="text-base font-normal text-muted-foreground">{sub}</span></p>
                  <p className="text-sm text-muted-foreground mt-1">For active teams and freelancers.</p>
                </div>
                <Badge>Recommended</Badge>
              </div>
              <ul className="space-y-2 text-sm">
                {PRO_FEATURES.map((f) => (
                  <li key={f} className="flex gap-2"><Check className="h-4 w-4 text-primary mt-0.5" />{f}</li>
                ))}
              </ul>
              <Button onClick={startCheckout} className="w-full" disabled={isActive}>
                {isActive ? "Already subscribed" : `Subscribe ${interval === "month" ? "monthly" : "yearly"}`}
              </Button>
            </CardContent>
          </Card>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-8">
          Cancel anytime — you keep access until the end of your billing period. Taxes and invoices handled automatically.
        </p>
      </div>

      <Dialog open={isOpen} onOpenChange={(o) => !o && closeCheckout()}>
        <DialogContent className="max-w-3xl p-0 max-h-[90vh] overflow-y-auto">
          {checkoutElement}
        </DialogContent>
      </Dialog>
    </div>
  );
}
