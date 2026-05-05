import { ImagePlus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function Brand() {
  return (
    <div>
      <PageHeader title="Brand Configuration" description="Your colors and logo on AI-generated emails." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-4 p-6">
            <div>
              <Label>Logo</Label>
              <div className="mt-2 flex h-32 items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted/30 text-muted-foreground">
                <ImagePlus className="mr-2 h-5 w-5" />
                Upload logo
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="primary">Primary color</Label>
                <Input id="primary" type="color" defaultValue="#0070e8" className="h-10 p-1" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="secondary">Accent color</Label>
                <Input id="secondary" type="color" defaultValue="#FFA500" className="h-10 p-1" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="font">Font family</Label>
              <Input id="font" defaultValue="DM Sans" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <Label>Email signature preview</Label>
            <div className="mt-2 rounded-lg border border-border bg-muted/30 p-6 text-sm text-muted-foreground">
              Preview will render here once branding is configured.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
