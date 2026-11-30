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

module.exports = { extractLlmText };

