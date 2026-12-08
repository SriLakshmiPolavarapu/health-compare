"""Calculates readability and coherence numbers for every saved answer.

Run from the project folder:   python metrics.py
Needs:                         pip install textstat spacy sentence-transformers
Reads:                         results/results.json
Writes:                        results/metrics.json and results/metrics.js (the web page loads the second one)

Readability uses textstat. Coherence and relevance use spaCy to split sentences and Sentence Transformers to compare them.
If spaCy or Sentence Transformers is missing, readability is still calculated and the other two are skipped.

Numbers are only calculated for answers that were saved by `npm.cmd start`. Live answers typed on the
chat page are not included.
"""

import json
import re
import sys
from pathlib import Path

try:
    import textstat
except ImportError:
    sys.exit("textstat is not installed. Run:  pip install textstat")

# Small, widely used model that turns a sentence into numbers. Downloaded once on the first run (about 90 MB).
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"

ROOT = Path(__file__).resolve().parent
RESULTS_JSON = ROOT / "results" / "results.json"
METRICS_JSON = ROOT / "results" / "metrics.json"
METRICS_JS = ROOT / "results" / "metrics.js"


def plain_text(markdown: str) -> str:
    """Turns a markdown answer into plain sentences, so the formatting does not change the scores.

    Headings, bullet items and table rows are not sentences, so each one gets its own full stop.
    Without this, a bullet list would be counted as one very long sentence.
    """
    text = re.sub(r"```.*?```", " ", markdown, flags=re.S)           # code blocks
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)               # [label](url) -> label
    text = re.sub(r"https?://\S+", " ", text)                           # bare links
    lines = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or re.fullmatch(r"[-*_=|:\s]{3,}", line):           # blank lines, ---, table dividers
            continue
        line = re.sub(r"^#{1,6}\s*", "", line)                          # headings
        line = re.sub(r"^(?:[-*+]|\d+[.)])\s+", "", line)               # bullets and numbered items
        if "|" in line:                                                 # table row: cells joined by commas
            line = ", ".join(c.strip() for c in line.strip("|").split("|") if c.strip())
        line = re.sub(r"[*_`~]+", "", line).strip()                     # bold, italic, code marks
        if not line:
            continue
        line = re.sub(r"[:;,]$", ".", line)
        if not re.search(r"[.!?]$", line):
            line += "."
        lines.append(line)
    return " ".join(lines)


def readability(text: str) -> dict:
    words = textstat.lexicon_count(text)
    sentences = textstat.sentence_count(text)
    complex_words = textstat.polysyllabcount(text)  # words with 3 or more syllables
    return {
        "word_count": words,
        "flesch_reading_ease": round(textstat.flesch_reading_ease(text), 1),
        "flesch_kincaid_grade": round(textstat.flesch_kincaid_grade(text), 1),
        "smog_index": round(textstat.smog_index(text), 1),
        "sentence_count": sentences,
        "mean_sentence_length": round(words / sentences, 1) if sentences else 0,
        "percent_complex_words": round(100 * complex_words / words, 1) if words else 0,
    }


def load_coherence_tools():
    """Returns (spaCy sentence splitter, embedding model), or None with a message if they are not installed."""
    try:
        import spacy
        from sentence_transformers import SentenceTransformer
    except ImportError as err:
        print(f"Coherence and relevance skipped ({err.name} is not installed). To turn it on run:")
        print("  python -m pip install spacy sentence-transformers")
        return None
    nlp = spacy.blank("en")           # rule-based splitter, no extra model download needed
    nlp.add_pipe("sentencizer")
    print(f"Loading {EMBEDDING_MODEL} (the first run downloads it)...")
    return nlp, SentenceTransformer(EMBEDDING_MODEL)


def semantic_scores(text: str, question: str | None, tools) -> dict:
    """Coherence and relevance, from the same sentence vectors.

    Coherence: the average similarity between each sentence and the one after it (needs 2 or more sentences).
    Relevance: the average similarity between the question and each sentence of the answer.
    Both are cosine similarities, so closer to 1 means more alike. Vectors are normalised, so the dot product
    of two vectors is their cosine similarity (the same number scikit-learn's cosine_similarity gives).
    """
    nlp, model = tools
    sentences = [s.text.strip() for s in nlp(text).sents if len(s.text.strip()) > 1]
    out = {"coherence": None, "relevance": None}
    if not sentences:
        return out

    vectors = model.encode(sentences, normalize_embeddings=True, show_progress_bar=False)
    if len(sentences) >= 2:
        pair_scores = (vectors[:-1] * vectors[1:]).sum(axis=1)
        out["coherence"] = {"score": round(float(pair_scores.mean()), 2), "sentence_pairs": int(len(pair_scores))}

    if question and question.strip():
        q_vector = model.encode([question.strip()], normalize_embeddings=True, show_progress_bar=False)[0]
        to_question = vectors @ q_vector
        out["relevance"] = {"score": round(float(to_question.mean()), 2), "sentences": int(len(sentences))}
    return out


def main() -> None:
    if not RESULTS_JSON.exists():
        sys.exit("results/results.json not found. Run  npm.cmd start  first.")
    results = json.loads(RESULTS_JSON.read_text(encoding="utf-8"))

    tools = load_coherence_tools()

    out = []
    for r in results:
        if r.get("error") or not r.get("answer"):
            continue
        text = plain_text(r["answer"])
        entry = {
            "questionId": r["questionId"],
            "model": r["model"],
            "readability": readability(text),
        }
        if tools:
            entry.update(semantic_scores(text, r.get("questionText"), tools))
        out.append(entry)

    METRICS_JSON.write_text(json.dumps(out, indent=2), encoding="utf-8")
    METRICS_JS.write_text(f"window.METRICS = {json.dumps(out, indent=2)};\n", encoding="utf-8")
    print(f"Wrote numbers for {len(out)} answers to results/metrics.json and results/metrics.js")


if __name__ == "__main__":
    main()