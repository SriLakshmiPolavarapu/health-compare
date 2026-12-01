import { test } from "node:test";
import assert from "node:assert/strict";
import { validateQuestions } from "./validate.ts";

const good = { id: "q1", text: "Is this normal?", source: "https://example.com" };

test("accepts a valid list", () => {
  const result = validateQuestions([good]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "q1");
});

test("trims question text", () => {
  const result = validateQuestions([{ ...good, text: "  hello  " }]);
  assert.equal(result[0].text, "hello");
});

test("rejects non-array input", () => {
  assert.throws(() => validateQuestions({}), /JSON array/);
});

test("rejects empty array", () => {
  assert.throws(() => validateQuestions([]), /empty/);
});

test("rejects missing id", () => {
  assert.throws(() => validateQuestions([{ text: "x", source: "s" }]), /id/);
});

test("rejects blank text", () => {
  assert.throws(() => validateQuestions([{ ...good, text: "   " }]), /text/);
});

test("rejects duplicate ids", () => {
  assert.throws(() => validateQuestions([good, good]), /duplicate/);
});

test("rejects overly long text", () => {
  assert.throws(() => validateQuestions([{ ...good, text: "a".repeat(1001) }]), /longer than/);
});

test("rejects too many questions", () => {
  const many = Array.from({ length: 51 }, (_, i) => ({ ...good, id: `q${i}` }));
  assert.throws(() => validateQuestions(many), /too many/);
});
