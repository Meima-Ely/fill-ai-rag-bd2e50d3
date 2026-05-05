import { UploadCloud, ScanSearch, PenLine } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";

const steps = [
  { n: 1, label: "Upload", icon: UploadCloud, desc: "Drop your PDF or document." },
  { n: 2, label: "Detect & Fill", icon: ScanSearch, desc: "AI extracts and fills fields." },
  { n: 3, label: "Sign & Send", icon: PenLine, desc: "Collect signatures and deliver." },
];

export default function Upload() {
  return (
    <div>
      <PageHeader
        title="Upload & Fill"
        description="Upload any document — FillAI detects fields and completes them automatically."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {steps.map((s) => (
          <Card key={s.n} className="shadow-glow">
            <CardContent className="flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <s.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Step {s.n}
                </div>
                <div className="text-sm font-semibold">{s.label}</div>
                <div className="text-xs text-muted-foreground">{s.desc}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="p-10">
          <div className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-16 text-center">
            <UploadCloud className="mx-auto h-12 w-12 text-primary" />
            <p className="mt-4 text-base font-medium">Drag & drop your document here</p>
            <p className="mt-1 text-sm text-muted-foreground">PDF, DOCX up to 20 MB</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
