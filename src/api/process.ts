import { Hono } from 'hono';
import { JobProcessor } from '../services/processor';
import { PushService } from '../services/push';

const process = new Hono<{ Bindings: Env }>();

// Helper to get access token from DB
async function getAccessToken(c: any, userId: string): Promise<string | null> {
  const result = await c.env.DB.prepare(
    'SELECT access_token, expires_at FROM user_tokens WHERE user_id = ?'
  )
    .bind(userId)
    .first();

  if (!result) {
    return null;
  }

  interface TokenResult {
    access_token: string;
    expires_at: number;
  }

  const tokenData = result as TokenResult;

  // Check if token is expired
  if (tokenData.expires_at < Date.now() / 1000) {
    return null;
  }

  return tokenData.access_token;
}

// Start processing a job
process.post('/start/:jobId', async (c) => {
  try {
    const { jobId } = c.req.param();
    const body = await c.req.json();
    const { userId, folderId } = body;

    if (!userId || !folderId) {
      return c.json({ error: 'Missing required fields: userId, folderId' }, 400);
    }

    // Get access token
    const accessToken = await getAccessToken(c, userId);
    if (!accessToken) {
      return c.json({ error: 'User not authenticated. Please login with Google.' }, 401);
    }

    // Get Gemini API key
    const geminiApiKey = c.env.GOOGLE_GEMINI_API_KEY;
    if (!geminiApiKey) {
      return c.json({ error: 'Gemini API key not configured' }, 500);
    }

    // Get JobManager
    const id = c.env.JOB_MANAGER.idFromName(userId);
    const stub = c.env.JOB_MANAGER.get(id);

    // Get job details
    const job = await stub.getJob(jobId);
    if (!job) {
      return c.json({ error: 'Job not found' }, 404);
    }

    if (job.status !== 'pending') {
      return c.json({ error: 'Job is not in pending status' }, 400);
    }

    // Update job status to processing
    await stub.updateJobStatus(jobId, 'processing');

    // Create processor
    const processor = new JobProcessor({
      env: c.env,
      userId,
      jobId,
      accessToken,
      geminiApiKey,
    });

    // Fetch file metadata if not already present
    let files = job.files;
    if (files.some((f: any) => !f.name)) {
      const fileIds = files.map((f: any) => f.driveFileId);
      files = await processor.fetchFileMetadata(fileIds);

      // Update files in job with metadata
      for (const file of files) {
        const jobFile = job.files.find((f: any) => f.driveFileId === file.driveFileId);
        if (jobFile && jobFile.model) {
          file.model = jobFile.model;
        }
      }
    }

    // Initialize push service
    const pushService =
      c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY
        ? new PushService(c.env.DB, c.env.VAPID_PUBLIC_KEY, c.env.VAPID_PRIVATE_KEY)
        : null;

    // Send job started notification
    if (pushService) {
      await pushService.notifyJobStarted(userId, jobId, files.length).catch(console.error);
    }

    // Process job in the background
    c.executionCtx.waitUntil(
      (async () => {
        try {
          const results = await processor.processJob(
            files,
            folderId,
            job.model,
            job.config,
            async (processed, current) => {
              await stub.updateProgress(jobId, processed, current);
              // Send progress notification
              if (pushService && processed > 0 && processed % 5 === 0) {
                await pushService
                  .notifyJobProgress(userId, jobId, processed, files.length, current)
                  .catch(console.error);
              }
            },
            async (result) => {
              // Update statistics after each file
              if (result.tokens) {
                await stub.updateStatistics(jobId, result.tokens, result.processingTime);
              }
            }
          );

          // Add results to job
          for (const result of results) {
            await stub.addResult(jobId, result);
          }

          // Update job status
          const hasErrors = results.some((r) => r.status === 'error');
          const successCount = results.filter((r) => r.status === 'success').length;
          const errorCount = results.filter((r) => r.status === 'error').length;

          await stub.updateJobStatus(jobId, hasErrors ? 'completed_with_errors' : 'completed');

          // Send completion notification
          if (pushService) {
            await pushService
              .notifyJobCompleted(userId, jobId, successCount, errorCount)
              .catch(console.error);
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          await stub.updateJobStatus(jobId, 'failed', errorMessage);

          // Send error notification
          if (pushService) {
            await pushService.notifyJobError(userId, jobId, errorMessage).catch(console.error);
          }
        }
      })()
    );

    return c.json({
      success: true,
      message: 'Job processing started',
      jobId,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : '';
    console.error('Error starting job processing:', errorMessage, errorStack);
    return c.json({
      error: 'Failed to start job processing',
      message: errorMessage,
      details: c.env.ENVIRONMENT === 'development' ? errorStack : undefined,
    }, 500);
  }
});

export default process;
