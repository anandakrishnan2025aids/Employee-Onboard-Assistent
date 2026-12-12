const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/employee_onboarding',
  jwtSecret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? 'test-jwt-secret-key-at-least-32-characters' : ''),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  aiProvider: 'gemini',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiChatModel: process.env.GEMINI_MODEL || process.env.GEMINI_CHAT_MODEL || 'gemini-2.0-flash',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004',
  pineconeApiKey: process.env.PINECONE_API_KEY || '',
  pineconeIndexName: process.env.PINECONE_INDEX || process.env.PINECONE_INDEX_NAME || 'employee-onboarding-rag',
  pineconeNamespacePrefix: process.env.PINECONE_NAMESPACE_PREFIX || 'org',
  maxFileSizeMb: parseInt(process.env.MAX_FILE_SIZE_MB || '10', 10),
  uploadDir: path.resolve(__dirname, '../../', process.env.UPLOAD_DIR || 'uploads'),
  defaultOrgId: process.env.DEFAULT_ORG_ID || 'default-org',
};

if (!env.jwtSecret && env.nodeEnv !== 'test') {
  console.warn('[WARN] JWT_SECRET is not set. Falling back to an ephemeral development secret; set JWT_SECRET in production.');
  env.jwtSecret = 'dev-only-fallback-secret-change-in-production';
}

module.exports = env;
