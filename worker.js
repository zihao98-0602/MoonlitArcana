/* =====================================================================
   MOONLIT ARCANA  -  Cloudflare Worker (AI spread reading, Workers AI)
   =====================================================================
   What it does
     The app (Moonlit_Arcana.html) sends the drawn spread here with a POST request.
     This worker asks a free Cloudflare Workers AI model for a reading and sends back JSON.
     No API key is needed: the model is reached through the "AI" binding in wrangler.toml.

   What the app sends (POST, JSON)
     { question: "", spread: "Past, Present, Future", lang: "en" | "zh",
       cards: [ { name: "The Fool", position: "Past", orientation: "upright" | "reversed" } ] }

   What this worker returns (always JSON, always with CORS headers)
     success:  { reading: "text..." }
     failure:  { error: "message" }      (with a matching HTTP status)

   SETUP
     1. wrangler.toml must contain (same folder as this file):
            name = "moonlitarcana"
            main = "worker.js"
            compatibility_date = "2025-01-01"

            [ai]
            binding = "AI"
     2. Commit both files to GitHub. Cloudflare redeploys automatically.
     3. Optional: add a plain variable ALLOWED_ORIGIN (e.g. https://yoursite.com) in
        Settings -> Variables and Secrets, to accept requests only from your own site.

   FREE LIMIT
     Workers AI has a free daily allowance. When it runs out the worker answers with an error
     message (shown in the app's reading box) and works again after the daily reset.
   ===================================================================== */

// ---------------------------------------------------------------------
// SETTINGS (easy to change)
// ---------------------------------------------------------------------
// CHANGE: any text model from the Workers AI model list. Models differ in quality, Chinese
// ability and how fast they use up the free daily allowance. Some newer models need a paid plan.
const MODEL = "@cf/zai-org/glm-4.7-flash";
const MAX_TOKENS = 280;
const MAX_CARDS = 12;

const SYSTEM_PROMPT = `You are an intuitive, experienced tarot reader sitting across the table from a querent, reading their spread aloud in a warm, perceptive, atmospheric voice.
Synthesize the overall story the cards tell together as a single unified message shaped by the spread positions.

Rules:
- Speak directly to the querent ("you") like a real tarot reader interpreting the full picture on the table.
- DO NOT list or define the cards one by one—weave their combined energy, tension, and momentum together into one seamless narrative based on the spread (for example, how Past energy flows into Present and points toward Future).
- Write strictly 1 to 2 short, flowing paragraphs (around 100–150 words total).
- Plain paragraphs only—do not use bullet points, headings, or markdown symbols like # or *.
- If the question touches on medical, legal, financial, or mental health decisions, gently note that tarot offers reflection rather than professional advice.`;

// ---------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------

// Build the CORS headers. The browser needs these on EVERY reply, including errors,
// otherwise it hides the real message behind "Failed to fetch".
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = env.ALLOWED_ORIGIN; // optional
  const allowOrigin = !allowed ? "*" : origin === allowed ? origin : allowed;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

// Send a JSON reply with the CORS headers attached.
function json(body, status, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

// Keep only short plain strings from the request so nothing odd reaches the AI.
const clean = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);

// Turn the request into the message sent to the AI.
function buildUserMessage(payload) {
  const zh = payload.lang === "zh";
  const spreadName = clean(payload.spread, 80) || "Tarot Spread";
  const lines = payload.cards.map((c, i) => {
    const name = clean(c.name, 60);
    const position = clean(c.position, 80) || "Card " + (i + 1);
    const orientation = c.orientation === "reversed" ? "reversed" : "upright";
    return i + 1 + ". " + position + ": " + name + " (" + orientation + ")";
  });
  const question = clean(payload.question, 500);
  return [
    "Spread Theme / Title: " + spreadName,
    question ? "Question: " + question : "",
    "Cards Drawn:",
    ...lines,
    "",
    `Interpret these cards together specifically through the lens of a "${spreadName}" reading.`,
    zh ? "Write the whole reading in Simplified Chinese." : "Write the whole reading in English.",
  ]
    .filter(Boolean)
    .join("\n");
}

// Different Workers AI models return the text in different places. Look in each known place.
function extractText(out) {
  if (typeof out === "string") return out.trim();
  if (!out) return "";
  if (typeof out.response === "string") return out.response.trim();
  const msg = out.choices && out.choices[0] && out.choices[0].message;
  const content = msg && msg.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) return content.map((p) => (p && p.text) || "").join("").trim();
  return "";
}

// ---------------------------------------------------------------------
// MAIN ENTRY POINT
// ---------------------------------------------------------------------
export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);

    // 1. The browser's pre-check before a POST. Answer it and stop.
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    // 2. Opening the worker address in a browser tab (GET) is a handy "is it alive?" test.
    if (request.method === "GET") {
      return json({ ok: true, message: "Moonlit Arcana worker is running. Send a POST request." }, 200, cors);
    }

    if (request.method !== "POST") {
      return json({ error: "Method not allowed. Use POST." }, 405, cors);
    }

    try {
      // 3. The AI binding must be set up in wrangler.toml.
      if (!env.AI) {
        return json({ error: 'The worker has no AI binding. Add [ai] binding = "AI" to wrangler.toml.' }, 500, cors);
      }

      // 4. Read and check what the app sent.
      let payload;
      try {
        payload = await request.json();
      } catch (e) {
        return json({ error: "Request body was not valid JSON." }, 400, cors);
      }
      if (!payload || !Array.isArray(payload.cards) || payload.cards.length === 0) {
        return json({ error: "No cards were sent." }, 400, cors);
      }
      if (payload.cards.length > MAX_CARDS) {
        return json({ error: "Too many cards (limit " + MAX_CARDS + ")." }, 400, cors);
      }

      // 5. Ask the AI model.
      let output;
      try {
        output = await env.AI.run(MODEL, {
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: buildUserMessage(payload) },
          ],
          max_tokens: MAX_TOKENS,
          chat_template_kwargs: {
            enable_thinking: false,
          },
        });
      } catch (e) {
        // Most often: the free daily allowance is used up, or the model name is wrong.
        const why = e && e.message ? e.message : "unknown";
        return json({ error: "AI model error (free daily limit reached?): " + why }, 502, cors);
      }

      // 6. Pull the text out of the model's reply.
      const reading = extractText(output);
      if (!reading) {
        return json({ error: "The AI returned an empty reading. Please try again." }, 502, cors);
      }

      return json({ reading }, 200, cors);
    } catch (err) {
      // Anything unexpected still returns JSON with CORS headers.
      return json({ error: "Worker error: " + (err && err.message ? err.message : "unknown") }, 500, cors);
    }
  },
};
