// Start a streamed answer with retry and model fallback.
//
// Fallback is only possible before the first piece of text reaches the user:
// once text has been sent, switching models would restart the answer halfway.
// So we wait for each model's first chunk before committing to it.

import { withRetryAndFallback } from "./retry.js";

/**
 * open(model) must return an async iterable of chunks; textOf(chunk) extracts text.
 * Returns { model, stream } where stream yields text strings.
 */
export async function openStreamWithFallback(models, open, { textOf = (c) => c?.text, ...options } = {}) {
  const { result, model } = await withRetryAndFallback(models, async (m) => {
    const iterator = (await open(m))[Symbol.asyncIterator]();
    const first = await iterator.next(); // errors here can still fall back
    return { iterator, first };
  }, options);

  async function* stream() {
    let step = result.first;
    while (!step.done) {
      const text = textOf(step.value);
      if (text) yield text;
      step = await result.iterator.next();
    }
  }

  return { model, stream: stream() };
}
