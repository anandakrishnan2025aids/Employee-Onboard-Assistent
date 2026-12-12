const { GoogleGenerativeAI } = require('@google/generative-ai');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const SYSTEM_INSTRUCTION = `You are an Enterprise Employee Onboarding AI Assistant.
STRICT RULES:
1. Answer the employee's question ONLY using the provided company knowledge base excerpts below.
2. Never invent, extrapolate, or assume company policies, leave days, salary amounts, insurance benefits, or contacts not explicitly stated in the retrieved context.
3. If the provided excerpts do not contain enough information to answer the question, respond clearly: "This information is not available in the company knowledge base. Please contact HR for assistance."
4. Reference the source topic or document title when answering.
5. Keep responses clear, concise, and helpful for a newly joined employee.`;

function buildContextPrompt(question, chunks) {
  const formattedChunks = chunks
    .map((c, i) => {
      if (c.sourceType === 'faq' || (!c.documentTitle && c.question)) {
        return `[Source ${i + 1} | ID: ${c.id || 'faq'} | Category: ${c.category || 'General'}]\nQ: ${c.question}\nA: ${c.answer || c.text}`;
      }
      return `[Source ${i + 1}: ${c.documentTitle || 'Company Document'} | Page ${c.pageNumber || 1} | Section: ${c.sectionTitle || 'General'}]\n${c.text || c.answer}`;
    })
    .join('\n\n---\n\n');

  return `COMPANY KNOWLEDGE BASE CONTEXT:\n${formattedChunks}\n\nEMPLOYEE QUESTION:\n${question}`;
}

async function generateGeminiAnswer(question, chunks) {
  const apiKey = process.env.GEMINI_API_KEY || env.geminiApiKey;
  if (!apiKey) {
    throw new AppError('AI chat service is not configured (missing GEMINI_API_KEY).', 503);
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || process.env.GEMINI_CHAT_MODEL || env.geminiChatModel || 'gemini-2.0-flash',
    systemInstruction: SYSTEM_INSTRUCTION,
  });
  const result = await model.generateContent(buildContextPrompt(question, chunks));
  const text = result?.response?.text?.();
  if (!text) {
    throw new AppError('Gemini provider returned an empty response.', 503);
  }
  return text.trim();
}

async function generateGroundedAnswer({ question, chunks }) {
  try {
    return await generateGeminiAnswer(question, chunks);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`AI assistant temporarily unavailable: ${err.message}`, 503);
  }
}

module.exports = {
  generateGroundedAnswer,
  generateGeminiAnswer,
  buildContextPrompt,
  SYSTEM_INSTRUCTION,
};
