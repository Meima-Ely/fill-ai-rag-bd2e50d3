import { FileText, Clock, Gauge, Users } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const metrics = [
  { label: "Documents filled", value: "0", icon: FileText, hint: "this month" },
  { label: "Time saved", value: "0h", icon: Clock, hint: "vs manual entry" },
  { label: "Avg fill rate", value: "—", icon: Gauge, hint: "AI auto-fill" },
  { label: "Active members", value: "1", icon: Users, hint: "in workspace" },
];

export default function Dashboard() {
  return (
    <div>
      <PageHeader title="Dashboard" description="Overview of your workspace activity." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((m) => (
          <Card key={m.label} className="shadow-glow">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{m.label}</CardTitle>
              <m.icon className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{m.value}</div>
              <p className="text-xs text-muted-foreground">{m.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent documents</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            No documents yet. Upload your first PDF from the Upload & Fill page.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
