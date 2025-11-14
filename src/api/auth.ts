import { Hono } from 'hono';
import { setCookie, getCookie } from 'hono/cookie';

const auth = new Hono<{ Bindings: Env }>();

// Google OAuth response types
interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

interface GoogleUserInfo {
  id: string;
  email: string;
  verified_email: boolean;
  name: string;
  given_name: string;
  family_name: string;
  picture: string;
  locale: string;
}

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
].join(' ');

// Start OAuth flow
auth.get('/google', async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;

  if (!clientId) {
    return c.json({ error: 'Google OAuth not configured' }, 500);
  }

  // Generate state for CSRF protection
  const state = crypto.randomUUID();
  setCookie(c, 'oauth_state', state, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    maxAge: 600, // 10 minutes
  });

  const redirectUri = new URL('/api/auth/callback', c.req.url).toString();

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');

  return c.redirect(authUrl.toString());
});

// OAuth callback
auth.get('/callback', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state');
  const savedState = getCookie(c, 'oauth_state');

  // Verify state
  if (!state || !savedState || state !== savedState) {
    return c.json({ error: 'Invalid state parameter' }, 400);
  }

  if (!code) {
    return c.json({ error: 'Authorization code not provided' }, 400);
  }

  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return c.json({ error: 'Google OAuth not configured' }, 500);
  }

  try {
    const redirectUri = new URL('/api/auth/callback', c.req.url).toString();

    // Exchange code for tokens
    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResponse.ok) {
      const error = await tokenResponse.text();
      console.error('Token exchange failed:', error);
      return c.json({ error: 'Failed to exchange authorization code' }, 500);
    }

    const tokens = await tokenResponse.json() as GoogleTokenResponse;
    const { access_token, refresh_token, expires_in } = tokens;

    // Get user info
    const userInfoResponse = await fetch(GOOGLE_USERINFO_URL, {
      headers: {
        Authorization: `Bearer ${access_token}`,
      },
    });

    if (!userInfoResponse.ok) {
      return c.json({ error: 'Failed to fetch user info' }, 500);
    }

    const userInfo = await userInfoResponse.json() as GoogleUserInfo;

    // Store tokens in D1 (encrypted in production)
    const userId = userInfo.id;
    const expiresAt = Math.floor(Date.now() / 1000) + expires_in;

    await c.env.DB.prepare(
      'INSERT OR REPLACE INTO user_tokens (user_id, access_token, refresh_token, expires_at) VALUES (?, ?, ?, ?)'
    )
      .bind(userId, access_token, refresh_token || null, expiresAt)
      .run();

    // Set session cookie
    setCookie(c, 'session_token', access_token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      maxAge: expires_in,
    });

    setCookie(c, 'user_id', userId, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      maxAge: expires_in,
    });

    // Redirect to frontend with userId
    return c.redirect(`/?userId=${userId}&auth=success`);
  } catch (error) {
    console.error('OAuth error:', error);
    return c.json({ error: 'Authentication failed' }, 500);
  }
});

// Refresh token
auth.post('/refresh', async (c) => {
  const userId = getCookie(c, 'user_id');

  if (!userId) {
    return c.json({ error: 'Not authenticated' }, 401);
  }

  try {
    // Get refresh token from D1
    const result = await c.env.DB.prepare(
      'SELECT refresh_token FROM user_tokens WHERE user_id = ?'
    )
      .bind(userId)
      .first<{ refresh_token: string }>();

    if (!result || !result.refresh_token) {
      return c.json({ error: 'No refresh token available' }, 401);
    }

    const clientId = c.env.GOOGLE_CLIENT_ID;
    const clientSecret = c.env.GOOGLE_CLIENT_SECRET;

    // Refresh access token
    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        refresh_token: result.refresh_token,
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
      }),
    });

    if (!tokenResponse.ok) {
      return c.json({ error: 'Failed to refresh token' }, 500);
    }

    const tokens = await tokenResponse.json() as GoogleTokenResponse;
    const { access_token, expires_in } = tokens;
    const expiresAt = Math.floor(Date.now() / 1000) + expires_in;

    // Update tokens in D1
    await c.env.DB.prepare(
      'UPDATE user_tokens SET access_token = ?, expires_at = ? WHERE user_id = ?'
    )
      .bind(access_token, expiresAt, userId)
      .run();

    // Update session cookie
    setCookie(c, 'session_token', access_token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      maxAge: expires_in,
    });

    return c.json({ success: true });
  } catch (error) {
    console.error('Token refresh error:', error);
    return c.json({ error: 'Failed to refresh token' }, 500);
  }
});

// Logout
auth.post('/logout', async (c) => {
  const userId = getCookie(c, 'user_id');

  if (userId) {
    // Optionally revoke tokens
    await c.env.DB.prepare('DELETE FROM user_tokens WHERE user_id = ?').bind(userId).run();
  }

  // Clear cookies
  setCookie(c, 'session_token', '', { maxAge: 0 });
  setCookie(c, 'user_id', '', { maxAge: 0 });

  return c.json({ success: true });
});

// Get current user
auth.get('/me', async (c) => {
  const accessToken = getCookie(c, 'session_token');

  if (!accessToken) {
    return c.json({ error: 'Not authenticated' }, 401);
  }

  try {
    const userInfoResponse = await fetch(GOOGLE_USERINFO_URL, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!userInfoResponse.ok) {
      return c.json({ error: 'Invalid or expired token' }, 401);
    }

    const userInfo = await userInfoResponse.json() as GoogleUserInfo;
    return c.json(userInfo);
  } catch (error) {
    console.error('Failed to get user info:', error);
    return c.json({ error: 'Failed to get user info' }, 500);
  }
});

export default auth;
