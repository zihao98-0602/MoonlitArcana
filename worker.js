/* =====================================================================
   MOONLIT ARCANA  -  Cloudflare Worker (AI spread reading)
   =====================================================================
   What it does
     The app (Moonlit_Arcana.html) sends the drawn spread here with a POST request.
     This worker asks the Claude API for a reading and sends back JSON.

   What the app sends (POST, JSON)
     { question: "", spread: "Past, Present, Future", lang: "en" | "zh",
       cards: [ { name: "The Fool", position: "Past", orientation: "upright" | "reversed" } ] }

   What this worker returns (always JSON, always with CORS headers)
     success:  { reading: "text..." }
     failure:  { error: "message" }      (with a matching HTTP status)

   SETUP (Cloudflare dashboard -> your worker -> Settings -> Variables and Secrets)
     1. Add a SECRET named ANTHROPIC_API_KEY  (your key from console.anthropic.com).
        Never put the key in this file or on GitHub.
     2. Optional: add a plain variable ALLOWED_ORIGIN (e.g. https://yoursite.com) to
        accept requests only from your own site. If it is missing, any site may call it.

   FILE NAME
     Save this as worker.js in your GitHub repo and make wrangler.toml point at it:
         name = "moonlitarcana"
         main = "worker.js"
         compatibility_date = "2025-01-01"
   ===================================================================== */

// ---------------------------------------------------------------------
// SETTINGS (easy to change)
// ---------------------------------------------------------------------
const MODEL = "claude-sonnet-5-5"; // CHANGE: "claude-haiku-5-5" is cheaper and faster
const MAX_TOKENS = 1000; // CHANGE: longer readings need a bigger number
const MAX_CARDS = 15; // refuse absurdly large requests
const API_URL = "https://api.anthropic.com/v1/messages";

// The instructions the AI follows. CHANGE the wording to change the style of the readings.
const SYSTEM_PROMPT = `You are a thoughtful tarot reader writing for a tarot study and reflection app.
Write a reading for the spread the user drew.
Rules:
- Treat tarot as a tool for self-reflection, not fortune-telling. Never predict death, illness, pregnancy, lawsuits or exact events.
- Go through the cards in order. For each one, name the card, its position and whether it is upright or reversed, then explain what it suggests in that position.
- After the cards, add a short section that shows how the cards connect, and end with one gentle reflection question for the person.
- If the person gave a question, answer in relation to it. If not, give a general reading.
- Keep a warm, calm, grounded tone. Do not use headings with # symbols or markdown tables. Plain paragraphs only.
- Keep it under about 350 words.
- If the question is about medical, legal, financial or mental health decisions, remind the person that tarot is not a substitute for a professional.`;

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
  const lines = payload.cards.map((c, i) => {
    const name = clean(c.name, 60);
    const position = clean(c.position, 80) || "Card " + (i + 1);
    const orientation = c.orientation === "reversed" ? "reversed" : "upright";
    return i + 1 + ". " + position + ": " + name + " (" + orientation + ")";
  });
  const question = clean(payload.question, 500);
  return [
    "Spread: " + clean(payload.spread, 80),
    question ? "Question: " + question : "Question: (none given, a general reading)",
    "Cards:",
    ...lines,
    "",
    zh ? "Write the whole reading in Simplified Chinese." : "Write the whole reading in English.",
  ].join("\n");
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
      // 3. The key must be saved as a secret in the dashboard.
      if (!env.ANTHROPIC_API_KEY) {
        return json({ error: "The worker has no ANTHROPIC_API_KEY secret yet." }, 500, cors);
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

      // 5. Ask the AI.
      const aiResponse = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: buildUserMessage(payload) }],
        }),
      });

      const data = await aiResponse.json().catch(() => ({}));

      if (!aiResponse.ok) {
        // Pass a short, useful message back to the app instead of failing silently.
        const detail = (data && data.error && data.error.message) || "status " + aiResponse.status;
        return json({ error: "AI service error: " + detail }, 502, cors);
      }

      // 6. The reply is a list of content blocks. Join all the text blocks.
      const reading = (data.content || [])
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();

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
