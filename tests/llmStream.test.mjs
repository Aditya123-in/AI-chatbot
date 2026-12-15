import { test } from "node:test";
import assert from "node:assert/strict";
import { openStreamWithFallback } from "../lib/llmStream.js";

const quiet = { info() {}, warn() {} };
const opts = { sleep: async () => {}, log: quiet };
const err = (status, message = "x") => Object.assign(new Error(message), { status });

async function* chunks(...texts) { for (const t of texts) yield { text: t }; }
async function* failsImmediately(status) { throw err(status); yield; } // eslint-disable-line require-yield
async function collect(stream) { let s = ""; for await (const t of stream) s += t; return s; }

test("streams text from the first model", async () => {
  const { model, stream } = await openStreamWithFallback(["a", "b"], async () => chunks("Hel", "lo", undefined, "!"), opts);
  assert.equal(model, "a");
  assert.equal(await collect(stream), "Hello!");
});

test("falls back when the first model fails before any text", async () => {
  const tried = [];
  const { model, stream } = await openStreamWithFallback(["busy", "ok"], async (m) => {
    tried.push(m);
    return m === "busy" ? failsImmediately(503) : chunks("answer");
  }, opts);
  assert.equal(model, "ok");
  assert.deepEqual(tried, ["busy", "busy", "ok"]);
  assert.equal(await collect(stream), "answer");
});

test("a retired model (404) is skipped", async () => {
  const { model } = await openStreamWithFallback(["old", "new"], async (m) => (m === "old" ? failsImmediately(404) : chunks("x")), opts);
  assert.equal(model, "new");
});

test("an error after text has started is passed on, not retried", async () => {
  async function* breaksMidway() { yield { text: "partial " }; throw err(503); }
  let opened = 0;
  const { stream } = await openStreamWithFallback(["a", "b"], async () => { opened++; return breaksMidway(); }, opts);
  await assert.rejects(collect(stream));
  assert.equal(opened, 1);
});
