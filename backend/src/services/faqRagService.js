const similaritySearchService = require('./similaritySearchService');
const llmService = require('./llmService');
const pineconeService = require('./pineconeService');
const env = require('../config/env');
const { onboardingFaqs } = require('../data');

const NO_CONTEXT_FALLBACK =
  'This information is not available in the company knowledge base. Please contact HR for assistance.';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'am', 'be', 'been', 'being',
  'what', 'when', 'where', 'who', 'whom', 'which', 'how', 'why',
  'do', 'does', 'did', 'can', 'could', 'should', 'would', 'will', 'may', 'might',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'they', 'their', 'it', 'its',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'about', 'from', 'by', 'and', 'or', 'if',
]);

function tokenize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function searchLocalFaqs(question, topK = 3) {
  const tokens = tokenize(question);
  if (tokens.length === 0) return [];

  const scored = onboardingFaqs
    .map((faq) => {
      const keywordsText = (faq.keywords || []).join(' ').toLowerCase();
      const questionText = faq.question.toLowerCase();
      const categoryText = faq.category.toLowerCase();
      const answerText = faq.answer.toLowerCase();

      let score = 0;
      for (const token of tokens) {
        if (keywordsText.includes(token)) score += 3;
        if (questionText.includes(token)) score += 2.5;
        if (categoryText.includes(token)) score += 2;
        if (answerText.includes(token)) score += 1;
      }

      const maxPossible = tokens.length * 6;
      const normalized = maxPossible > 0 ? Math.min(0.95, Number((score / maxPossible).toFixed(2))) : 0;

      return { faq, rawScore: score, score: normalized };
    })
    .filter((item) => item.rawScore >= 2)
    .sort((a, b) => b.rawScore - a.rawScore)
    .slice(0, topK);

  return scored.map((item) => ({
    id: item.faq.id,
    category: item.faq.category,
    question: item.faq.question,
    answer: item.faq.answer,
    score: Math.max(0.55, item.score),
  }));
}

function isRagConfigured() {
  const pineconeConfigured = Boolean(
    (process.env.PINECONE_API_KEY || env.pineconeApiKey) &&
      (process.env.PINECONE_INDEX || process.env.PINECONE_INDEX_NAME || env.pineconeIndexName)
  );
  const llmConfigured = Boolean(process.env.GEMINI_API_KEY || env.geminiApiKey);
  return pineconeConfigured && llmConfigured;
}

async function askAssistant({ question, user, employee }) {
  // In runtime (non-test), if external Pinecone/LLM keys are not configured yet,
  // answer cleanly from the local onboarding FAQ dataset without inventing policies.
  if (process.env.NODE_ENV !== 'test' && !isRagConfigured()) {
    const localMatches = searchLocalFaqs(question, 3);
    if (localMatches.length === 0) {
      return {
        question,
        answer: NO_CONTEXT_FALLBACK,
        sources: [],
        confidence: 0,
        foundRelevantContext: false,
      };
    }

    const best = localMatches[0];
    return {
      question,
      answer: best.answer,
      sources: localMatches.map((m) => ({
        id: m.id,
        category: m.category,
        question: m.question,
        snippet: m.answer.slice(0, 220),
        score: m.score,
      })),
      confidence: best.score,
      foundRelevantContext: true,
    };
  }

  const relevantDocs = await similaritySearchService.searchRelevantKnowledge({
    question,
    user,
    employee,
    topK: 3,
  });

  if (relevantDocs.length === 0) {
    return {
      question,
      answer: NO_CONTEXT_FALLBACK,
      sources: [],
      confidence: 0,
      foundRelevantContext: false,
    };
  }

  const answer = await llmService.generateGroundedAnswer({
    question,
    chunks: relevantDocs,
  });

  const topScore = relevantDocs[0]?.score ?? 0.85;
  const confidence = Number(Math.max(0, Math.min(1, topScore)).toFixed(2));

  const sources = relevantDocs.map((doc) => ({
    id: doc.id,
    category: doc.category,
    question: doc.question || doc.documentTitle,
    ...(doc.documentId ? { documentId: doc.documentId } : {}),
    ...(doc.documentTitle ? { documentTitle: doc.documentTitle } : {}),
    ...(doc.pageNumber ? { pageNumber: doc.pageNumber } : {}),
    ...(doc.sectionTitle ? { sectionTitle: doc.sectionTitle } : {}),
    snippet: (doc.answer || doc.text || '').slice(0, 220),
    score: doc.score,
  }));

  return {
    question,
    answer,
    sources,
    confidence,
    foundRelevantContext: true,
  };
}

async function getAiHealth() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY || env.geminiApiKey);
  const pineconeStatus = await pineconeService.checkConnection();

  const initialized = geminiConfigured && pineconeStatus.configured;

  return {
    status:
      initialized && pineconeStatus.connected
        ? 'ready'
        : initialized
          ? 'degraded'
          : 'local-faq-fallback',
    aiServiceInitialized: initialized,
    llmProviderConfigured: geminiConfigured,
    geminiConfigured,
    pineconeConfigured: pineconeStatus.configured,
    vectorDbConnected: pineconeStatus.connected,
  };
}

module.exports = {
  askAssistant,
  getAiHealth,
  searchLocalFaqs,
  NO_CONTEXT_FALLBACK,
};
