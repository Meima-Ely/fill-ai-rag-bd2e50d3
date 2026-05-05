import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const ENDPOINT = "https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp";

const TOOLS = [
  { name: "list_documents", desc: "List the user's documents." },
  { name: "analyze_document", desc: "Detect fillable fields in a PDF/Word document." },
  { name: "fill_document", desc: "Auto-fill a document using profile + RAG memory." },
  { name: "search_rag", desc: "Search RAG knowledge base." },
  { name: "create_signature_request", desc: "Send an e-signature request." },
  { name: "send_email", desc: "Send the filled document by email." },
];

const CONFIG_JSON = `{
  "mcpServers": {
    "fillai": {
      "url": "${ENDPOINT}",
      "headers": { "Authorization": "Bearer YOUR_FAI_TOKEN" }
    }
  }
}`;

export default function McpDocs() {
  useEffect(() => {
    document.title = "MCP Server — FillAI";
    const meta = document.querySelector('meta[name="description"]') ?? (() => {
      const m = document.createElement("meta"); m.setAttribute("name", "description"); document.head.appendChild(m); return m;
    })();
    meta.setAttribute("content", "Connect FillAI to Claude Desktop, Cursor, and ChatGPT through the Model Context Protocol.");
  }, []);

  const copy = (text: string) => { navigator.clipboard.writeText(text); toast.success("Copied"); };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto flex items-center justify-between p-4">
          <Link to="/" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back to FillAI
          </Link>
          <Link to="/workspace"><Button size="sm">Generate token</Button></Link>
        </div>
      </header>

      <main className="container mx-auto max-w-3xl space-y-8 px-4 py-12">
        <div className="space-y-3">
          <h1 className="text-4xl font-bold tracking-tight">MCP Server</h1>
          <p className="text-lg text-muted-foreground">
            Connect FillAI to AI agents that speak the Model Context Protocol — Claude Desktop, Cursor, ChatGPT Agents, and more.
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">1. Endpoint</h2>
            <div className="flex gap-2">
              <code className="flex-1 rounded-md bg-muted px-3 py-2 text-sm font-mono break-all">{ENDPOINT}</code>
              <Button variant="outline" size="icon" onClick={() => copy(ENDPOINT)}><Copy className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">2. Generate a token</h2>
            <p className="text-sm text-muted-foreground">
              Go to <Link to="/workspace" className="underline">Workspace settings → MCP Access</Link> and click "Generate token".
              Copy the <code>fai_…</code> value (shown only once).
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">3. Configure your agent</h2>
            <p className="text-sm text-muted-foreground">
              Add this to <code>claude_desktop_config.json</code> (or your agent's MCP config), replacing <code>YOUR_FAI_TOKEN</code>.
            </p>
            <div className="relative">
              <pre className="overflow-x-auto rounded-md bg-muted p-4 text-xs font-mono">{CONFIG_JSON}</pre>
              <Button variant="outline" size="icon" className="absolute right-2 top-2" onClick={() => copy(CONFIG_JSON)}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6 space-y-3">
            <h2 className="text-lg font-semibold">Available tools</h2>
            <ul className="space-y-2 text-sm">
              {TOOLS.map((t) => (
                <li key={t.name} className="flex gap-3">
                  <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs h-fit">{t.name}</code>
                  <span className="text-muted-foreground">{t.desc}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          Spec compliant with MCP Streamable HTTP. Need help? <a href="mailto:support@braindcode.com" className="underline">Contact us</a>.
        </p>
      </main>
    </div>
  );
}
