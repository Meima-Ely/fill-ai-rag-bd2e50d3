import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function Workspace() {
  return (
    <div>
      <PageHeader title="Workspace Settings" description="General configuration for your workspace." />

      <Card>
        <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">Workspace name</Label>
            <Input id="name" placeholder="BraindCode" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="locale">Locale</Label>
            <Input id="locale" placeholder="fr-FR" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tz">Timezone</Label>
            <Input id="tz" placeholder="Europe/Paris" />
          </div>
          <div className="space-y-2">
            <Label>Members</Label>
            <Input value="1" readOnly />
          </div>
          <div className="sm:col-span-2">
            <Button>Save changes</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
