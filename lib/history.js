/** Gemini chat history must start with a user turn and alternate roles. */
export function cleanHistory(messages) {
  const out = [];
  for (const m of messages) {
    if (!out.length && m.role !== "user") continue;
    if (out.length && out[out.length - 1].role === m.role) {
      out[out.length - 1] = { ...m }; // keep the later one of two same-role messages
      continue;
    }
    out.push({ role: m.role, content: m.content });
  }
  // A dangling user message (e.g. its answer failed) would break alternation with the new question.
  if (out.length && out[out.length - 1].role === "user") out.pop();
  return out;
}
