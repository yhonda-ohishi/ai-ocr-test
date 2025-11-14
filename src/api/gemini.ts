import { Hono } from 'hono';
import { GeminiService } from '../services/gemini';

const gemini = new Hono<{ Bindings: Env }>();

// Get available Gemini models
gemini.get('/models', async (c) => {
  try {
    const apiKey = c.env.GOOGLE_GEMINI_API_KEY || c.req.header('X-Gemini-API-Key');

    if (!apiKey) {
      return c.json({ error: 'Gemini API key not configured' }, 401);
    }

    const service = new GeminiService(apiKey);
    const models = await service.listModels();

    return c.json({ models });
  } catch (error) {
    console.error('Error fetching models:', error);
    return c.json({ error: 'Failed to fetch models' }, 500);
  }
});

export default gemini;
