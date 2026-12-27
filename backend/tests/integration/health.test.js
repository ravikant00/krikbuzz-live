import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadEnv } from '../../src/config/env.js';

describe('Phase 1 — Health endpoint & Express setup', () => {
  const app = createApp({ allowedOrigins: ['https://krikbuzz.vercel.app'] });

  it('GET / returns HTTP 200 status payload', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      service: 'krikbuzz-live-api',
      health: '/api/health',
    });
  });

  it('GET /api/health returns HTTP 200 with exact {"status":"ok"}', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('sets security headers, trust proxy=1, and hides x-powered-by', async () => {
    expect(app.get('trust proxy')).toBe(1);
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('handles X-Forwarded-For cleanly without express-rate-limit validation errors', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await request(app)
        .post('/api/matches/demo/ask')
        .set('X-Forwarded-For', '203.0.113.10')
        .send({ question: 'x' });
      expect(res.status).toBe(400);
      const loggedText = errSpy.mock.calls.flat().map(String).join(' ');
      expect(loggedText).not.toContain('ERR_ERL_UNEXPECTED_X_FORWARDED_FOR');
    } finally {
      errSpy.mockRestore();
    }
  });

  it('normalizes trailing slashes in CLIENT_URL for CORS matching', async () => {
    const envCfg = loadEnv({
      CLIENT_URL: 'https://krikbuzz.vercel.app/, https://custom.example.com///',
    });
    expect(envCfg.allowedOrigins).toEqual([
      'https://krikbuzz.vercel.app',
      'https://custom.example.com',
    ]);

    const allowedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://krikbuzz.vercel.app');
    expect(allowedRes.headers['access-control-allow-origin']).toBe('https://krikbuzz.vercel.app');

    const blockedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error', 'Route not found');
  });
});
