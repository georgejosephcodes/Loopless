/**
 * LLM config — single source of truth for the AI model.
 * Swap the model here and every agent node + service picks it up automatically.
 *
 * To switch to Grok:
 *   1. npm install @langchain/xai
 *   2. Replace ChatGoogleGenerativeAI with ChatXAI from '@langchain/xai'
 *   3. Change apiKey to process.env.XAI_API_KEY
 */

const { ChatGoogleGenerativeAI } = require('@langchain/google-genai');
const { GEMINI_API_KEY } = require('./env');

const llm = new ChatGoogleGenerativeAI({
  model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  apiKey: GEMINI_API_KEY,
  temperature: 0,
  // LangChain defaults to 6 retries with exponential backoff, which stalls SSE streams for minutes on 503/429.
  maxRetries: 1,
});

module.exports = llm;

