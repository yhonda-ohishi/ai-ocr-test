import { Hono } from 'hono';
import { Logger } from '../utils/logger';

const jobs = new Hono<{ Bindings: Env }>();

// Create a new job
jobs.post('/', async (c) => {
  try {
    const body = await c.req.json();
    const { userId, driveFileIds, folderId, model, fileModels } = body;

    if (!userId || !driveFileIds || !folderId) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    // Get JobManager Durable Object
    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    // Create files array
    const files = driveFileIds.map((fileId: string) => ({
      driveFileId: fileId,
      name: '', // Will be filled when fetching from Drive
      mimeType: '',
      size: 0,
      model: fileModels?.[fileId] || model,
    }));

    // Create job
    const jobId = await stub.createJob(userId, files, model);

    // Log job creation
    const logger = new Logger(c.env.DB, userId, jobId);
    await logger.info('Job created', {
      filesCount: files.length,
      model: model || 'default',
    });

    return c.json({ jobId }, 201);
  } catch (error) {
    console.error('Error creating job:', error);
    return c.json({ error: 'Failed to create job' }, 500);
  }
});

// Get job by ID
jobs.get('/:jobId', async (c) => {
  try {
    const { jobId } = c.param();
    const userId = c.req.query('userId');

    if (!userId) {
      return c.json({ error: 'userId query parameter is required' }, 400);
    }

    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    const job = await stub.getJob(jobId);

    if (!job) {
      return c.json({ error: 'Job not found' }, 404);
    }

    return c.json(job);
  } catch (error) {
    console.error('Error getting job:', error);
    return c.json({ error: 'Failed to get job' }, 500);
  }
});

// List jobs for a user
jobs.get('/', async (c) => {
  try {
    const userId = c.req.query('userId');

    if (!userId) {
      return c.json({ error: 'userId query parameter is required' }, 400);
    }

    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    const jobsList = await stub.listJobs(userId);

    return c.json({
      jobs: jobsList,
      total: jobsList.length,
    });
  } catch (error) {
    console.error('Error listing jobs:', error);
    return c.json({ error: 'Failed to list jobs' }, 500);
  }
});

// Update job status
jobs.patch('/:jobId/status', async (c) => {
  try {
    const { jobId } = c.param();
    const body = await c.req.json();
    const { userId, status, error } = body;

    if (!userId || !status) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    await stub.updateJobStatus(jobId, status, error);

    // Log status update
    const logger = new Logger(c.env.DB, userId, jobId);
    await logger.info(`Job status updated to ${status}`, { error });

    return c.json({ success: true });
  } catch (error) {
    console.error('Error updating job status:', error);
    return c.json({ error: 'Failed to update job status' }, 500);
  }
});

// Update job progress
jobs.patch('/:jobId/progress', async (c) => {
  try {
    const { jobId } = c.param();
    const body = await c.req.json();
    const { userId, processed, current } = body;

    if (!userId || processed === undefined) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    await stub.updateProgress(jobId, processed, current);

    return c.json({ success: true });
  } catch (error) {
    console.error('Error updating job progress:', error);
    return c.json({ error: 'Failed to update job progress' }, 500);
  }
});

// Add result to job
jobs.post('/:jobId/results', async (c) => {
  try {
    const { jobId } = c.param();
    const body = await c.req.json();
    const { userId, result } = body;

    if (!userId || !result) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    await stub.addResult(jobId, result);

    // Log result added
    const logger = new Logger(c.env.DB, userId, jobId);
    await logger.info('Result added', {
      fileName: result.fileName,
      processingTime: result.processingTime,
    });

    return c.json({ success: true });
  } catch (error) {
    console.error('Error adding result:', error);
    return c.json({ error: 'Failed to add result' }, 500);
  }
});

export default jobs;
