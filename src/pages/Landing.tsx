import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Sparkles,
  PenTool,
  Send,
  Mail,
  Brain,
  Plug,
  Upload as UploadIcon,
  Play,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import ogImage from "@/assets/og-fillai.jpg";
import { useAuth } from "@/hooks/useAuth";
import { useStripeCheckout } from "@/hooks/useStripeCheckout";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const FEATURES = [
  { icon: Brain, title: "AI-Powered Detection", desc: "Detects every field — even on scanned PDFs — using vision models." },
  { icon: Sparkles, title: "Smart RAG Memory", desc: "Learns from your data and auto-fills the next document for you." },
  { icon: FileText, title: "DocuSign-like Editor", desc: "Click any zone for manual control, drag-and-drop signatures." },
  { icon: PenTool, title: "E-Signature Built-in", desc: "Legally valid signatures with audit trail. No third-party needed." },
  { icon: Mail, title: "Branded Emails", desc: "AI writes the email using your brand colors, logo and signature." },
  { icon: Plug, title: "10+ Integrations", desc: "Gmail, Drive, Notion, Slack, HubSpot, Airtable and more." },
];

const STEPS = [
  { icon: UploadIcon, label: "Upload" },
  { icon: Brain, label: "Analyze" },
  { icon: Sparkles, label: "Fill" },
  { icon: PenTool, label: "Sign" },
  { icon: Send, label: "Send" },
];

const PLANS = [
  {
    id: "free",
    name: "Free",
    price: "0€",
    cadence: "/month",
    features: ["10 documents / month", "1 user", "Basic RAG (5 sources)", "E-signature included"],
    cta: "Start for free",
    highlight: false,
  },
  {
    id: "pro",
    name: "Pro",
    price: "29€",
    cadence: "/month",
    features: ["200 documents / month", "5 users", "Unlimited RAG sources", "All connectors", "Branded emails"],
    cta: "Subscribe to Pro",
    highlight: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: "Custom",
    cadence: "",
    features: ["Unlimited everything", "SSO / SAML", "Dedicated support", "On-premise option", "SLA 99.9%"],
    cta: "Contact sales",
    highlight: false,
  },
];

export default function Landing() {
  const [videoOpen, setVideoOpen] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openCheckout, closeCheckout, isOpen, checkoutElement } = useStripeCheckout();

  const handlePlanCta = (planId: string) => {
    if (planId === "free") return navigate("/auth");
    if (planId === "enterprise") {
      window.location.href = "mailto:hello@braindcode.com?subject=Enterprise%20plan";
      return;
    }
    if (planId === "pro") {
      if (!user) return navigate("/auth?next=/dashboard");
      openCheckout({
        priceId: "pro_monthly",
        quantity: 1,
        customerEmail: user.email,
        userId: user.id,
        returnUrl: `${window.location.origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}`,
      });
    }
  };

  useEffect(() => {
    document.title = "FillAI — AI-Powered PDF Form Filler with E-Signature";

    const setMeta = (name: string, content: string, attr: "name" | "property" = "name") => {
      let el = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, name);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    setMeta(
      "description",
      "Fill any PDF or Word form automatically using AI. Detect fields, sign, and send — all in 60 seconds.",
    );
    setMeta("og:title", "FillAI — AI-Powered PDF Form Filler with E-Signature", "property");
    setMeta(
      "og:description",
      "Upload a form, let AI fill it from your data, sign it and send it — all in one workflow.",
      "property",
    );
    setMeta("og:image", ogImage, "property");
    setMeta("og:type", "website", "property");
    setMeta("twitter:card", "summary_large_image");

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = "https://fillai.braindcode.com/";

    const ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "FillAI",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "AI-powered PDF form filler with built-in e-signature. Detect, fill, sign and send any document in 60 seconds.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
      aggregateRating: { "@type": "AggregateRating", ratingValue: "4.9", ratingCount: "120" },
    });
    document.head.appendChild(ld);
    return () => {
      ld.remove();
    };
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-border/50 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <Link to="/" className="flex items-center gap-2 font-bold">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/60 text-primary-foreground">
              <Sparkles className="h-4 w-4" />
            </div>
            FillAI
          </Link>
          <nav className="hidden gap-8 text-sm text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#how" className="hover:text-foreground">How it works</a>
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
            <Link to="/docs/api" className="hover:text-foreground">API</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/auth"><Button variant="ghost" size="sm">Sign in</Button></Link>
            <Link to="/auth"><Button size="sm">Start free</Button></Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-primary/10 via-background to-background" />
        <div className="mx-auto max-w-7xl px-6 py-20 md:py-32">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div className="animate-fade-in">
              <Badge variant="secondary" className="mb-6">
                <CheckCircle2 className="mr-1 h-3 w-3" />
                Built during BraindCode Hackathon — 100% accuracy on first test
              </Badge>
              <h1 className="text-4xl font-bold tracking-tight md:text-6xl">
                Fill any document in <span className="bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent">60 seconds.</span> With AI.
              </h1>
              <p className="mt-6 text-lg text-muted-foreground md:text-xl">
                Upload a PDF or Word form, let AI detect every field, fill it from your data,
                sign it, and send it — all in one workflow.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/auth">
                  <Button size="lg" className="gap-2">
                    Start for free <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Button size="lg" variant="outline" className="gap-2" onClick={() => setVideoOpen(true)}>
                  <Play className="h-4 w-4" /> Watch demo
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">No credit card required · Free forever plan</p>
            </div>

            {/* Animated demo */}
            <div className="relative">
              <Card className="overflow-hidden border-border/50 bg-card/50 p-6 shadow-2xl backdrop-blur">
                <div className="mb-4 flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-destructive/60" />
                  <div className="h-2 w-2 rounded-full bg-yellow-500/60" />
                  <div className="h-2 w-2 rounded-full bg-green-500/60" />
                  <div className="ml-2 text-xs text-muted-foreground">contract.pdf</div>
                </div>
                <div className="space-y-3">
                  {[
                    { label: "Full name", value: "Jane Doe", delay: 0 },
                    { label: "Email", value: "jane@acme.io", delay: 200 },
                    { label: "Company", value: "Acme Inc.", delay: 400 },
                    { label: "SIRET", value: "552 100 554 00013", delay: 600 },
                    { label: "Date", value: "2026-05-05", delay: 800 },
                  ].map((f) => (
                    <div key={f.label} className="rounded-md border border-border/50 bg-background/50 p-3">
                      <div className="mb-1 text-xs text-muted-foreground">{f.label}</div>
                      <div
                        className="h-5 overflow-hidden font-mono text-sm text-primary"
                        style={{ animation: `fade-in 0.4s ease-out ${f.delay}ms both` }}
                      >
                        {f.value}
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    <span>5 fields filled · ready to sign</span>
                  </div>
                </div>
              </Card>
            </div>
          </div>

          {/* Logos */}
          <div className="mt-20">
            <p className="text-center text-xs uppercase tracking-wider text-muted-foreground">
              Works with the tools you already use
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-4 text-sm font-medium text-muted-foreground">
              {["Gmail", "Google Drive", "Notion", "Slack", "HubSpot", "Airtable", "DocuSign", "Zapier"].map((n) => (
                <span key={n} className="opacity-70 transition hover:opacity-100">{n}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold md:text-4xl">Everything you need to kill paperwork</h2>
          <p className="mt-4 text-muted-foreground">
            From detection to signature delivery — one platform replaces six.
          </p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-6 transition hover:border-primary/40 hover:shadow-lg">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-y border-border/50 bg-muted/30 py-24">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold md:text-4xl">From upload to signed in 60 seconds</h2>
            <p className="mt-4 text-muted-foreground">5 steps. Zero manual entry.</p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-5">
            {STEPS.map((s, i) => (
              <div key={s.label} className="relative">
                <Card className="flex flex-col items-center gap-3 p-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <s.icon className="h-5 w-5" />
                  </div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">Step {i + 1}</div>
                  <div className="font-semibold">{s.label}</div>
                </Card>
                {i < STEPS.length - 1 && (
                  <ArrowRight className="absolute right-[-12px] top-1/2 hidden h-4 w-4 -translate-y-1/2 text-muted-foreground md:block" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MCP-ready */}
      <section className="border-y border-border/50 bg-muted/30 py-20">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" /> MCP-ready
          </div>
          <h2 className="mt-4 text-3xl font-bold md:text-4xl">Connect FillAI to your AI agents</h2>
          <p className="mt-4 text-muted-foreground">
            FillAI ships a Model Context Protocol server. Plug it into Claude Desktop, Cursor, or any MCP-compatible agent
            and let your AI fill, sign, and send documents on your behalf.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-6 text-sm text-muted-foreground">
            <span>Claude Desktop</span><span>·</span><span>Cursor</span><span>·</span><span>ChatGPT Agents</span>
          </div>
          <Link to="/docs/mcp" className="mt-8 inline-block">
            <Button variant="outline">Read the MCP docs →</Button>
          </Link>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold md:text-4xl">Simple, transparent pricing</h2>
          <p className="mt-4 text-muted-foreground">Start free. Upgrade when you scale.</p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {PLANS.map((p) => (
            <Card
              key={p.name}
              className={`relative p-8 ${p.highlight ? "border-primary shadow-lg shadow-primary/10" : ""}`}
            >
              {p.highlight && (
                <Badge className="absolute -top-3 left-1/2 -translate-x-1/2">Most popular</Badge>
              )}
              <h3 className="text-lg font-semibold">{p.name}</h3>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-4xl font-bold">{p.price}</span>
                <span className="text-muted-foreground">{p.cadence}</span>
              </div>
              <ul className="mt-6 space-y-3 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                    {f}
                  </li>
                ))}
              </ul>
              <Button
                className="mt-8 w-full"
                variant={p.highlight ? "default" : "outline"}
                onClick={() => handlePlanCta(p.id)}
              >
                {p.cta}
              </Button>
            </Card>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-6 pb-24">
        <Card className="bg-gradient-to-br from-primary/10 via-card to-card p-12 text-center">
          <h2 className="text-3xl font-bold md:text-4xl">Ready to end paperwork?</h2>
          <p className="mt-4 text-muted-foreground">
            Join teams shipping filled, signed documents in under a minute.
          </p>
          <Link to="/auth">
            <Button size="lg" className="mt-8 gap-2">
              Start for free <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </Card>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/50 py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-sm text-muted-foreground md:flex-row">
          <p>© {new Date().getFullYear()} FillAI by BraindCode. All rights reserved.</p>
          <div className="flex gap-6">
            <Link to="/docs/api" className="hover:text-foreground">API docs</Link>
            <a href="mailto:hello@braindcode.com" className="hover:text-foreground">Contact</a>
          </div>
        </div>
      </footer>

      {/* Video modal */}
      {videoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setVideoOpen(false)}
        >
          <div className="relative w-full max-w-3xl">
            <button
              onClick={() => setVideoOpen(false)}
              className="absolute -top-10 right-0 text-primary-foreground"
              aria-label="Close"
            >
              <X className="h-6 w-6" />
            </button>
            <div className="aspect-video overflow-hidden rounded-lg bg-card">
              <iframe
                className="h-full w-full"
                src="https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1"
                title="FillAI demo"
                allow="autoplay; encrypted-media"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}

      <Dialog open={isOpen} onOpenChange={(o) => !o && closeCheckout()}>
        <DialogContent className="max-w-3xl p-0 max-h-[90vh] overflow-y-auto">
          {checkoutElement}
        </DialogContent>
      </Dialog>
    </div>
  );
}
