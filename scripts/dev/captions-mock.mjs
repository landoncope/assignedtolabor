// A stand-in for ElevenLabs Scribe and the Claude Messages API, for testing the caption
// sweep without spending anything (scripts/dev/captions-check.mjs drives it).
//   node scripts/dev/captions-mock.mjs [port]      (default 3997, on 127.0.0.1 only)
// Point the app at it with ELEVENLABS_BASE and ANTHROPIC_BASE = http://127.0.0.1:3997
// (and any ELEVENLABS_API_KEY / ANTHROPIC_API_KEY). The transcription HEADs the
// source_url it is given, like the real service fetching the file. Switches, one-shot
// unless noted: /__config?stt=quota|fail|empty  /__config?claude=garbage|overloaded|oneline|oldshape
// (oneline: a headline that did not split, so only headline_main; oldshape: the single "headline" key of before 2026-12-18)
// A transcription mode given with &keep=1 stays until /__reset: /__config?stt=empty&keep=1 makes every
// file silent, which is what the real service says of the Instagram flow check's test tone.
// The AI lead's request (it carries output_config.format) is answered with a canned
// recommendation: "post" unless /__config?review=person|no|garbage|refusal|overloaded.
// GET /__state shows what happened; POST /__reset clears it.
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 3997);
const TRANSCRIPT = "Kumusta po. Gusto ko lang ibahagi na ang panalangin ang nagbigay sa akin ng kapayapaan nang mawalan ako ng trabaho. Hindi ako nag-iisa. Subukan ninyo ring manalangin ngayong gabi.";
// Scribe's words with times (2026-11-01): one every 0.3 s, with a spacing entry between, like the real answer.
const WORDS = TRANSCRIPT.split(" ").flatMap((text, i) => [{ text, start: 0.5 + i * 0.3, end: 0.5 + i * 0.3 + 0.25, type: "word" }, { text: " ", start: 0.75 + i * 0.3, end: 0.8 + i * 0.3, type: "spacing" }]);
// The headline in its two parts (2026-12-18): a small top line and the large title under it.
const HEADLINE_TOP = "Nang mawalan ako ng trabaho";
const HEADLINE = "Hindi ako nag-iisa";
const state = { stt: [], claude: [], reviews: [], fetched: [], next: { stt: null, claude: null, review: null }, keep: { stt: null } };
const REVIEW_KEYS = ["message", "teachings", "respect", "privacy", "promotion", "speaker", "language", "picture", "recording"];
const REVIEWS = {
  post: { verdict: "post", reason: "She says prayer gave her peace after losing her job and invites viewers to pray tonight.", concerns: [], checks: {} },
  person: { verdict: "person", reason: "Sincere, but she names a neighbour together with his illness.", concerns: ["Names a third person with a health detail: \u201cmy neighbour Jun, who has cancer\u201d."], checks: { privacy: "concern" } },
  no: { verdict: "no", reason: "This is an advertisement, not a testimony.", concerns: ["Sells a product and gives a link."], checks: { message: "concern", promotion: "concern" } },
};
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve) => { const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8"))); });
const field = (body, name) => { const m = body.match(new RegExp(`name="${name}"\\r?\\n\\r?\\n([\\s\\S]*?)\\r?\\n--`)); return m ? m[1] : null; };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const p = url.pathname;
  log(req.method, p);
  if (p === "/__state") return json(res, 200, state);
  if (p === "/__reset") { state.stt = []; state.claude = []; state.reviews = []; state.fetched = []; state.next = { stt: null, claude: null, review: null }; state.keep = { stt: null }; return json(res, 200, { ok: true }); }
  if (p === "/__config") {
    if (url.searchParams.has("stt") && url.searchParams.get("keep") === "1") state.keep.stt = url.searchParams.get("stt") || null;
    else if (url.searchParams.has("stt")) state.next.stt = url.searchParams.get("stt") || null;
    if (url.searchParams.has("claude")) state.next.claude = url.searchParams.get("claude") || null;
    if (url.searchParams.has("review")) state.next.review = url.searchParams.get("review") || null;
    return json(res, 200, state.next);
  }

  if (p === "/v1/speech-to-text" && req.method === "POST") {
    if (!req.headers["xi-api-key"]) return json(res, 401, { detail: { status: "missing_api_key", message: "No API key" } });
    const body = await readBody(req);
    const call = { model_id: field(body, "model_id"), source_url: field(body, "source_url"), diarize: field(body, "diarize"), tag_audio_events: field(body, "tag_audio_events"), timestamps_granularity: field(body, "timestamps_granularity") };
    state.stt.push(call);
    const mode = state.next.stt ?? state.keep.stt; state.next.stt = null;
    if (mode === "quota") return json(res, 402, { detail: { status: "quota_exceeded", message: "You have exceeded your transcription quota for this period." } });
    if (mode === "fail") return json(res, 422, { detail: [{ loc: ["body", "source_url"], msg: "Could not download the file", type: "value_error" }] });
    if (!call.source_url) return json(res, 422, { detail: [{ loc: ["body"], msg: "Either file or source_url is required", type: "value_error" }] });
    try {
      const r = await fetch(call.source_url); const buf = r.ok ? await r.arrayBuffer() : new ArrayBuffer(0);
      state.fetched.push({ url: call.source_url.split("?")[0], status: r.status, bytes: buf.byteLength });
      if (!r.ok) return json(res, 422, { detail: [{ loc: ["body", "source_url"], msg: `Could not download the file (HTTP ${r.status})`, type: "value_error" }] });
    } catch (e) {
      return json(res, 422, { detail: [{ loc: ["body", "source_url"], msg: `Could not download the file (${e.message})`, type: "value_error" }] });
    }
    if (mode === "empty") return json(res, 200, { language_code: "eng", language_probability: 0.2, text: "", words: [], audio_duration_secs: 2 });
    return json(res, 200, { language_code: "tgl", language_probability: 0.98, text: TRANSCRIPT, words: WORDS, audio_duration_secs: 8, transcription_id: `mock-${state.stt.length}` });
  }

  if (p === "/v1/messages" && req.method === "POST") {
    // The SDK sends a key that does not look like a real one ("mock-anthropic") as a bearer token.
    if (!req.headers["x-api-key"] && !req.headers.authorization) return json(res, 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    const b = JSON.parse(await readBody(req) || "{}");
    // The AI lead's recommendation: a request with a JSON schema for its answer.
    if (b.output_config?.format) {
      const blocks = (b.messages ?? []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const text = blocks.filter((c) => c.type === "text").map((c) => c.text).join("\n");
      state.reviews.push({ model: b.model, beta: req.headers["anthropic-beta"] ?? null, fallbacks: b.fallbacks ?? null, effort: b.output_config.effort ?? null, images: blocks.filter((c) => c.type === "image").length, systemChars: (b.system ?? "").length, schemaKeys: Object.keys(b.output_config.format.schema?.properties ?? {}), text });
      const mode = state.next.review; state.next.review = null;
      if (mode === "overloaded") return json(res, 529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } });
      const base = { id: `msg_mock_review_${state.reviews.length}`, type: "message", role: "assistant", model: b.model, usage: { input_tokens: 2400, output_tokens: 160 } };
      if (mode === "refusal") return json(res, 200, { ...base, content: [], stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: "mock" } });
      const r = REVIEWS[mode] ?? REVIEWS.post;
      const answer = mode === "garbage" ? "I would rather not say." : JSON.stringify({ ...r, checks: Object.fromEntries(REVIEW_KEYS.map((k) => [k, r.checks[k] ?? "ok"])) });
      return json(res, 200, { ...base, content: [{ type: "thinking", thinking: "", signature: "mock" }, { type: "text", text: answer }], stop_reason: "end_turn" });
    }
    const user = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
    state.claude.push({ model: b.model, systemChars: (b.system ?? "").length, user });
    const mode = state.next.claude; state.next.claude = null;
    if (mode === "overloaded") return json(res, 529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } });
    const text = mode === "garbage"
      ? "I'm sorry, I can't help with that."
      : JSON.stringify({ caption: "“Hindi ako nag-iisa.” Ibinahagi ni Maria kung paano siya binigyan ng kapayapaan ng panalangin nang mawalan siya ng trabaho. Subukan ninyo ring manalangin ngayong gabi.\n\n#panalangin #pananampalataya #LiwanagNiKristo #Pilipinas", summary: "Maria says prayer gave her peace after losing her job and invites viewers to pray tonight.", ...(mode === "oldshape" ? { headline: HEADLINE } : { headline_top: mode === "oneline" ? "" : HEADLINE_TOP, headline_main: HEADLINE }) });
    return json(res, 200, { id: `msg_mock_${state.claude.length}`, type: "message", role: "assistant", model: b.model, content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 900, output_tokens: 120 } });
  }

  json(res, 404, { error: `mock: no route for ${req.method} ${p}` });
}).listen(port, "127.0.0.1", () => log(`captions mock on http://127.0.0.1:${port}`));
