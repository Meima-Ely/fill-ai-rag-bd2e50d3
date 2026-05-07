import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Loader2, CheckCircle2, AlertCircle, FileText, Pen, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SignaturePad } from "@/components/SignaturePad";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface SigData {
  request: {
    id: string; signer_name: string; signer_email: string;
    status: string; message: string | null; expires_at: string;
    signature_data: string | null;
    signed_pdf_url?: string | null;
  };
  document: { name: string; mime_type: string; signed_url: string | null };
}

export default function Sign() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<SigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [signedPdfUrl, setSignedPdfUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/get-signature-request?token=${token}`;
        const r = await fetch(url, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load");
        setData(j);
        if (j.request.signature_data) setSignatureUrl(j.request.signature_data);
        if (j.request.signed_pdf_url) setSignedPdfUrl(j.request.signed_pdf_url);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleSubmit = async () => {
    if (!signatureUrl || !token) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke("submit-signature", {
        body: { token, signature_data: signatureUrl },
      });
      if (error) throw error;
      if (data?.signed_pdf_url) setSignedPdfUrl(data.signed_pdf_url);
      toast.success("Signature submitted");
      setData((d) => d ? { ...d, request: { ...d.request, status: "signed" } } : d);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md">
          <CardContent className="space-y-2 p-8 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Unable to load</h2>
            <p className="text-sm text-muted-foreground">{error ?? "Not found"}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { request, document: doc } = data;
  const isSigned = request.status === "signed";
  const isExpired = request.status === "expired";

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-5xl items-center justify-between p-4">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary px-3 py-1 text-sm font-bold text-primary-foreground">FillAI</div>
            <span className="text-sm text-muted-foreground">Document signing</span>
          </div>
          <Badge
            variant={isSigned ? "default" : isExpired ? "destructive" : "secondary"}
            className={isSigned ? "bg-green-500/15 text-green-600 hover:bg-green-500/15" : ""}
          >
            {isSigned ? "Signed" : isExpired ? "Expired" : "Awaiting signature"}
          </Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-4 p-4 lg:grid-cols-[1fr_320px]">
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            {doc.signed_url && doc.mime_type?.includes("pdf") ? (
              <div className="relative">
                <iframe
                  src={`${doc.signed_url}#view=FitH&toolbar=1`}
                  title="Document"
                  className="h-[60vh] w-full bg-muted md:h-[700px]"
                  sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                />
                <a
                  href={doc.signed_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute right-3 top-3 rounded-md bg-background/90 px-3 py-1 text-xs font-medium shadow hover:bg-background"
                >
                  Open in new tab ↗
                </a>
              </div>
            ) : (
              <div className="flex h-[400px] items-center justify-center text-sm text-muted-foreground">
                <div className="text-center">
                  <FileText className="mx-auto mb-2 h-10 w-10" />
                  Document preview unavailable
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Document</p>
                <p className="font-medium">{doc.name}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-muted-foreground">Signer</p>
                <p className="text-sm">{request.signer_name}</p>
                <p className="text-xs text-muted-foreground">{request.signer_email}</p>
              </div>
              {request.message && (
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Message</p>
                  <p className="text-sm italic">"{request.message}"</p>
                </div>
              )}

              {isSigned ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-green-500/30 bg-green-500/10 p-4 text-center">
                    <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-green-500" />
                    <p className="text-sm font-medium">Thanks for signing!</p>
                    {signatureUrl && (
                      <img src={signatureUrl} alt="Your signature" className="mx-auto mt-3 max-h-20" />
                    )}
                  </div>
                  {signedPdfUrl && (
                    <Button asChild className="w-full">
                      <a href={signedPdfUrl} target="_blank" rel="noopener noreferrer" download>
                        <Download className="mr-2 h-4 w-4" />
                        Download signed document
                      </a>
                    </Button>
                  )}
                </div>
              ) : isExpired ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-center text-sm">
                  This signature request has expired.
                </div>
              ) : (
                <>
                  <div className="rounded-lg border bg-muted/30 p-3">
                    {signatureUrl ? (
                      <img src={signatureUrl} alt="Signature preview" className="mx-auto max-h-24" />
                    ) : (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        No signature yet
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => setPadOpen(true)}>
                      <Pen className="mr-1 h-4 w-4" />
                      {signatureUrl ? "Change" : "Add signature"}
                    </Button>
                  </div>
                  <Button
                    className="w-full"
                    onClick={handleSubmit}
                    disabled={!signatureUrl || submitting}
                  >
                    {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Submit signature
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <SignaturePad
        open={padOpen}
        onOpenChange={setPadOpen}
        defaultName={request.signer_name}
        saveToProfile={false}
        onAdopt={(url) => setSignatureUrl(url)}
      />
    </div>
  );
}
