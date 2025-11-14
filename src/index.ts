import { Hono } from 'hono';
import { Logger } from './utils/logger';
import { EnvValidator } from './utils/env-validator';
import { cors, securityHeaders, rateLimit } from './middleware/security';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import jobs from './api/jobs';
import gemini from './api/gemini';
import auth from './api/auth';
import drive from './api/drive';
import process from './api/process';
import push from './api/push';

// Export JobManager Durable Object
export { JobManager } from './durable-objects/JobManager';

const app = new Hono<{ Bindings: Env }>();

// Apply global middleware
app.use('*', cors());
app.use('*', securityHeaders());
app.use('/api/*', rateLimit(100, 60000)); // 100 requests per minute

// Error handlers
app.onError(errorHandler);
app.notFound(notFoundHandler);

// Health check endpoint
app.get('/', (c) => {
  return c.json({
    name: 'AI OCR Processor',
    version: '1.0.0',
    status: 'running',
    environment: c.env.ENVIRONMENT,
  });
});

app.get('/api/health', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Detailed health check with environment validation
app.get('/api/health/detailed', (c) => {
  const validation = EnvValidator.validate(c.env);

  return c.json({
    status: validation.valid ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    environment: c.env.ENVIRONMENT,
    validation: {
      valid: validation.valid,
      missing: validation.missing,
      warnings: validation.warnings,
    },
    services: {
      database: !!c.env.DB,
      durableObjects: !!c.env.JOB_MANAGER,
      oauth: !!(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET),
      gemini: !!c.env.GOOGLE_GEMINI_API_KEY,
      push: !!(c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY),
    },
  });
});

// Mount API routes
app.route('/api/jobs', jobs);
app.route('/api/gemini', gemini);
app.route('/api/auth', auth);
app.route('/api/drive', drive);
app.route('/api/process', process);
app.route('/api/push', push);

// Logs API
app.get('/api/logs', async (c) => {
  const { userId, jobId, level, limit, offset } = c.req.query();

  const result = await Logger.getLogs(c.env.DB, {
    userId,
    jobId,
    level: level as any,
    limit: limit ? parseInt(limit) : undefined,
    offset: offset ? parseInt(offset) : undefined,
  });

  return c.json(result);
});

// Log cleanup endpoint (for maintenance)
app.post('/api/logs/cleanup', async (c) => {
  try {
    const body = await c.req.json();
    const { daysToKeep } = body;

    const days = daysToKeep ? parseInt(daysToKeep) : 30;
    const deletedCount = await Logger.deleteOldLogs(c.env.DB, days);

    return c.json({
      success: true,
      deletedCount,
      daysKept: days,
    });
  } catch (error) {
    console.error('Error cleaning up logs:', error);
    return c.json({ error: 'Failed to cleanup logs' }, 500);
  }
});

// Scheduled handler for automatic log cleanup
const scheduled: ExportedHandlerScheduledHandler<Env> = async (_event, env, _ctx) => {
  console.log('[Cron] Running scheduled log cleanup');

  try {
    const deletedCount = await Logger.deleteOldLogs(env.DB, 30);
    console.log(`[Cron] Deleted ${deletedCount} old log entries`);
  } catch (error) {
    console.error('[Cron] Log cleanup failed:', error);
  }
};

export default {
  fetch: app.fetch,
  scheduled,
};
