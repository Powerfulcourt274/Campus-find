// CampusFind photo recognizer — Supabase Edge Function.
// Deploy as: recognize-item
// Add GEMINI_API_KEY in Supabase Dashboard -> Edge Functions -> Secrets.
// Keep JWT verification enabled for this function.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const categories = [
  "Electronics",
  "Personal Belongings",
  "Academic Items",
  "University Property",
  "Other Items",
];
const maxImageBytes = 5 * 1024 * 1024;
const confidenceThreshold = 0.65;
const cache = new Map<string, { expires: number; result: Record<string, unknown> }>();
const recentRequests = new Map<string, number[]>();

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in before analysing a photo." }, 401);

    // Supabase's gateway verifies the JWT. This extra Auth lookup checks the user's
    // current email confirmation and Gmail address before consuming Gemini quota.
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const supabaseKey = publishableKeys.default || Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!supabaseUrl || !supabaseKey) return json({ error: "Supabase function environment is not configured." }, 500);

    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: authorization },
    });
    if (!userResponse.ok) return json({ error: "Your session could not be verified. Sign in again." }, 401);
    const user = await userResponse.json();
    const email = String(user.email || "").toLowerCase();
    if (!email.endsWith("@gmail.com")) return json({ error: "Use a Gmail account to analyse item photos." }, 403);
    if (!user.email_confirmed_at && !user.confirmed_at) return json({ error: "Verify your Gmail address before using photo recognition." }, 403);

    const { image } = await request.json();
    if (typeof image !== "string") return json({ error: "No photo was received." }, 400);
    const match = image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return json({ error: "Please choose a valid photo. CampusFind prepares photos as JPEG before analysis." }, 400);
    const imageBase64 = match[1];
    const estimatedBytes = Math.floor(imageBase64.length * 3 / 4);
    if (!estimatedBytes || estimatedBytes > maxImageBytes) return json({ error: "Please choose a photo smaller than 5 MB." }, 413);

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) return json({ error: "Gemini is not configured. Add GEMINI_API_KEY in Supabase Edge Function Secrets." }, 503);

    const imageBytes = Uint8Array.from(atob(imageBase64), (character) => character.charCodeAt(0));
    const digest = await sha256(imageBytes);
    const cached = cache.get(digest);
    if (cached && cached.expires > Date.now()) return json({ ...cached.result, cached: true });

    // Best-effort per-user pacing for each warm Edge Function instance.
    const now = Date.now();
    const recent = (recentRequests.get(user.id) || []).filter((time) => now - time < 60_000);
    if (recent.length >= 6) return json({ error: "Photo recognition is being used too quickly. Wait a minute and try again." }, 429);
    recent.push(now);
    recentRequests.set(user.id, recent);

    const model = Deno.env.get("GEMINI_VISION_MODEL") || "gemini-3.5-flash-lite";
    const systemPrompt = `You are CampusFind's careful lost-and-found photo assistant. Identify the main personal belonging visible in the photo using only visual evidence. Do not infer the owner's identity, brand, model, serial number, contents, or hidden details. Never guess based only on colour. Choose exactly one category from this list: ${categories.join(", ")}. Electronics includes phones, laptops, chargers, earbuds and similar devices. Personal Belongings includes wallets, keys, watches, glasses, bags and everyday personal items. Academic Items includes books, notebooks, stationery and calculators. University Property includes campus ID/access cards and identifiable university-owned equipment. Other Items is for everything else. If the image is blurry, dark, distant, ambiguous, contains multiple equally prominent objects, or is not clearly a belonging, use Other Items and set needs_confirmation=true. Be conservative. Confidence is an evidence score, not a calibrated probability.`;
    const userPrompt = "Inspect this item photo for a campus lost-and-found report. Return only JSON matching the schema. Provide a short generic item name without inventing a brand or model. Give one concise description sentence based only on visible features. If there is not enough visual evidence, use 'Unclear item', an empty description, Other Items and needs_confirmation=true. The user will review every suggestion before applying it.";
    const schema = {
      type: "OBJECT",
      properties: {
        category: { type: "STRING", enum: categories },
        item_name: { type: "STRING" },
        description: { type: "STRING" },
        confidence: { type: "NUMBER" },
        reasoning: { type: "STRING" },
        needs_confirmation: { type: "BOOLEAN" },
      },
      required: ["category", "item_name", "description", "confidence", "reasoning", "needs_confirmation"],
      propertyOrdering: ["category", "item_name", "description", "confidence", "reasoning", "needs_confirmation"],
    };

    const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }, { inline_data: { mime_type: "image/jpeg", data: imageBase64 } }] }],
        generationConfig: { maxOutputTokens: 256, responseMimeType: "application/json", responseSchema: schema },
      }),
    });

    if (!geminiResponse.ok) {
      const detail = await geminiResponse.json().catch(() => ({}));
      const message = detail?.error?.message || "Gemini could not analyse this image.";
      const status = geminiResponse.status === 429 ? 429 : geminiResponse.status >= 500 ? 502 : 400;
      return json({ error: message }, status);
    }

    const body = await geminiResponse.json();
    const text = (body?.candidates?.[0]?.content?.parts || []).map((part: { text?: string }) => part.text || "").join("");
    const raw = JSON.parse(text);
    const category = categories.includes(raw.category) ? raw.category : "Other Items";
    const confidenceNumber = Number(raw.confidence);
    const confidence = Number.isFinite(confidenceNumber) ? Math.max(0, Math.min(1, confidenceNumber)) : 0;
    const needsConfirmation = raw.needs_confirmation !== false;
    const suggestedCategory = confidence >= confidenceThreshold && !needsConfirmation && category !== "Other Items" ? category : null;
    const itemName = cleanText(raw.item_name, 70);
    const safeItemName = ["unclear item", "unknown", "other", "unable to identify", "n/a", "none"].includes(itemName.toLowerCase()) ? "" : itemName;
    const result = {
      item_name: safeItemName,
      suggested_category: suggestedCategory,
      suggested_description: cleanText(raw.description, 450),
      category_label: suggestedCategory || "Manual category selection",
      confidence: Math.round(confidence * 100) / 100,
      reasoning: cleanText(raw.reasoning, 240) || "Please review the photo and choose the details manually.",
      needs_confirmation: needsConfirmation || suggestedCategory === null,
      manual_review: true,
      engine: `Google Gemini / ${model}`,
      cached: false,
    };
    cache.set(digest, { expires: now + 15 * 60_000, result });
    return json(result);
  } catch (error) {
    console.error("CampusFind image recognition error:", error);
    return json({ error: error instanceof Error ? error.message : "Photo analysis failed. Please try again." }, 500);
  }
});
