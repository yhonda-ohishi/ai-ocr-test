// Web Push Notification Service

export interface PushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  data?: {
    jobId?: string;
    url?: string;
    action?: 'job_start' | 'progress' | 'complete' | 'error';
    [key: string]: any;
  };
}

export class PushService {
  constructor(
    private db: D1Database,
    private vapidPublicKey: string,
    private vapidPrivateKey: string
  ) {}

  /**
   * Subscribe user to push notifications
   */
  async subscribe(userId: string, subscription: PushSubscription): Promise<string> {
    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);

    await this.db
      .prepare(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh_key, auth_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           p256dh_key = excluded.p256dh_key,
           auth_key = excluded.auth_key`
      )
      .bind(id, userId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth, now)
      .run();

    return id;
  }

  /**
   * Unsubscribe user from push notifications
   */
  async unsubscribe(endpoint: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
      .bind(endpoint)
      .run();

    return (result.meta.changes || 0) > 0;
  }

  /**
   * Get all subscriptions for a user
   */
  async getUserSubscriptions(userId: string): Promise<PushSubscription[]> {
    const result = await this.db
      .prepare('SELECT endpoint, p256dh_key, auth_key FROM push_subscriptions WHERE user_id = ?')
      .bind(userId)
      .all();

    return (result.results || []).map((row: any) => ({
      endpoint: row.endpoint,
      keys: {
        p256dh: row.p256dh_key,
        auth: row.auth_key,
      },
    }));
  }

  /**
   * Send push notification to user
   */
  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    const subscriptions = await this.getUserSubscriptions(userId);

    await Promise.all(
      subscriptions.map((subscription) => this.sendNotification(subscription, payload))
    );
  }

  /**
   * Send push notification to a specific subscription
   */
  async sendNotification(subscription: PushSubscription, payload: PushPayload): Promise<void> {
    try {
      // Create VAPID headers
      const vapidHeaders = await this.createVapidHeaders(subscription.endpoint);

      // Encrypt payload
      const encryptedPayload = await this.encryptPayload(
        subscription,
        JSON.stringify(payload)
      );

      // Send push notification
      const response = await fetch(subscription.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          TTL: '86400',
          ...vapidHeaders,
        },
        body: encryptedPayload,
      });

      if (!response.ok) {
        // If subscription is no longer valid, remove it
        if (response.status === 404 || response.status === 410) {
          await this.unsubscribe(subscription.endpoint);
        }
        throw new Error(`Push failed: ${response.status} ${response.statusText}`);
      }
    } catch (error) {
      console.error('Failed to send push notification:', error);
      throw error;
    }
  }

  /**
   * Create VAPID authentication headers
   */
  private async createVapidHeaders(endpoint: string): Promise<Record<string, string>> {
    const url = new URL(endpoint);
    const audience = `${url.protocol}//${url.host}`;

    // Create JWT for VAPID
    const header = {
      typ: 'JWT',
      alg: 'ES256',
    };

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      aud: audience,
      exp: now + 43200, // 12 hours
      sub: 'mailto:your-email@example.com', // Replace with your email
    };

    // For production, you would sign this JWT with the VAPID private key
    // This is a simplified implementation
    const jwt = `${this.base64UrlEncode(JSON.stringify(header))}.${this.base64UrlEncode(
      JSON.stringify(payload)
    )}.signature`;

    return {
      Authorization: `vapid t=${jwt}, k=${this.vapidPublicKey}`,
    };
  }

  /**
   * Encrypt payload for push notification
   * Note: This is a simplified implementation
   * For production, use a proper Web Push library
   */
  private async encryptPayload(
    subscription: PushSubscription,
    payload: string
  ): Promise<ArrayBuffer> {
    // In a real implementation, you would use the Web Crypto API to encrypt the payload
    // using the subscription's p256dh and auth keys
    // For now, we'll return the payload as-is (unencrypted)
    // This should be replaced with proper encryption in production

    return new TextEncoder().encode(payload).buffer;
  }

  /**
   * Base64 URL encode
   */
  private base64UrlEncode(str: string): string {
    const base64 = btoa(str);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  }

  /**
   * Send job started notification
   */
  async notifyJobStarted(userId: string, jobId: string, filesCount: number): Promise<void> {
    await this.sendToUser(userId, {
      title: '処理を開始しました',
      body: `${filesCount}ファイルの処理を開始しました`,
      icon: '/icon-192x192.png',
      badge: '/badge-72x72.png',
      data: {
        jobId,
        url: `/jobs/${jobId}`,
        action: 'job_start',
      },
    });
  }

  /**
   * Send job progress notification
   */
  async notifyJobProgress(
    userId: string,
    jobId: string,
    processed: number,
    total: number,
    currentFile?: string
  ): Promise<void> {
    await this.sendToUser(userId, {
      title: '処理中',
      body: currentFile
        ? `${processed}/${total} ${currentFile}を処理中...`
        : `${processed}/${total} ファイルの処理が完了`,
      icon: '/icon-192x192.png',
      badge: '/badge-72x72.png',
      data: {
        jobId,
        url: `/jobs/${jobId}`,
        action: 'progress',
      },
    });
  }

  /**
   * Send job completed notification
   */
  async notifyJobCompleted(
    userId: string,
    jobId: string,
    successCount: number,
    errorCount: number
  ): Promise<void> {
    const hasErrors = errorCount > 0;
    await this.sendToUser(userId, {
      title: hasErrors ? '処理が完了しました（一部エラー）' : 'すべての処理が完了しました',
      body: hasErrors
        ? `成功: ${successCount}件、エラー: ${errorCount}件`
        : `${successCount}件のファイルを処理しました`,
      icon: '/icon-192x192.png',
      badge: '/badge-72x72.png',
      data: {
        jobId,
        url: `/jobs/${jobId}`,
        action: 'complete',
      },
    });
  }

  /**
   * Send job error notification
   */
  async notifyJobError(userId: string, jobId: string, error: string): Promise<void> {
    await this.sendToUser(userId, {
      title: 'エラーが発生しました',
      body: error,
      icon: '/icon-192x192.png',
      badge: '/badge-72x72.png',
      data: {
        jobId,
        url: `/jobs/${jobId}`,
        action: 'error',
      },
    });
  }
}
