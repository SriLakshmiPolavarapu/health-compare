// Details shown on each answer card: model family, generation, version and release date.
// APIs only return a model ID, so these are written by hand from each provider's model page.
// To add a model: copy one entry, set "match" to a piece of the model ID (from your .env), fill the rest.
// Leave a field out if you are not sure. The card then simply skips it.

window.MODEL_INFO = [
  {
    match: "gpt-oss-20b",
    family: "GPT-OSS (OpenAI, open weights)",
    generation: "GPT-OSS",
    version: "20B",
    released: "August 2025"
  },
  {
    match: "nemotron-3-ultra",
    family: "Nemotron (NVIDIA)",
    generation: "Nemotron 3 Ultra",
    version: "550B total size, 55B active (550b-a55b), free tier on OpenRouter"
  },
  {
    // Runs on this computer through Ollama. It is Gemma, Google's open model, not Gemini.
    match: "gemma3:1b",
    family: "Gemma (Google, open weights). Not Gemini.",
    generation: "Gemma 3",
    version: "1B (runs on this computer, no API)",
    released: "March 2025"
  },
  {
    // "flash-latest" is an alias, so the real model behind it changes when Google updates it.
    match: "gemini-flash-latest",
    family: "Gemini (Google)",
    generation: "Flash (newest available, set by Google)",
    version: "gemini-flash-latest (an alias, not a fixed version)"
  }
];