const request = require('supertest');
const app = require('../app');
const AppError = require('../utils/AppError');
const { onboardingFaqs } = require('../data');
const embeddingService = require('../services/embeddingService');
const pineconeService = require('../services/pineconeService');
const llmService = require('../services/llmService');
const { createAdminFixture, createEmployeeFixture } = require('../../tests/helpers');

describe('Employee Onboarding AI RAG API (src/tests/app.test.js)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  test('1. GET /api/ai/health returns HTTP 200 with readiness metadata', async () => {
    jest.spyOn(pineconeService, 'checkConnection').mockResolvedValue({
      configured: true,
      connected: true,
    });

    const res = await request(app).get('/api/ai/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.vectorDbConnected).toBe(true);
    expect(res.body.pineconeConfigured).toBe(true);
  });

  test('2, 7, 8. POST /api/ai/ask with valid question returns HTTP 200, grounded answer, and relevant sources', async () => {
    const { token } = await createEmployeeFixture({
      department: 'Engineering',
      employeeId: 'EMP001',
    });

    jest.spyOn(embeddingService, 'generateEmbedding').mockResolvedValue([0.11, 0.22, 0.33]);
    jest.spyOn(pineconeService, 'queryVectors').mockResolvedValue([
      {
        id: 'faq_011',
        score: 0.92,
        metadata: {
          id: 'faq_011',
          sourceType: 'faq',
          organizationId: 'default-org',
          accessLevel: 'all',
          allowedDepartments: [],
          category: 'Leave Policy',
          question: 'What is the casual leave policy?',
          answer:
            '[Demo Policy] Full-time employees are allocated up to 8 days of paid casual leave per calendar year.',
          text: 'Casual leave: 8 days per calendar year.',
        },
      },
    ]);
    jest
      .spyOn(llmService, 'generateGroundedAnswer')
      .mockResolvedValue(
        'According to the available company policy, full-time employees are allocated up to 8 days of paid casual leave per calendar year.'
      );

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({
        question: 'How many days of casual leave can employees take?',
        userId: 'EMP999_SPOOFED',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.question).toBe('How many days of casual leave can employees take?');
    expect(typeof res.body.answer).toBe('string');
    expect(res.body.answer).toContain('8 days of paid casual leave');
    expect(Array.isArray(res.body.sources)).toBe(true);
    expect(res.body.sources).toEqual([
      expect.objectContaining({
        id: 'faq_011',
        category: 'Leave Policy',
        question: 'What is the casual leave policy?',
      }),
    ]);
    expect(res.body.confidence).toBe(0.92);
  });

  test('3 & 9. POST /api/ai/ask without a question returns HTTP 400 with error message', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP002' });

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/question/i);
  });

  test('4 & 9. POST /api/ai/ask with an empty question returns HTTP 400 with error message', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP003' });

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/empty|valid/i);
  });

  test('5 & 9. POST /api/ai/ask with an invalid question type returns HTTP 400', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP004' });

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 12345 });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/string/i);
  });

  test('6. POST /api/ai/ingest-faq successfully ingests all FAQ records and avoids duplicate upserts', async () => {
    const { token } = await createAdminFixture();

    const fetchSpy = jest
      .spyOn(pineconeService, 'fetchExistingIds')
      .mockResolvedValueOnce(new Set())
      .mockResolvedValueOnce(new Set(onboardingFaqs.map((f) => f.id)));

    const embedSpy = jest
      .spyOn(embeddingService, 'generateEmbeddings')
      .mockResolvedValue(onboardingFaqs.map(() => [0.01, 0.02, 0.03]));

    const upsertSpy = jest.spyOn(pineconeService, 'upsertVectors').mockResolvedValue(true);

    const firstRes = await request(app)
      .post('/api/ai/ingest-faq')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(firstRes.status).toBe(200);
    expect(firstRes.body.success).toBe(true);
    expect(firstRes.body.totalRecords).toBe(onboardingFaqs.length);
    expect(firstRes.body.totalRecords).toBeGreaterThanOrEqual(30);
    expect(firstRes.body.data.upsertedCount).toBe(onboardingFaqs.length);
    expect(embedSpy).toHaveBeenCalledTimes(1);
    expect(upsertSpy).toHaveBeenCalledTimes(1);

    // Second run with existing records should skip duplicate upserts
    const secondRes = await request(app)
      .post('/api/ai/ingest-faq')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(secondRes.status).toBe(200);
    expect(secondRes.body.data.upsertedCount).toBe(0);
    expect(secondRes.body.data.skippedCount).toBe(onboardingFaqs.length);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
  });

  test('10. Pinecone failures are handled gracefully with HTTP 503', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP005' });

    jest.spyOn(embeddingService, 'generateEmbedding').mockResolvedValue([0.1, 0.2]);
    jest
      .spyOn(pineconeService, 'queryVectors')
      .mockRejectedValue(new AppError('Vector database query failed: connection timeout', 503));

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'How do I apply for leave?' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Vector database');
  });

  test('11. Gemini API failures are handled gracefully with HTTP 503', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP006' });

    jest
      .spyOn(embeddingService, 'generateEmbedding')
      .mockRejectedValue(new AppError('Gemini embedding service unavailable: quota error', 503));

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'What are the company working hours?' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
  });

  test('12. Unauthorized employees cannot access admin-only FAQ ingestion', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP007' });

    const res = await request(app)
      .post('/api/ai/ingest-faq')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('13. Missing authentication is rejected on protected AI routes', async () => {
    const askRes = await request(app)
      .post('/api/ai/ask')
      .send({ question: 'What is the work-from-home policy?' });
    expect(askRes.status).toBe(401);

    const ingestRes = await request(app).post('/api/ai/ingest-faq').send({});
    expect(ingestRes.status).toBe(401);
  });

  test('14. No relevant document produces a safe fallback response recommending HR', async () => {
    const { token } = await createEmployeeFixture({ employeeId: 'EMP008' });

    jest.spyOn(embeddingService, 'generateEmbedding').mockResolvedValue([0.5, 0.5]);
    jest.spyOn(pineconeService, 'queryVectors').mockResolvedValue([]);
    const llmSpy = jest.spyOn(llmService, 'generateGroundedAnswer');

    const res = await request(app)
      .post('/api/ai/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Does the company provide submarine parking?' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.sources).toEqual([]);
    expect(res.body.confidence).toBe(0);
    expect(res.body.answer.toLowerCase()).toContain('not available');
    expect(res.body.answer.toLowerCase()).toContain('hr');
    expect(llmSpy).not.toHaveBeenCalled();
  });
});
