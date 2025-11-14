import { Hono } from 'hono';
import { PushService } from '../services/push';

const push = new Hono<{ Bindings: Env }>();

// Subscribe to push notifications
push.post('/subscribe', async (c) => {
  try {
    const body = await c.req.json();
    const { userId, subscription } = body;

    if (!userId || !subscription || !subscription.endpoint || !subscription.keys) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const vapidPublicKey = c.env.VAPID_PUBLIC_KEY;
    const vapidPrivateKey = c.env.VAPID_PRIVATE_KEY;

    if (!vapidPublicKey || !vapidPrivateKey) {
      return c.json({ error: 'VAPID keys not configured' }, 500);
    }

    const pushService = new PushService(c.env.DB, vapidPublicKey, vapidPrivateKey);
    const subscriptionId = await pushService.subscribe(userId, subscription);

    return c.json({ success: true, subscriptionId }, 201);
  } catch (error) {
    console.error('Error subscribing to push notifications:', error);
    return c.json({ error: 'Failed to subscribe' }, 500);
  }
});

// Unsubscribe from push notifications
push.post('/unsubscribe', async (c) => {
  try {
    const body = await c.req.json();
    const { endpoint } = body;

    if (!endpoint) {
      return c.json({ error: 'Missing endpoint' }, 400);
    }

    const vapidPublicKey = c.env.VAPID_PUBLIC_KEY || '';
    const vapidPrivateKey = c.env.VAPID_PRIVATE_KEY || '';

    const pushService = new PushService(c.env.DB, vapidPublicKey, vapidPrivateKey);
    const success = await pushService.unsubscribe(endpoint);

    return c.json({ success });
  } catch (error) {
    console.error('Error unsubscribing from push notifications:', error);
    return c.json({ error: 'Failed to unsubscribe' }, 500);
  }
});

// Get user's subscriptions
push.get('/subscriptions', async (c) => {
  try {
    const userId = c.req.query('userId');

    if (!userId) {
      return c.json({ error: 'userId query parameter is required' }, 400);
    }

    const vapidPublicKey = c.env.VAPID_PUBLIC_KEY || '';
    const vapidPrivateKey = c.env.VAPID_PRIVATE_KEY || '';

    const pushService = new PushService(c.env.DB, vapidPublicKey, vapidPrivateKey);
    const subscriptions = await pushService.getUserSubscriptions(userId);

    return c.json({ subscriptions });
  } catch (error) {
    console.error('Error getting subscriptions:', error);
    return c.json({ error: 'Failed to get subscriptions' }, 500);
  }
});

// Get VAPID public key for client
push.get('/vapid-public-key', async (c) => {
  const vapidPublicKey = c.env.VAPID_PUBLIC_KEY;

  if (!vapidPublicKey) {
    return c.json({ error: 'VAPID public key not configured' }, 500);
  }

  return c.json({ publicKey: vapidPublicKey });
});

// Test push notification (for development)
push.post('/test', async (c) => {
  try {
    const body = await c.req.json();
    const { userId, title, message } = body;

    if (!userId) {
      return c.json({ error: 'Missing userId' }, 400);
    }

    const vapidPublicKey = c.env.VAPID_PUBLIC_KEY;
    const vapidPrivateKey = c.env.VAPID_PRIVATE_KEY;

    if (!vapidPublicKey || !vapidPrivateKey) {
      return c.json({ error: 'VAPID keys not configured' }, 500);
    }

    const pushService = new PushService(c.env.DB, vapidPublicKey, vapidPrivateKey);

    // Test with encryption using library
    console.log('[API] Sending encrypted push notification with library');
    await pushService.sendToUser(
      userId,
      title || 'AI OCR Processor',
      message || 'テスト通知です'
    );

    return c.json({ success: true, mode: 'encrypted-library' });
  } catch (error) {
    console.error('Error sending test notification:', error);
    return c.json({ error: 'Failed to send test notification' }, 500);
  }
});

export default push;
