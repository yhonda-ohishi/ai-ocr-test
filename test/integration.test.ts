// Integration Tests for AI OCR Processor
// Run with: npm test

import { describe, it, expect } from 'vitest';

const API_BASE = process.env.TEST_API_BASE || 'http://localhost:8787';

describe('Health Checks', () => {
  it('should return basic health status', async () => {
    const response = await fetch(`${API_BASE}/api/health`);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toHaveProperty('status', 'ok');
    expect(data).toHaveProperty('timestamp');
  });

  it('should return detailed health status', async () => {
    const response = await fetch(`${API_BASE}/api/health/detailed`);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toHaveProperty('status');
    expect(data).toHaveProperty('environment');
    expect(data).toHaveProperty('validation');
    expect(data).toHaveProperty('services');
  });
});

describe('Gemini Models API', () => {
  it('should fetch available models', async () => {
    const response = await fetch(`${API_BASE}/api/gemini/models`);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toHaveProperty('models');
    expect(Array.isArray(data.models)).toBe(true);
  });
});

describe('Push Notifications API', () => {
  it('should return VAPID public key', async () => {
    const response = await fetch(`${API_BASE}/api/push/vapid-public-key`);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toHaveProperty('publicKey');
  });
});

describe('Error Handling', () => {
  it('should return 404 for unknown routes', async () => {
    const response = await fetch(`${API_BASE}/api/unknown-route`);
    expect(response.status).toBe(404);
  });

  it('should return 400 for missing required fields in job creation', async () => {
    const response = await fetch(`${API_BASE}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(400);
  });
});

describe('CORS', () => {
  it('should include CORS headers', async () => {
    const response = await fetch(`${API_BASE}/api/health`, {
      method: 'OPTIONS',
    });

    expect(response.headers.has('Access-Control-Allow-Origin')).toBe(true);
  });
});
