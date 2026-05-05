import { Search } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function Documents() {
  return (
    <div>
      <PageHeader title="Documents" description="History of every document processed in this workspace." />

      <Card>
        <CardContent className="p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search documents…" className="pl-9" />
            </div>
            <Button variant="outline">Status</Button>
            <Button variant="outline">Date range</Button>
          </div>

          <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            No documents yet.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
