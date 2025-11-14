import { Hono } from 'hono';
import { DriveService } from '../services/drive';

const drive = new Hono<{ Bindings: Env }>();

// Helper to get access token from request
async function getAccessToken(c: any): Promise<string | null> {
  const userId = c.req.header('X-User-Id');
  if (!userId) {
    return null;
  }

  const result = await c.env.DB.prepare(
    'SELECT access_token, expires_at FROM user_tokens WHERE user_id = ?'
  )
    .bind(userId)
    .first();

  if (!result) {
    return null;
  }

  // Check if token is expired
  if (result.expires_at < Date.now() / 1000) {
    return null;
  }

  return result.access_token as string;
}

// List files in a folder
drive.get('/files', async (c) => {
  try {
    const folderId = c.req.query('folderId');

    if (!folderId) {
      return c.json({ error: 'folderId query parameter is required' }, 400);
    }

    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const service = new DriveService(accessToken);
    const files = await service.listFiles(folderId);

    return c.json({ files });
  } catch (error) {
    console.error('Error listing files:', error);
    return c.json({ error: 'Failed to list files' }, 500);
  }
});

// Get file metadata
drive.get('/files/:fileId', async (c) => {
  try {
    const { fileId } = c.param();

    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const service = new DriveService(accessToken);
    const metadata = await service.getFileMetadata(fileId);

    return c.json(metadata);
  } catch (error) {
    console.error('Error getting file metadata:', error);
    return c.json({ error: 'Failed to get file metadata' }, 500);
  }
});

// Create folder
drive.post('/folders', async (c) => {
  try {
    const body = await c.req.json();
    const { name, parentId } = body;

    if (!name || !parentId) {
      return c.json({ error: 'Missing required fields: name, parentId' }, 400);
    }

    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const service = new DriveService(accessToken);
    const folderId = await service.createFolder(name, parentId);

    return c.json({ folderId }, 201);
  } catch (error) {
    console.error('Error creating folder:', error);
    return c.json({ error: 'Failed to create folder' }, 500);
  }
});

// Create timestamped output folder
drive.post('/folders/timestamped', async (c) => {
  try {
    const body = await c.req.json();
    const { parentId } = body;

    if (!parentId) {
      return c.json({ error: 'Missing required field: parentId' }, 400);
    }

    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const service = new DriveService(accessToken);
    const folderId = await service.createTimestampedFolder(parentId);

    return c.json({ folderId }, 201);
  } catch (error) {
    console.error('Error creating timestamped folder:', error);
    return c.json({ error: 'Failed to create timestamped folder' }, 500);
  }
});

export default drive;
