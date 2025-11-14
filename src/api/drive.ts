import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { DriveService } from '../services/drive';

const drive = new Hono<{ Bindings: Env }>();

// Helper to get access token from request
async function getAccessToken(c: any): Promise<string | null> {
  // Try from header first
  let userId = c.req.header('X-User-Id');

  // Try from cookie
  if (!userId) {
    userId = getCookie(c, 'user_id');
  }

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

// Get access token for picker
drive.get('/access-token', async (c) => {
  try {
    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    return c.json({ accessToken });
  } catch (error) {
    console.error('Error getting access token:', error);
    return c.json({ error: 'Failed to get access token' }, 500);
  }
});

// Get configuration (client ID)
drive.get('/config', async (c) => {
  return c.json({
    clientId: c.env.GOOGLE_CLIENT_ID,
  });
});

// Get folder info (name)
drive.get('/folder/:folderId', async (c) => {
  try {
    const { folderId } = c.req.param();

    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const service = new DriveService(accessToken);
    const metadata = await service.getFileMetadata(folderId);

    return c.json({
      id: metadata.id,
      name: metadata.name,
    });
  } catch (error) {
    console.error('Error getting folder info:', error);
    return c.json({ error: 'Failed to get folder info' }, 500);
  }
});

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

// Download file content
drive.get('/files/:fileId/content', async (c) => {
  try {
    const { fileId } = c.req.param();

    const accessToken = await getAccessToken(c);
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const service = new DriveService(accessToken);
    const content = await service.downloadFile(fileId);

    // Convert ArrayBuffer to text
    const text = new TextDecoder('utf-8').decode(content);

    return c.json({ content: text });
  } catch (error) {
    console.error('Error downloading file content:', error);
    return c.json({ error: 'Failed to download file content' }, 500);
  }
});

// Get file metadata
drive.get('/files/:fileId', async (c) => {
  try {
    const { fileId } = c.req.param();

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
