import { Plus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";

export default function Rag() {
  return (
    <div>
      <PageHeader
        title="Knowledge Base"
        description="Sources used by FillAI to auto-fill your documents."
        actions={
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Add source
          </Button>
        }
      />

      <Tabs defaultValue="company">
        <TabsList>
          <TabsTrigger value="company">Company RAG</TabsTrigger>
          <TabsTrigger value="personal">Personal Profile</TabsTrigger>
        </TabsList>
        <TabsContent value="company">
          <Card>
            <CardContent className="p-10 text-center text-sm text-muted-foreground">
              No company sources yet. Connect Drive, Notion or upload files.
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="personal">
          <Card>
            <CardContent className="p-10 text-center text-sm text-muted-foreground">
              Your personal profile is empty. Add identity, address and professional info.
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
