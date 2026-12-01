export interface Question {
  id: string;
  text: string;
  source: string;
}

const MAX_QUESTIONS = 50;
const MAX_TEXT_LENGTH = 1000;

/**
 * Checks the raw JSON loaded from questions.json and returns typed questions.
 * Throws an Error with a readable message on the first problem found.
 */
export function validateQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) {
    throw new Error("questions must be a JSON array");
  }
  if (raw.length === 0) {
    throw new Error("questions array is empty");
  }
  if (raw.length > MAX_QUESTIONS) {
    throw new Error(`too many questions (max ${MAX_QUESTIONS})`);
  }

  const seen = new Set<string>();
  const result: Question[] = [];

  raw.forEach((item, index) => {
    const label = `question at index ${index}`;
    if (typeof item !== "object" || item === null) {
      throw new Error(`${label} must be an object`);
    }
    const { id, text, source } = item as Record<string, unknown>;

    if (typeof id !== "string" || id.trim() === "") {
      throw new Error(`${label} needs a non-empty string id`);
    }
    if (seen.has(id)) {
      throw new Error(`duplicate id "${id}"`);
    }
    seen.add(id);

    if (typeof text !== "string" || text.trim() === "") {
      throw new Error(`${label} (${id}) needs non-empty text`);
    }
    if (text.length > MAX_TEXT_LENGTH) {
      throw new Error(`${label} (${id}) text is longer than ${MAX_TEXT_LENGTH} characters`);
    }
    if (typeof source !== "string") {
      throw new Error(`${label} (${id}) needs a source string`);
    }

    result.push({ id, text: text.trim(), source });
  });

  return result;
}