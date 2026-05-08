import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export default function Unsubscribe() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [state, setState] = useState<"loading" | "valid" | "already" | "invalid" | "submitting" | "done" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) { setState("invalid"); return; }
    (async () => {
      try {
        const r = await fetch(`${SUPABASE_URL}/functions/v1/handle-email-unsubscribe?token=${encodeURIComponent(token)}`, {
          headers: { apikey: SUPABASE_ANON_KEY },
        });
        const data = await r.json();
        if (!r.ok) { setState("invalid"); return; }
        if (data.valid) setState("valid");
        else if (data.reason === "already_unsubscribed") setState("already");
        else setState("invalid");
      } catch (e: any) {
        setError(e?.message || "Erreur inconnue");
        setState("error");
      }
    })();
  }, [token]);

  const confirm = async () => {
    if (!token) return;
    setState("submitting");
    try {
      const { data, error } = await supabase.functions.invoke("handle-email-unsubscribe", { body: { token } });
      if (error) throw error;
      if (data?.success) setState("done");
      else if (data?.reason === "already_unsubscribed") setState("already");
      else setState("error");
    } catch (e: any) {
      setError(e?.message || "Échec du désabonnement");
      setState("error");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="max-w-md w-full p-8 text-center space-y-4">
        <h1 className="text-2xl font-semibold">Désabonnement</h1>
        {state === "loading" && <p className="text-muted-foreground">Vérification du lien…</p>}
        {state === "invalid" && <p className="text-muted-foreground">Ce lien de désabonnement est invalide ou a expiré.</p>}
        {state === "already" && <p className="text-muted-foreground">Tu es déjà désabonné de ces e-mails.</p>}
        {state === "valid" && (
          <>
            <p className="text-muted-foreground">Clique sur le bouton ci-dessous pour ne plus recevoir d'e-mails à cette adresse.</p>
            <Button onClick={confirm} className="w-full">Confirmer le désabonnement</Button>
          </>
        )}
        {state === "submitting" && <p className="text-muted-foreground">Traitement en cours…</p>}
        {state === "done" && <p className="text-foreground">Tu es désabonné. Nous ne t'enverrons plus d'e-mails.</p>}
        {state === "error" && <p className="text-destructive">{error || "Une erreur est survenue."}</p>}
      </Card>
    </div>
  );
}
