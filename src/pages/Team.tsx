import { UserPlus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function Team() {
  return (
    <div>
      <PageHeader
        title="Team Management"
        description="Invite members and assign roles."
        actions={
          <Button>
            <UserPlus className="mr-2 h-4 w-4" />
            Invite member
          </Button>
        }
      />

      <Card>
        <CardContent className="p-10 text-center text-sm text-muted-foreground">
          Only you for now. Invite teammates to collaborate.
        </CardContent>
      </Card>
    </div>
  );
}
