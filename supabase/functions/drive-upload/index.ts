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
    if (!auth) return j({ error: "Non autorisé" }, 401);
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: claims } = await supa.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return j({ error: "Non autorisé" }, 401);
    // Service-role client for storage reads — filled/* and signed/* paths are
    // not under the user's folder, so user-scoped RLS would block download.
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { document_path, name = "document.pdf", folder_name = "FillAI" } = await req.json();
    console.log("[drive-upload] start", { document_path, name, folder_name });
    if (!document_path) return j({ error: "document_path requis" }, 400);

    const LOV = Deno.env.get("LOVABLE_API_KEY");
    const KEY = Deno.env.get("GOOGLE_DRIVE_API_KEY");
    if (!LOV) {
      console.error("[drive-upload] missing LOVABLE_API_KEY");
      return j({ error: "Serveur mal configuré : LOVABLE_API_KEY manquante" }, 500);
    }
    if (!KEY) {
      console.error("[drive-upload] missing GOOGLE_DRIVE_API_KEY");
      return j({ error: "Google Drive n'est pas connecté" }, 400);
    }
    const headers = { Authorization: `Bearer ${LOV}`, "X-Connection-Api-Key": KEY };

    // Find or create folder
    const q = encodeURIComponent(`name='${folder_name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const listRes = await fetch(`${DRIVE}/files?q=${q}&fields=files(id,name)`, { headers });
    const listText = await listRes.text();
    if (!listRes.ok) {
      console.error("[drive-upload] folder list failed", listRes.status, listText.slice(0, 500));
      return j({ error: `Échec de la recherche du dossier Drive (${listRes.status}) : ${listText.slice(0, 200)}`, fallback: true }, 502);
    }
    let list: any = {}; try { list = JSON.parse(listText); } catch {}
    let folderId = list.files?.[0]?.id as string | undefined;
    console.log("[drive-upload] folder lookup", { found: !!folderId, folderId });
    if (!folderId) {
      const createdRes = await fetch(`${DRIVE}/files`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ name: folder_name, mimeType: "application/vnd.google-apps.folder" }),
      });
      const createdText = await createdRes.text();
      if (!createdRes.ok) {
        console.error("[drive-upload] folder create failed", createdRes.status, createdText.slice(0, 500));
        return j({ error: `Échec de la création du dossier Drive (${createdRes.status})`, fallback: true }, 502);
      }
      try { folderId = JSON.parse(createdText).id; } catch {}
      console.log("[drive-upload] folder created", { folderId });
    }

    // Download from Supabase storage
    const { data: blob, error: dlErr } = await admin.storage.from("documents").download(document_path);
    if (dlErr || !blob) {
      console.error("[drive-upload] storage download failed", { document_path, dlErr });
      return j({ error: `Fichier introuvable dans le stockage : ${document_path}` }, 404);
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    console.log("[drive-upload] downloaded bytes", bytes.length);

    // Build raw binary multipart body — do NOT base64-encode the file part.
    const boundary = "==FILLAI_BOUNDARY==";
    const meta = JSON.stringify({ name, parents: folderId ? [folderId] : undefined });
    const enc = new TextEncoder();
    const head = enc.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
    );
    const tail = enc.encode(`\r\n--${boundary}--`);
    const body = new Uint8Array(head.length + bytes.length + tail.length);
    body.set(head, 0);
    body.set(bytes, head.length);
    body.set(tail, head.length + bytes.length);

    const up = await fetch(UPLOAD, {
      method: "POST",
      headers: { ...headers, "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    });
    const upText = await up.text();
    console.log("[drive-upload] upload response", up.status, upText.slice(0, 500));
    let file: any = {}; try { file = JSON.parse(upText); } catch { file = { raw: upText }; }
    if (!up.ok || !file?.id) {
      const msg = file?.error?.message || `Drive upload failed (${up.status})`;
      console.error("[drive-upload] upload failed", { status: up.status, file });
      return j({ error: msg, fallback: true, details: file }, 502);
    }

    // Make shareable (best-effort)
    const permRes = await fetch(`${DRIVE}/files/${file.id}/permissions`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ role: "reader", type: "anyone" }),
    });
    if (!permRes.ok) {
      console.warn("[drive-upload] permission set failed", permRes.status, (await permRes.text()).slice(0, 200));
    }

    const metaRes = await fetch(`${DRIVE}/files/${file.id}?fields=id,name,size,mimeType,webViewLink,webContentLink`, { headers });
    const meta2 = await metaRes.json();
    console.log("[drive-upload] success", meta2);

    return j({ ok: true, file: meta2 });
  } catch (e: any) {
    console.error("[drive-upload] unexpected error", e?.message || e);
    return j({ error: e?.message || String(e) }, 500);
  }
});
function j(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
