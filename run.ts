import { readFile, writeFile, mkdir } from "node:fs/promises";
import { validateQuestions, type Question } from "./validate.ts";
import { providersFromEnv, providerReport, type ModelProvider } from "./providers.ts";

interface Result {
  questionId: string;
  /** The question as it was sent to the model. */
  questionText?: string;
  /** Where the question came from. */
  source?: string;
  model: string;
  answer: string | null;
  /** Why the model stopped writing ("stop" = finished normally, "length" = hit the limit). */
  finishReason: string | null;
  /** true if the answer was cut off by the output length limit. */
  truncated: boolean;
  error: string | null;
  latencyMs: number;
}

const DELAY_BETWEEN_QUESTIONS_MS = 15_000;

async function askOne(provider: ModelProvider, q: Question): Promise<Result> {
  const start = Date.now();
  try {
    const a = await provider.ask(q.text);
    return {
      questionId: q.id,
      model: provider.name,
      answer: a.text,
      finishReason: a.finishReason,
      truncated: a.truncated,
      error: null,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      questionId: q.id,
      model: provider.name,
      answer: null,
      finishReason: null,
      truncated: false,
      error: message,
      latencyMs: Date.now() - start,
    };
  }
}

function toMarkdown(questions: Question[], results: Result[]): string {
  const lines: string[] = ["# Model comparison results", ""];

  for (const q of questions) {
    lines.push(`## ${q.id}: ${q.text}`, "", `Source: ${q.source}`, "");
    for (const r of results.filter((x) => x.questionId === q.id)) {
      lines.push(`### ${r.model} (${r.latencyMs} ms)`, "");
      if (r.truncated) {
        lines.push("> **Cut off:** this answer hit the length limit and is incomplete.", "");
      }
      lines.push(r.answer ?? `ERROR: ${r.error}`, "");
    }
  }
  return lines.join("\n");
}

/** Reads results/results.json if it exists and keeps only the answers that worked. */
async function loadSavedAnswers(): Promise<Result[]> {
  try {
    const old = JSON.parse(await readFile("results/results.json", "utf8")) as Result[];
    return old.filter((r) => r.answer !== null && !r.error);
  } catch {
    return [];
  }
}

/** Writes results.json and results.md, with answers in question order. */
async function saveAll(questions: Question[], results: Result[]): Promise<void> {
  const order = new Map(questions.map((q, i) => [q.id, i]));
  const byId = new Map(questions.map((q) => [q.id, q]));
  const sorted = [...results]
    .sort((a, b) => (order.get(a.questionId) ?? 0) - (order.get(b.questionId) ?? 0))
    .map((r) => ({
      ...r,
      questionText: byId.get(r.questionId)?.text ?? r.questionText,
      source: byId.get(r.questionId)?.source ?? r.source,
    }));
  await mkdir("results", { recursive: true });
  await writeFile("results/results.json", JSON.stringify(sorted, null, 2));
  // Same data as a script file, so the web page can load it by double-clicking index.html.
  await writeFile("results/results.js", `window.RESULTS = ${JSON.stringify(sorted, null, 2)};\n`);
  await writeFile("results/results.md", toMarkdown(questions, sorted));
}

async function main() {
  const raw = JSON.parse(await readFile("questions.json", "utf8"));
  const questions = validateQuestions(raw);

  console.log(providerReport(process.env).join("\n"));
  const providers = providersFromEnv();
  if (providers.length === 0) {
    throw new Error("No API keys found. Copy .env.example to .env and add at least one key.");
  }
  console.log(`Running ${questions.length} questions against: ${providers.map((p) => p.name).join(", ")}`);

  // Answers saved by an earlier run are kept. Only missing or failed ones are asked again.
  const results: Result[] = await loadSavedAnswers();
  const saved = results.length;
  if (saved > 0) {
    console.log(`Found ${saved} saved answers in results/results.json. Only missing or failed ones will be asked again.`);
  }

  // One question at a time, all models in parallel, to stay inside free tier rate limits.
  for (const q of questions) {
    const todo = providers.filter((p) => !results.some((r) => r.questionId === q.id && r.model === p.name));
    if (todo.length === 0) {
      console.log(`${q.id} skipped (already saved)`);
      continue;
    }
    const batch = await Promise.all(todo.map((p) => askOne(p, q)));
    results.push(...batch);
    const failed = batch.filter((r) => r.error);
    console.log(`${q.id} done${failed.length ? ` (${failed.length} failed)` : ""}`);
    for (const f of failed) {
      console.log(`  ${f.model}: ${f.error?.replace(/\s+/g, " ").slice(0, 200)}`);
    }
    // Save after every question so nothing is lost if the run stops early.
    await saveAll(questions, results);
    await new Promise((r) => setTimeout(r, DELAY_BETWEEN_QUESTIONS_MS));
  }

  const stillFailed = results.filter((r) => r.error);
  if (stillFailed.length > 0) {
    console.log(`Still failed: ${stillFailed.map((r) => `${r.questionId} ${r.model}`).join(", ")}. Run npm.cmd start again to retry only these.`);
  }

  const cutOff = results.filter((r) => r.truncated);
  if (cutOff.length > 0) {
    console.log(`Cut off (hit the length limit): ${cutOff.map((r) => `${r.questionId} ${r.model}`).join(", ")}`);
  } else {
    console.log("No answers were cut off.");
  }

  await saveAll(questions, results);
  console.log("Saved results/results.json and results/results.md");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});