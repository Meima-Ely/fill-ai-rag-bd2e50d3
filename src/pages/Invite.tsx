import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export default function Invite() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"checking" | "ready" | "accepting" | "done" | "error">("checking");
  const [error, setError] = useState("");

  useEffect(() => { (async () => {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) { navigate(`/auth?redirect=/invite/${token}`); return; }
    setStatus("ready");
  })(); }, [token, navigate]);

  async function accept() {
    setStatus("accepting");
    const { data, error } = await supabase.functions.invoke("accept-invitation", { body: { invitation_token: token } });
    if (error || (data as any)?.error) {
      setError((data as any)?.error || error?.message || "Échec");
      setStatus("error");
    } else {
      setStatus("done");
      setTimeout(() => navigate("/"), 1500);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardContent className="p-8 text-center space-y-4">
          {status === "checking" && <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />}
          {status === "ready" && (
            <>
              <h2 className="text-xl font-semibold">Tu as été invité</h2>
              <p className="text-sm text-muted-foreground">Rejoins l'espace de travail pour collaborer.</p>
              <Button onClick={accept} className="w-full">Accepter l'invitation</Button>
            </>
          )}
          {status === "accepting" && <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />}
          {status === "done" && (
            <>
              <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
              <p>Bienvenue à bord ! Redirection…</p>
            </>
          )}
          {status === "error" && (
            <>
              <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" onClick={() => navigate("/")}>Aller au tableau de bord</Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
