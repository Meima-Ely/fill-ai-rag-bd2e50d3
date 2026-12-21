// Appel direct à l'API Gemini (Google AI Studio), sans passerelle Lovable.
//
// Les fonctions de FillAI construisent leurs requêtes au format "chat completions"
// (messages, tools, tool_choice, response_format). Ce module accepte exactement ce
// format, le traduit vers l'API native Gemini (generateContent) et renvoie une
// réponse au même format. Le reste du code n'a donc pas besoin de changer.
//
// Variables d'environnement (secrets Supabase) :
//   GEMINI_API_KEY     (obligatoire)  clé créée sur https://aistudio.google.com
//   GEMINI_MODEL       (facultatif)   modèle principal, défaut : gemini-flash-latest
//   GEMINI_MODEL_LITE  (facultatif)   modèle léger, défaut : gemini-flash-lite-latest

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

type Json = Record<string, unknown>;

export function geminiConfigured(): boolean {
  return !!Deno.env.get("GEMINI_API_KEY");
}

function resolveModel(requested: unknown): string {
  const lite = typeof requested === "string" && requested.includes("lite");
  if (lite) return Deno.env.get("GEMINI_MODEL_LITE") || "gemini-flash-lite-latest";
  return Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest";
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function urlToInlinePart(url: string, fallbackMime = "application/octet-stream"): Promise<Json> {
  const m = url.match(/^data:([^;,]+)(;base64)?,(.*)$/s);
  if (m) {
    const mimeType = m[1];
    const data = m[2] ? m[3] : btoa(decodeURIComponent(m[3]));
    return { inlineData: { mimeType, data } };
  }
  // URL http(s) : on télécharge le fichier et on l'envoie en ligne.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status}) : ${url}`);
  const mimeType = res.headers.get("content-type")?.split(";")[0] || fallbackMime;
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { inlineData: { mimeType, data: btoa(bin) } };
}

async function toParts(content: unknown): Promise<Json[]> {
  if (content == null) return [];
  if (typeof content === "string") return content ? [{ text: content }] : [];
  if (!Array.isArray(content)) return [{ text: JSON.stringify(content) }];
  const parts: Json[] = [];
  for (const c of content as Json[]) {
    if (c.type === "text" && typeof c.text === "string") {
      parts.push({ text: c.text });
    } else if (c.type === "image_url") {
      const iu = c.image_url as Json | string;
      const url = typeof iu === "string" ? iu : String(iu?.url ?? "");
      if (url) parts.push(await urlToInlinePart(url, "image/png"));
    } else if (c.type === "file") {
      const f = (c.file ?? {}) as Json;
      const data = String(f.file_data ?? f.url ?? "");
      if (data) parts.push(await urlToInlinePart(data, "application/pdf"));
    }
  }
  return parts;
}

// Version "OpenAPI" simplifiée du schéma, utilisée seulement si Gemini refuse
// le JSON Schema complet (parametersJsonSchema).
function simplifySchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(simplifySchema);
  if (!schema || typeof schema !== "object") return schema;
  const out: Json = {};
  for (const [k, v] of Object.entries(schema as Json)) {
    if (k === "additionalProperties" || k === "$schema") continue;
    if (k === "type" && Array.isArray(v)) {
      const types = v.filter((t) => t !== "null");
      out.type = types[0] ?? "string";
      if (v.includes("null")) out.nullable = true;
      continue;
    }
    out[k] = simplifySchema(v);
  }
  return out;
}

async function buildRequest(body: Json, simpleSchemas: boolean): Promise<Json> {
  const messages = (body.messages ?? []) as Json[];
  const systemTexts: string[] = [];
  const contents: Json[] = [];
  const toolNames = new Map<string, string>();

  for (const msg of messages) {
    const role = msg.role;
    if (role === "system" || role === "developer") {
      const parts = await toParts(msg.content);
      for (const p of parts) if (typeof p.text === "string") systemTexts.push(p.text as string);
      continue;
    }
    if (role === "assistant") {
      const parts = await toParts(msg.content);
      for (const tc of (msg.tool_calls ?? []) as Json[]) {
        const fn = (tc.function ?? {}) as Json;
        toolNames.set(String(tc.id), String(fn.name));
        let args: unknown = {};
        try { args = JSON.parse(String(fn.arguments ?? "{}")); } catch { /* ignore */ }
        parts.push({ functionCall: { name: fn.name, args } });
      }
      if (parts.length) contents.push({ role: "model", parts });
      continue;
    }
    if (role === "tool") {
      const name = toolNames.get(String(msg.tool_call_id)) ?? "tool";
      contents.push({
        role: "user",
        parts: [{ functionResponse: { name, response: { content: msg.content } } }],
      });
      continue;
    }
    const parts = await toParts(msg.content);
    if (parts.length) contents.push({ role: "user", parts });
  }

  const req: Json = { contents };
  if (systemTexts.length) req.systemInstruction = { parts: [{ text: systemTexts.join("\n\n") }] };

  const tools = (body.tools ?? []) as Json[];
  if (tools.length) {
    req.tools = [{
      functionDeclarations: tools
        .filter((t) => t.type === "function")
        .map((t) => {
          const fn = t.function as Json;
          const decl: Json = { name: fn.name, description: fn.description ?? "" };
          if (fn.parameters) {
            if (simpleSchemas) decl.parameters = simplifySchema(fn.parameters);
            else decl.parametersJsonSchema = fn.parameters;
          }
          return decl;
        }),
    }];
    const choice = body.tool_choice as Json | string | undefined;
    if (choice && typeof choice === "object") {
      const name = (choice.function as Json | undefined)?.name;
      req.toolConfig = {
        functionCallingConfig: name
          ? { mode: "ANY", allowedFunctionNames: [name] }
          : { mode: "ANY" },
      };
    } else if (choice === "required") {
      req.toolConfig = { functionCallingConfig: { mode: "ANY" } };
    } else if (choice === "none") {
      req.toolConfig = { functionCallingConfig: { mode: "NONE" } };
    }
  }

  const gen: Json = {};
  if (typeof body.temperature === "number") gen.temperature = body.temperature;
  if (typeof body.top_p === "number") gen.topP = body.top_p;
  const maxTokens = body.max_completion_tokens ?? body.max_tokens;
  if (typeof maxTokens === "number") gen.maxOutputTokens = maxTokens;
  const rf = body.response_format as Json | undefined;
  if (rf?.type === "json_object") {
    gen.responseMimeType = "application/json";
  } else if (rf?.type === "json_schema") {
    gen.responseMimeType = "application/json";
    const schema = (rf.json_schema as Json | undefined)?.schema;
    if (schema) {
      if (simpleSchemas) gen.responseSchema = simplifySchema(schema);
      else gen.responseJsonSchema = schema;
    }
  }
  if (Object.keys(gen).length) req.generationConfig = gen;
  return req;
}

function toChatCompletion(data: Json, model: string): Json {
  const cand = ((data.candidates ?? []) as Json[])[0] ?? {};
  const parts = (((cand.content ?? {}) as Json).parts ?? []) as Json[];
  const text = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text as string)
    .join("");
  const toolCalls = parts
    .filter((p) => p.functionCall)
    .map((p, i) => {
      const fc = p.functionCall as Json;
      return {
        id: `call_${i}`,
        type: "function",
        function: { name: fc.name, arguments: JSON.stringify(fc.args ?? {}) },
      };
    });

  const message: Json = { role: "assistant", content: text || (toolCalls.length ? null : "") };
  if (toolCalls.length) message.tool_calls = toolCalls;

  const reason = String(cand.finishReason ?? "STOP");
  const finish_reason = toolCalls.length
    ? "tool_calls"
    : reason === "MAX_TOKENS" ? "length"
    : reason === "SAFETY" || reason === "PROHIBITED_CONTENT" ? "content_filter"
    : "stop";

  const usage = (data.usageMetadata ?? {}) as Json;
  return {
    id: `gemini-${crypto.randomUUID()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, message, finish_reason }],
    usage: {
      prompt_tokens: usage.promptTokenCount ?? 0,
      completion_tokens: usage.candidatesTokenCount ?? 0,
      total_tokens: usage.totalTokenCount ?? 0,
    },
  };
}

async function callGemini(model: string, request: Json, apiKey: string): Promise<Response> {
  return await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(request),
  });
}

/**
 * Remplace `fetch("https://ai.gateway.lovable.dev/v1/chat/completions", init)`.
 * Prend le même `init` (le corps JSON au format chat completions) et renvoie une
 * Response au même format. Les codes 429 (limite) et 402 (quota) sont conservés.
 */
export async function aiFetch(init: RequestInit): Promise<Response> {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return jsonResponse({ error: { message: "GEMINI_API_KEY manquante dans les secrets Supabase" } }, 500);
  }

  let body: Json;
  try {
    body = JSON.parse(String(init.body ?? "{}"));
  } catch {
    return jsonResponse({ error: { message: "Corps de requête IA invalide" } }, 400);
  }

  const model = resolveModel(body.model);
  try {
    let res = await callGemini(model, await buildRequest(body, false), apiKey);

    // Si Gemini refuse le schéma complet, on réessaie avec un schéma simplifié.
    if (res.status === 400) {
      const errText = await res.text();
      if (/schema|parameters|additionalProperties|Unknown name/i.test(errText)) {
        res = await callGemini(model, await buildRequest(body, true), apiKey);
      } else {
        return jsonResponse({ error: { message: errText.slice(0, 2000) } }, 400);
      }
    }

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[ai] Gemini ${res.status}: ${errText.slice(0, 500)}`);
      // 403/429 de quota Gemini -> 429 pour que l'interface affiche "réessaie plus tard".
      const status = res.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(errText) ? 429 : res.status;
      return jsonResponse({ error: { message: errText.slice(0, 2000) } }, status);
    }

    const data = await res.json() as Json;
    return jsonResponse(toChatCompletion(data, model));
  } catch (e) {
    console.error("[ai] erreur :", e);
    return jsonResponse({ error: { message: e instanceof Error ? e.message : String(e) } }, 502);
  }
}
