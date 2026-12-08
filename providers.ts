/** What a model sends back, plus why it stopped writing. */
export interface Answer {
  text: string;
  /** The model's own reason for stopping, e.g. "stop", "length", "MAX_TOKENS". null if it did not say. */
  finishReason: string | null;
  /** true if the answer was cut off because it hit the output length limit. */
  truncated: boolean;
}

export interface ModelProvider {
  /** Label shown in the results, e.g. "groq:openai/gpt-oss-20b" */
  name: string;
  ask(question: string): Promise<Answer>;
}

/** Longest answer we allow, in tokens (roughly 3000 words). Raise this if answers still get cut off. */
const MAX_OUTPUT_TOKENS = 4096;

/** How long to wait for one reply. Slow free models can need 1 to 2 minutes for a long answer. */
const TIMEOUT_MS = 180_000;
const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 5_000;

/** POST JSON with a timeout. Retries up to 5 times with longer waits (5s, 10s, 20s, 40s) on timeouts, 429 and 5xx. A 429 means a rate limit; the error text says whether it is per minute or per day. */
async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (res.ok) {
        return await res.json();
      }

      const detail = (await res.text()).slice(0, 300);
      lastError = new Error(`HTTP ${res.status}: ${detail}`);
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable) break;
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        lastError = new Error(`timed out after ${TIMEOUT_MS / 1000}s (model too slow, not a rate limit)`);
      } else {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (attempt < MAX_ATTEMPTS) {
      await new Promise((r) => setTimeout(r, BASE_DELAY_MS * 2 ** (attempt - 1)));
    }
  }

  throw lastError ?? new Error("unknown request failure");
}

/** Google Gemini via the Generative Language REST API. */
export function geminiProvider(apiKey: string, model: string): ModelProvider {
  return {
    name: `gemini:${model}`,
    async ask(question) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const data = await postJson(
        url,
        { "x-goog-api-key": apiKey },
        {
          contents: [{ parts: [{ text: question }] }],
          generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
        },
      );
      const text = data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("");
      const finishReason: string | null = data?.candidates?.[0]?.finishReason ?? null;
      if (!text) {
        const reason = data?.promptFeedback?.blockReason ?? finishReason;
        throw new Error(`empty response${reason ? ` (reason: ${reason})` : ""}`);
      }
      return { text, finishReason, truncated: finishReason === "MAX_TOKENS" };
    },
  };
}

/** Any OpenAI-compatible chat completions API (OpenAI, Groq, OpenRouter, Cerebras, and others). */
export function openAiCompatibleProvider(
  label: string,
  baseUrl: string,
  apiKey: string,
  model: string,
): ModelProvider {
  return {
    name: `${label}:${model}`,
    async ask(question) {
      const data = await postJson(
        `${baseUrl}/chat/completions`,
        { Authorization: `Bearer ${apiKey}` },
        { model, max_tokens: MAX_OUTPUT_TOKENS, messages: [{ role: "user", content: question }] },
      );
      const text = data?.choices?.[0]?.message?.content;
      const finishReason: string | null = data?.choices?.[0]?.finish_reason ?? null;
      if (!text) {
        throw new Error(`empty response${finishReason ? ` (finish reason: ${finishReason})` : ""}`);
      }
      return { text, finishReason, truncated: finishReason === "length" };
    },
  };
}

/** Anthropic Claude via the Messages API. */
export function anthropicProvider(apiKey: string, model: string): ModelProvider {
  return {
    name: `claude:${model}`,
    async ask(question) {
      const data = await postJson(
        "https://api.anthropic.com/v1/messages",
        { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        { model, max_tokens: MAX_OUTPUT_TOKENS, messages: [{ role: "user", content: question }] },
      );
      const text = data?.content
        ?.map((block: { type?: string; text?: string }) => (block.type === "text" ? block.text ?? "" : ""))
        .join("");
      const finishReason: string | null = data?.stop_reason ?? null;
      if (!text) {
        throw new Error(`empty response${finishReason ? ` (stop reason: ${finishReason})` : ""}`);
      }
      return { text, finishReason, truncated: finishReason === "max_tokens" };
    },
  };
}

/** Trims spaces and removes surrounding quotes, which are common .env mistakes. */
function clean(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

interface ProviderSpec {
  id: string;
  keyVar: string;
  modelVar: string;
  /** Empty string means the model must be set in .env. */
  defaultModel: string;
  build: (key: string, model: string) => ModelProvider;
  /** true for models that run on this computer and need no API key (Ollama). Turned on by setting modelVar. */
  keyless?: boolean;
}

const SPECS: ProviderSpec[] = [
  {
    id: "groq",
    keyVar: "GROQ_API_KEY",
    modelVar: "GROQ_MODEL",
    defaultModel: "openai/gpt-oss-20b",
    build: (k, m) => openAiCompatibleProvider("groq", "https://api.groq.com/openai/v1", k, m),
  },
  {
    id: "claude",
    keyVar: "ANTHROPIC_API_KEY",
    modelVar: "ANTHROPIC_MODEL",
    defaultModel: "claude-haiku-5-5",
    build: (k, m) => anthropicProvider(k, m),
  },
  {
    id: "gemini",
    keyVar: "GEMINI_API_KEY",
    modelVar: "GEMINI_MODEL",
    defaultModel: "gemini-flash-latest",
    build: (k, m) => geminiProvider(k, m),
  },
  {
    id: "openai",
    keyVar: "OPENAI_API_KEY",
    modelVar: "OPENAI_MODEL",
    defaultModel: "gpt-4o-mini",
    build: (k, m) => openAiCompatibleProvider("openai", "https://api.openai.com/v1", k, m),
  },
  {
    id: "openrouter",
    keyVar: "OPENROUTER_API_KEY",
    modelVar: "OPENROUTER_MODEL",
    defaultModel: "",
    build: (k, m) => openAiCompatibleProvider("openrouter", "https://openrouter.ai/api/v1", k, m),
  },
  {
    // A second model through the same OpenRouter key. Set OPENROUTER_MODEL_2 in .env to turn it on.
    id: "openrouter2",
    keyVar: "OPENROUTER_API_KEY",
    modelVar: "OPENROUTER_MODEL_2",
    defaultModel: "",
    build: (k, m) => openAiCompatibleProvider("openrouter2", "https://openrouter.ai/api/v1", k, m),
  },
  {
    // A model running on this computer through Ollama. No key, no daily limit. Turn it on by setting
    // OLLAMA_MODEL=gemma3:1b in .env (Ollama must be running). Ollama accepts the same format as OpenAI.
    id: "ollama",
    keyVar: "",
    modelVar: "OLLAMA_MODEL",
    defaultModel: "",
    keyless: true,
    build: (_k, m) => openAiCompatibleProvider("ollama", "http://localhost:11434/v1", "ollama", m),
  },
  {
    id: "cerebras",
    keyVar: "CEREBRAS_API_KEY",
    modelVar: "CEREBRAS_MODEL",
    defaultModel: "",
    build: (k, m) => openAiCompatibleProvider("cerebras", "https://api.cerebras.ai/v1", k, m),
  },
];

/** Builds the provider list from environment variables. Providers without a key or model are skipped. */
export function providersFromEnv(env: NodeJS.ProcessEnv = process.env): ModelProvider[] {
  const providers: ModelProvider[] = [];
  for (const spec of SPECS) {
    const key = spec.keyless ? "local" : clean(env[spec.keyVar]);
    const model = clean(env[spec.modelVar]) || spec.defaultModel;
    if (key && model) {
      providers.push(spec.build(key, model));
    }
  }
  return providers;
}

/** One line per provider saying whether it is on, and if not, why. Never prints key values. */
export function providerReport(env: NodeJS.ProcessEnv = process.env): string[] {
  return SPECS.map((spec) => {
    const model = clean(env[spec.modelVar]) || spec.defaultModel;
    if (spec.keyless) {
      return model
        ? `${spec.id}: ON (model ${model}, runs on this computer, no key)`
        : `${spec.id}: OFF (set ${spec.modelVar}=gemma3:1b in .env to turn it on)`;
    }
    const key = clean(env[spec.keyVar]);
    if (!key) return `${spec.id}: OFF (${spec.keyVar} is missing or empty in .env)`;
    if (!model) return `${spec.id}: OFF (${spec.modelVar} is missing in .env)`;
    return `${spec.id}: ON (model ${model}, key length ${key.length})`;
  });
}