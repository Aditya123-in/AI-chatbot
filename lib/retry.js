// Retry with backoff, then fall back to the next model.
//
// Gemini sometimes answers 503 ("model overloaded") or 429 ("rate limited").
// These usually clear within seconds, so we wait and try again (1 s, then 2 s).
// If a model is still failing, we move on to the next model in the list.
// Errors that retrying can't fix (bad API key, invalid request) stop at once.

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export function isRetryable(error) {
  if (RETRYABLE.has(error?.status)) return true;
  return /overloaded|high demand|fetch failed|ECONNRESET|ETIMEDOUT/i.test(String(error?.message));
}

/** Our own time limit was hit: waiting again on the same model rarely helps, so move on. */
export function isTimeout(error) {
  return ["GoogleGenerativeAIAbortError", "AbortError", "TimeoutError"].includes(error?.name) || /aborted|timed out|timeout/i.test(String(error?.message));
}

/** A model name that doesn't exist (404) is skipped, not retried. */
function isMissingModel(error) {
  return error?.status === 404;
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * call(model) is tried for each model in order, up to `attempts` times each.
 * Returns { result, model } so callers can log which model answered.
 */
export async function withRetryAndFallback(models, call, { attempts = 2, baseDelayMs = 1000, sleep = defaultSleep, log = console } = {}) {
  const unique = [...new Set(models.filter(Boolean))];
  let lastError;

  for (const model of unique) {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = Date.now();
      try {
        const result = await call(model);
        log.info?.(`[gemini] ${model} answered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
        return { result, model };
      } catch (error) {
        lastError = error;
        log.warn?.(`[gemini] ${model} failed after ${((Date.now() - started) / 1000).toFixed(1)}s: ${error?.status ?? ""} ${String(error?.message).slice(0, 120)}`);
        if (isMissingModel(error) || isTimeout(error)) break; // try the next model
        if (!isRetryable(error)) throw error; // retrying won't help
        if (attempt < attempts) await sleep(baseDelayMs * 2 ** (attempt - 1));
      }
    }
  }

  const error = new Error("The AI service is busy right now. Please try again in a minute.");
  error.status = 503;
  error.cause = lastError;
  throw error;
}
