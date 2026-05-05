import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const DRIVE = "https://connector-gateway.lovable.dev/google_drive/drive/v3";
const UPLOAD = "https://connector-gateway.lovable.dev/google_drive/upload/drive/v3/files?uploadType=multipart";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth) return j({ error: "Unauthorized" }, 401);
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: claims } = await supa.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return j({ error: "Unauthorized" }, 401);

    const { document_path, name = "document.pdf", folder_name = "FillAI" } = await req.json();
    if (!document_path) return j({ error: "document_path required" }, 400);

    const LOV = Deno.env.get("LOVABLE_API_KEY")!;
    const KEY = Deno.env.get("GOOGLE_DRIVE_API_KEY");
    if (!KEY) return j({ error: "Google Drive not connected" }, 400);
    const headers = { Authorization: `Bearer ${LOV}`, "X-Connection-Api-Key": KEY };

    // Find or create folder
    const q = encodeURIComponent(`name='${folder_name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const list = await fetch(`${DRIVE}/files?q=${q}&fields=files(id,name)`, { headers }).then(r => r.json());
    let folderId = list.files?.[0]?.id as string | undefined;
    if (!folderId) {
      const created = await fetch(`${DRIVE}/files`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ name: folder_name, mimeType: "application/vnd.google-apps.folder" }),
      }).then(r => r.json());
      folderId = created.id;
    }

    // Download from Supabase storage
    const { data: blob } = await supa.storage.from("documents").download(document_path);
    if (!blob) return j({ error: "File not found" }, 404);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    const boundary = "==FILLAI_BOUNDARY==";
    const meta = JSON.stringify({ name, parents: folderId ? [folderId] : undefined });
    const enc = new TextEncoder();
    const b64 = b64Encode(bytes);
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Type: application/pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}\r\n--${boundary}--`;

    const up = await fetch(UPLOAD, {
      method: "POST",
      headers: { ...headers, "Content-Type": `multipart/related; boundary=${boundary}` },
      body: enc.encode(body),
    });
    const file = await up.json();
    if (!up.ok) return j({ error: file }, up.status);

    // Make shareable
    await fetch(`${DRIVE}/files/${file.id}/permissions`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "reader", type: "anyone" }),
    });
    const meta2 = await fetch(`${DRIVE}/files/${file.id}?fields=id,name,webViewLink,webContentLink`, { headers }).then(r => r.json());

    return j({ ok: true, file: meta2 });
  } catch (e: any) {
    return j({ error: e?.message || String(e) }, 500);
  }
});
function b64Encode(bytes: Uint8Array) {
  let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function j(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
