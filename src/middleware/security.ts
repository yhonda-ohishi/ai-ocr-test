// Security Middleware

import { Context, Next } from 'hono';

/**
 * CORS middleware
 */
export const cors = () => {
  return async (c: Context, next: Next) => {
    const origin = c.req.header('Origin') || '*';

    // Set CORS headers
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-User-Id, X-Gemini-API-Key, Cookie');
    c.header('Access-Control-Max-Age', '86400');

    // Handle preflight requests
    if (c.req.method === 'OPTIONS') {
      return c.text('', 204);
    }

    await next();
  };
};

/**
 * Security headers middleware
 */
export const securityHeaders = () => {
  return async (c: Context, next: Next) => {
    await next();

    // Security headers
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('X-XSS-Protection', '1; mode=block');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://generativelanguage.googleapis.com https://www.googleapis.com https://accounts.google.com; frame-src https://accounts.google.com https://docs.google.com"
    );
    c.header(
      'Permissions-Policy',
      'geolocation=(), microphone=(), camera=(), payment=()'
    );
  };
};

/**
 * Rate limiting middleware (simple in-memory implementation)
 */
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

export const rateLimit = (maxRequests: number = 100, windowMs: number = 60000) => {
  return async (c: Context, next: Next) => {
    const clientId = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
    const now = Date.now();

    const record = rateLimitStore.get(clientId);

    if (record) {
      if (now > record.resetTime) {
        // Reset window
        rateLimitStore.set(clientId, { count: 1, resetTime: now + windowMs });
      } else if (record.count >= maxRequests) {
        // Rate limit exceeded
        c.header('X-RateLimit-Limit', String(maxRequests));
        c.header('X-RateLimit-Remaining', '0');
        c.header('X-RateLimit-Reset', String(record.resetTime));
        return c.json({ error: 'Too many requests' }, 429);
      } else {
        // Increment count
        record.count++;
        c.header('X-RateLimit-Limit', String(maxRequests));
        c.header('X-RateLimit-Remaining', String(maxRequests - record.count));
        c.header('X-RateLimit-Reset', String(record.resetTime));
      }
    } else {
      // First request
      rateLimitStore.set(clientId, { count: 1, resetTime: now + windowMs });
      c.header('X-RateLimit-Limit', String(maxRequests));
      c.header('X-RateLimit-Remaining', String(maxRequests - 1));
      c.header('X-RateLimit-Reset', String(now + windowMs));
    }

    await next();
  };
};

/**
 * Request validation middleware
 */
export const validateRequest = () => {
  return async (c: Context, next: Next) => {
    // Validate Content-Type for POST/PUT/PATCH requests
    if (['POST', 'PUT', 'PATCH'].includes(c.req.method)) {
      const contentType = c.req.header('Content-Type');
      if (!contentType || !contentType.includes('application/json')) {
        return c.json({ error: 'Content-Type must be application/json' }, 400);
      }
    }

    await next();
  };
};
