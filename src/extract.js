import { SCORE_SHEET_TOOL, EXTRACTION_PROMPT } from "./schema.js";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function sourceBlock(buffer, mediaType) {
  const source = { type: "base64", media_type: mediaType, data: toBase64(buffer) };
  if (mediaType === "application/pdf") return { type: "document", source };
  if (IMAGE_TYPES.has(mediaType)) return { type: "image", source };
  throw new Error(`Unsupported file type: ${mediaType}. Upload a JPEG, PNG, WebP or PDF.`);
}

/**
 * Send one score sheet to Claude and return the structured transcription.
 * @returns {{ sheet: object, usage: object, model: string }}
 */
export async function extractScoreSheet(env, buffer, mediaType) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: env.EXTRACTION_MODEL,
      max_tokens: 8000,
      tools: [SCORE_SHEET_TOOL],
      tool_choice: { type: "tool", name: SCORE_SHEET_TOOL.name },
      messages: [
        {
          role: "user",
          content: [sourceBlock(buffer, mediaType), { type: "text", text: EXTRACTION_PROMPT }],
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Anthropic API error ${response.status}: ${detail.slice(0, 500)}`);
  }

  const data = await response.json();
  const toolUse = data.content?.find((block) => block.type === "tool_use");
  if (!toolUse) throw new Error("Model did not return a score sheet record.");

  return { sheet: toolUse.input, usage: data.usage, model: data.model };
}
