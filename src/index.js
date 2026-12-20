import { extractScoreSheet } from "./extract.js";
import { validateSheet } from "./validate.js";
import { confirmSheet } from "./confirm.js";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function authorised(request, env) {
  return env.PILOT_KEY && request.headers.get("x-pilot-key") === env.PILOT_KEY;
}

async function uploadSheet(request, env) {
  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") return json({ error: "Attach a file in the 'file' field." }, 400);
  if (!EXTENSIONS[file.type]) return json({ error: `Unsupported type ${file.type}. Use JPEG, PNG, WebP or PDF.` }, 415);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: "File is over 10 MB." }, 413);

  const id = crypto.randomUUID();
  const r2Key = `sheets/${id}.${EXTENSIONS[file.type]}`;
  const buffer = await file.arrayBuffer();

  await env.SHEETS.put(r2Key, buffer, { httpMetadata: { contentType: file.type } });
  await env.DB.prepare(
    "INSERT INTO sheet_uploads (id, r2_key, media_type, original_name, status) VALUES (?, ?, ?, ?, 'processing')"
  ).bind(id, r2Key, file.type, file.name ?? null).run();

  const started = Date.now();
  try {
    const { sheet, usage, model } = await extractScoreSheet(env, buffer, file.type);
    const validation = validateSheet(sheet);
    await env.DB.prepare(
      `UPDATE sheet_uploads SET status = ?, model = ?, raw_json = ?, validation_json = ?,
         input_tokens = ?, output_tokens = ?, duration_ms = ? WHERE id = ?`
    ).bind(
      validation.status, model, JSON.stringify(sheet), JSON.stringify(validation),
      usage?.input_tokens ?? null, usage?.output_tokens ?? null, Date.now() - started, id
    ).run();
    return json({ id, status: validation.status, sheet, validation, duration_ms: Date.now() - started });
  } catch (err) {
    await env.DB.prepare("UPDATE sheet_uploads SET status = 'failed', error = ?, duration_ms = ? WHERE id = ?")
      .bind(String(err.message ?? err), Date.now() - started, id).run();
    return json({ id, status: "failed", error: String(err.message ?? err) }, 502);
  }
}

async function getSheet(env, id) {
  const row = await env.DB.prepare("SELECT * FROM sheet_uploads WHERE id = ?").bind(id).first();
  if (!row) return json({ error: "Not found" }, 404);
  const sheet = JSON.parse(row.corrected_json ?? row.raw_json ?? "null");
  return json({
    id: row.id,
    status: row.status,
    original_name: row.original_name,
    sheet,
    validation: JSON.parse(row.validation_json ?? "null"),
    created_at: row.created_at,
    error: row.error,
  });
}

async function updateSheet(request, env, id, confirm) {
  const row = await env.DB.prepare("SELECT id, status FROM sheet_uploads WHERE id = ?").bind(id).first();
  if (!row) return json({ error: "Not found" }, 404);
  if (row.status === "confirmed") return json({ error: "Sheet already confirmed." }, 409);

  const { sheet } = await request.json();
  const validation = validateSheet(sheet);
  await env.DB.prepare("UPDATE sheet_uploads SET corrected_json = ?, validation_json = ?, status = ? WHERE id = ?")
    .bind(JSON.stringify(sheet), JSON.stringify(validation), validation.status, id).run();

  if (!confirm) return json({ id, status: validation.status, validation });
  const resultId = await confirmSheet(env, id, sheet, validation);
  return json({ id, status: "confirmed", result_id: resultId, validation });
}

async function pilotStats(env) {
  const { results } = await env.DB.prepare(
    `SELECT status, COUNT(*) AS n, AVG(duration_ms) AS avg_ms,
            SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens
       FROM sheet_uploads GROUP BY status`
  ).all();
  return json({ by_status: results });
}

async function listSheets(env) {
  const { results } = await env.DB.prepare(
    "SELECT id, original_name, status, created_at FROM sheet_uploads ORDER BY created_at DESC LIMIT 200"
  ).all();
  return json({ sheets: results });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (!authorised(request, env)) return json({ error: "Missing or wrong pilot key." }, 401);

    const parts = url.pathname.split("/").filter(Boolean); // ["api", "sheets", id?, action?]
    const [, resource, id, action] = parts;
    const method = request.method;

    try {
      if (resource === "stats" && method === "GET") return pilotStats(env);
      if (resource !== "sheets") return json({ error: "Not found" }, 404);

      if (!id && method === "POST") return uploadSheet(request, env);
      if (!id && method === "GET") return listSheets(env);
      if (id && !action && method === "GET") return getSheet(env, id);
      if (id && !action && method === "PUT") return updateSheet(request, env, id, false);
      if (id && action === "confirm" && method === "POST") return updateSheet(request, env, id, true);
      if (id && action === "image" && method === "GET") {
        const row = await env.DB.prepare("SELECT r2_key FROM sheet_uploads WHERE id = ?").bind(id).first();
        const object = row && (await env.SHEETS.get(row.r2_key));
        if (!object) return json({ error: "Not found" }, 404);
        return new Response(object.body, {
          headers: { "content-type": object.httpMetadata?.contentType ?? "application/octet-stream" },
        });
      }
      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: String(err.message ?? err) }, 500);
    }
  },
};
