import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CheckoutReturn() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session_id");

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="max-w-md w-full p-8 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-primary" />
        <h1 className="mt-4 text-2xl font-bold">
          {sessionId ? "Paiement confirmé !" : "Aucune session trouvée"}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {sessionId
            ? "Merci pour ton abonnement. Ton accès Pro est en cours d'activation."
            : "Retourne au tableau de bord pour réessayer."}
        </p>
        <Link to="/dashboard" className="block mt-6">
          <Button className="w-full">Aller au tableau de bord</Button>
        </Link>
      </Card>
    </div>
  );
}
