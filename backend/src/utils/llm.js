/**
 * Extracts plain text from a LangChain AIMessage (handling string or content-block arrays)
 * and strips surrounding markdown code fences if present.
 */
function extractLlmText(aiMessage) {
  const content = aiMessage?.content;
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('')
      : String(content ?? '');

  return text.replace(/```json/gi, '').replace(/```/g, '').trim();
}

/**
 * Parses JSON from LLM output, tolerating leading/trailing commentary around `{...}` or `[...]`.
 */
function parseLlmJson(rawText, expect = 'any') {
  const text = String(rawText || '').trim();
  if (!text) throw new Error('Empty LLM response');

  try {
    return JSON.parse(text);
  } catch {
    const open = expect === 'array' ? '[' : expect === 'object' ? '{' : null;
    const close = expect === 'array' ? ']' : expect === 'object' ? '}' : null;
    const startIdx = open
      ? text.indexOf(open)
      : Math.min(...[text.indexOf('{'), text.indexOf('[')].filter((i) => i !== -1));
    if (startIdx === -1 || !Number.isFinite(startIdx)) {
      throw new Error('No JSON block found');
    }
    const endIdx = close
      ? text.lastIndexOf(close)
      : Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    if (endIdx <= startIdx) throw new Error('Unclosed JSON block');
    return JSON.parse(text.slice(startIdx, endIdx + 1));
  }
}

const DEFAULT_LLM_TIMEOUT_MS = 20000;

/**
 * Invokes a LangChain chat model with an AbortSignal and hard race timeout.
 */
async function invokeLlm(llm, prompt, timeoutMs = DEFAULT_LLM_TIMEOUT_MS) {
  const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error(`LLM request timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  try {
    return await Promise.race([
      llm.invoke(prompt, signal ? { signal } : undefined),
      timeoutPromise,
    ]);
  } finally {
    clearTimeout(timerId);
  }
}

module.exports = { extractLlmText, parseLlmJson, invokeLlm };

