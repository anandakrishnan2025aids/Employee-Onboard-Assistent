const { GoogleGenerativeAI } = require('@google/generative-ai');
const env = require('../config/env');
const AppError = require('../utils/AppError');

function getGeminiEmbeddingConfig() {
  return {
    apiKey: process.env.GEMINI_API_KEY || env.geminiApiKey,
    embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || env.geminiEmbeddingModel || 'text-embedding-004',
  };
}

async function generateGeminiEmbedding(text) {
  const { apiKey, embeddingModel } = getGeminiEmbeddingConfig();
  if (!apiKey) {
    throw new AppError('AI embedding service is not configured (missing GEMINI_API_KEY).', 503);
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: embeddingModel });
  const result = await model.embedContent(text);
  if (!result?.embedding?.values || !Array.isArray(result.embedding.values)) {
    throw new AppError('Gemini embedding provider returned an invalid vector response.', 503);
  }
  return result.embedding.values;
}

async function generateEmbedding(text) {
  try {
    return await generateGeminiEmbedding(text);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`Gemini embedding service unavailable: ${err.message}`, 503);
  }
}

async function generateEmbeddings(texts) {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  const batchSize = 5;
  const vectors = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const batchVectors = await Promise.all(batch.map((text) => generateEmbedding(text)));
    vectors.push(...batchVectors);
  }

  return vectors;
}

module.exports = {
  generateEmbedding,
  generateEmbeddings,
  generateGeminiEmbedding,
};
