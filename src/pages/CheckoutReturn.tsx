import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";

export default function CheckoutReturn() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const { user } = useAuth();
  const { isActive, refetch } = useSubscription(user?.id);

  useEffect(() => {
    if (!sessionId || !user) return;
    const interval = window.setInterval(() => refetch(), 1500);
    const stop = window.setTimeout(() => window.clearInterval(interval), 30_000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(stop);
    };
  }, [sessionId, user, refetch]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="max-w-md w-full p-8 text-center">
        {isActive ? (
          <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
        ) : sessionId ? (
          <Loader2 className="mx-auto h-14 w-14 text-primary animate-spin" />
        ) : (
          <CheckCircle2 className="mx-auto h-14 w-14 text-muted-foreground" />
        )}
        <h1 className="mt-4 text-2xl font-bold">
          {!sessionId
            ? "Aucune session trouvée"
            : isActive
            ? "Plan Pro activé !"
            : "Activation de ton abonnement…"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {!sessionId
            ? "Retourne au tableau de bord pour réessayer."
            : isActive
            ? "Merci pour ton abonnement. Les fonctionnalités Pro sont maintenant débloquées."
            : "Nous confirmons ton paiement. Cela ne prend généralement que quelques secondes."}
        </p>
        <Link to="/dashboard" className="block mt-6">
          <Button className="w-full">Aller au tableau de bord</Button>
        </Link>
      </Card>
    </div>
  );
}
