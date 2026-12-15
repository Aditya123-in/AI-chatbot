import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeResults, buildContextFromChunks } from "../lib/retrieval.js";
import { cleanHistory } from "../lib/history.js";

const hit = (id, file, sim, idx = 0) => ({ id, file_id: file, filename: `${file}.pdf`, similarity: sim, chunk_index: idx, page_number: 1, chunk_text: id });

test("per-document results are added when close to the best score", () => {
  const global = [hit("a1", "A", 0.82), hit("a2", "A", 0.80), hit("a3", "A", 0.79)];
  const perFile = [hit("a1", "A", 0.82), hit("b1", "B", 0.74), hit("c1", "C", 0.40)];
  const merged = mergeResults(global, perFile, { margin: 0.12 });
  const ids = merged.map((h) => h.id);
  assert.ok(ids.includes("b1"), "doc B is close enough to be included");
  assert.ok(!ids.includes("c1"), "unrelated doc C is left out");
  assert.equal(new Set(ids).size, ids.length, "no duplicates");
  assert.deepEqual(merged.map((h) => h.similarity), [...merged.map((h) => h.similarity)].sort((x, y) => y - x));
});

test("merged results are capped", () => {
  const global = Array.from({ length: 8 }, (_, i) => hit(`g${i}`, "A", 0.9 - i * 0.01));
  const perFile = Array.from({ length: 8 }, (_, i) => hit(`p${i}`, "B", 0.88 - i * 0.01));
  assert.equal(mergeResults(global, perFile, { maxChunks: 10 }).length, 10);
});

test("context is grouped by document and in reading order", () => {
  const ctx = buildContextFromChunks([hit("second", "A", 0.9, 5), hit("other", "B", 0.85, 0), hit("first", "A", 0.8, 1)]);
  assert.ok(ctx.indexOf("### Document: A.pdf") < ctx.indexOf("### Document: B.pdf"));
  assert.ok(ctx.indexOf("first") < ctx.indexOf("second"));
});

test("chat history starts with a user turn and alternates", () => {
  const h = cleanHistory([
    { role: "assistant", content: "orphan answer" },
    { role: "user", content: "q1" },
    { role: "assistant", content: "a1" },
    { role: "user", content: "q2 (its answer failed)" },
    { role: "user", content: "q3" },
    { role: "assistant", content: "a3" },
    { role: "user", content: "dangling" },
  ]);
  assert.deepEqual(h.map((m) => m.role), ["user", "assistant", "user", "assistant"]);
  assert.equal(h[2].content, "q3");
});
