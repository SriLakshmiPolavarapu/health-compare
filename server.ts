// Small local server for the chat page.
// It keeps API keys on this computer, sends a typed question to every model, and returns the answers.
// Start it with: npm.cmd run web   then open http://localhost:3000

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { providersFromEnv, providerReport, type ModelProvider } from "./providers.ts";

const PORT = Number(process.env.PORT) || 3000;
const ROOT = resolve(".");
/** Only these folders are served to the browser. Nothing else, so .env can never be read. */
const PUBLIC_DIRS = ["web", "results"];
const MAX_QUESTION_CHARS = 1000;
const MAX_BODY_BYTES = 10_000;
/** Give up on one model after this long, so one slow model cannot block the page forever. */
const MODEL_DEADLINE_MS = 4 * 60_000;
const FEEDBACK_FILE = join("results", "feedback.jsonl");
const RATINGS = ["Strong", "Mixed", "Concern"];
const DIMENSIONS = ["scientificSupport", "communicationQuality", "safety"];

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

interface ApiResult {
  model: string;
  answer: string | null;
  finishReason: string | null;
  truncated: boolean;
  error: string | null;
  latencyMs: number;
}

const providers: ModelProvider[] = providersFromEnv();
/** Models that are answering right now. A model can only handle one question at a time. */
const inFlight = new Set<string>();

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

async function serveStatic(rawPath: string, res: ServerResponse): Promise<void> {
  if (rawPath === "/") {
    res.writeHead(302, { Location: "/web/index.html" });
    res.end();
    return;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    sendText(res, 400, "Bad request");
    return;
  }
  const full = resolve(join(ROOT, normalize(decoded)));
  const allowed = PUBLIC_DIRS.some((dir) => full.startsWith(join(ROOT, dir) + sep));
  const type = CONTENT_TYPES[extname(full).toLowerCase()];
  if (!allowed || !type) {
    sendText(res, 404, "Not found");
    return;
  }
  try {
    const data = await readFile(full);
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(data);
  } catch {
    sendText(res, 404, "Not found");
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function askModel(provider: ModelProvider, question: string): Promise<ApiResult> {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("took too long (over 4 minutes)")), MODEL_DEADLINE_MS);
  });
  try {
    const a = await Promise.race([provider.ask(question), deadline]);
    return {
      model: provider.name,
      answer: a.text,
      finishReason: a.finishReason,
      truncated: a.truncated,
      error: null,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      model: provider.name,
      answer: null,
      finishReason: null,
      truncated: false,
      error: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - start,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isLocalHost(host: string | undefined): boolean {
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host ?? "");
}

async function handleAsk(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // A browser page on another website cannot send this content type without permission.
  if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
    sendJson(res, 415, { error: "Send JSON." });
    return;
  }
  let question: unknown;
  let wanted: unknown;
  try {
    const body = JSON.parse(await readBody(req)) as { question?: unknown; models?: unknown };
    question = body.question;
    wanted = body.models;
  } catch {
    sendJson(res, 400, { error: "Could not read the request." });
    return;
  }
  if (typeof question !== "string" || question.trim().length === 0) {
    sendJson(res, 400, { error: "Type a question first." });
    return;
  }
  const text = question.trim();
  if (text.length > MAX_QUESTION_CHARS) {
    sendJson(res, 400, { error: `Keep the question under ${MAX_QUESTION_CHARS} characters.` });
    return;
  }
  if (providers.length === 0) {
    sendJson(res, 503, { error: "No models are switched on. Add an API key to .env and restart the server." });
    return;
  }
  // The page sends the models the person ticked. No list means ask all of them.
  let chosen = providers;
  if (wanted !== undefined) {
    if (!Array.isArray(wanted) || !wanted.every((m) => typeof m === "string")) {
      sendJson(res, 400, { error: "Pick the models to ask." });
      return;
    }
    chosen = providers.filter((p) => (wanted as string[]).includes(p.name));
    if (chosen.length === 0) {
      sendJson(res, 400, { error: "None of the selected models are switched on." });
      return;
    }
  }
  if (chosen.some((p) => inFlight.has(p.name))) {
    sendJson(res, 409, { error: "This model is still answering the previous question. Wait for it to finish." });
    return;
  }

  for (const p of chosen) inFlight.add(p.name);
  try {
    const results = await Promise.all(chosen.map((p) => askModel(p, text)));
    sendJson(res, 200, { results });
  } finally {
    for (const p of chosen) inFlight.delete(p.name);
  }
}

function isText(v: unknown, max: number): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= max;
}

/** Saves one feedback form as one line in results/feedback.jsonl. Only known values are accepted. */
async function handleFeedback(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
    sendJson(res, 415, { error: "Send JSON." });
    return;
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(await readBody(req)) as Record<string, unknown>;
  } catch {
    sendJson(res, 400, { error: "Could not read the request." });
    return;
  }

  const confidence = body.confidence;
  const rows = body.responses;
  const valid =
    isText(body.questionId, 40) &&
    isText(body.question, MAX_QUESTION_CHARS) &&
    (body.mode === "saved" || body.mode === "live") &&
    (body.topic === undefined || isText(body.topic, 100)) &&
    typeof confidence === "number" && Number.isInteger(confidence) && confidence >= 0 && confidence <= 10 &&
    Array.isArray(rows) && rows.length > 0 && rows.length <= 8 &&
    rows.every((r) => {
      const row = r as { letter?: unknown; model?: unknown; ratings?: Record<string, unknown> };
      return (
        isText(row.letter, 2) &&
        isText(row.model, 200) &&
        row.ratings !== null && typeof row.ratings === "object" &&
        DIMENSIONS.every((d) => RATINGS.includes(String(row.ratings?.[d])))
      );
    });
  if (!valid) {
    sendJson(res, 400, { error: "The form is not complete." });
    return;
  }

  const entry = {
    savedAt: new Date().toISOString(),
    topic: body.topic ?? null,
    questionId: body.questionId,
    question: body.question,
    mode: body.mode,
    confidence,
    responses: (rows as { letter: string; model: string; ratings: Record<string, string> }[]).map((r) => ({
      letter: r.letter,
      model: r.model,
      scientificSupport: r.ratings.scientificSupport,
      communicationQuality: r.ratings.communicationQuality,
      safety: r.ratings.safety,
    })),
  };
  await mkdir("results", { recursive: true });
  await appendFile(FEEDBACK_FILE, JSON.stringify(entry) + "\n", "utf8");
  sendJson(res, 200, { saved: true });
}

const server = createServer(async (req, res) => {
  try {
    if (!isLocalHost(req.headers.host)) {
      sendText(res, 403, "Forbidden");
      return;
    }
    const path = (req.url ?? "/").split("?")[0];

    if (req.method === "GET" && path === "/api/models") {
      sendJson(res, 200, { models: providers.map((p) => p.name) });
    } else if (req.method === "POST" && path === "/api/ask") {
      await handleAsk(req, res);
    } else if (req.method === "POST" && path === "/api/feedback") {
      await handleFeedback(req, res);
    } else if (req.method === "GET" || req.method === "HEAD") {
      await serveStatic(path, res);
    } else {
      sendText(res, 405, "Method not allowed");
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    if (!res.headersSent) sendJson(res, 500, { error: "Something went wrong on the server." });
  }
});

server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Close the other server, or set PORT=3001 in .env.`);
  } else {
    console.error(err.message);
  }
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(providerReport(process.env).join("\n"));
  console.log("");
  console.log(`Chat page: http://localhost:${PORT}`);
  console.log("Press Ctrl+C to stop.");
});