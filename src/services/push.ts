// Web Push Notification Service with full VAPID and encryption support
import { buildPushPayload } from '@block65/webcrypto-web-push';
import type { PushSubscription as LibPushSubscription } from '@block65/webcrypto-web-push';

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
  async sendToUser(userId: string, title: string, body: string): Promise<void> {
    const subscriptions = await this.getUserSubscriptions(userId);
    console.log(`[PushService] Sending to ${subscriptions.length} subscriptions for user ${userId}`);

    await Promise.all(
      subscriptions.map((subscription) => this.sendNotification(subscription, title, body))
    );

    console.log(`[PushService] Finished sending to all subscriptions`);
  }

  /**
   * Send push notification to user without encryption (for testing)
   */
  async sendToUserNoEncryption(userId: string): Promise<void> {
    const subscriptions = await this.getUserSubscriptions(userId);
    console.log(`[PushService] Sending NO-ENCRYPTION test to ${subscriptions.length} subscriptions for user ${userId}`);

    await Promise.all(
      subscriptions.map((subscription) => this.sendNotificationNoEncryption(subscription))
    );

    console.log(`[PushService] Finished sending to all subscriptions`);
  }

  /**
   * Send push notification without encryption (for testing)
   */
  async sendNotificationNoEncryption(subscription: PushSubscription): Promise<void> {
    console.log(`[PushService] Sending NO-ENCRYPTION test to endpoint: ${subscription.endpoint.substring(0, 50)}...`);
    try {
      // Create VAPID headers with proper JWT signing
      const vapidHeaders = await this.createVapidHeaders(subscription.endpoint);

      // Send push notification WITHOUT body (triggers default notification)
      const response = await fetch(subscription.endpoint, {
        method: 'POST',
        headers: {
          TTL: '86400',
          ...vapidHeaders,
        },
      });

      console.log(`[PushService] Push response status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        // If subscription is no longer valid, remove it
        if (response.status === 404 || response.status === 410) {
          console.log(`Removing invalid subscription: ${subscription.endpoint}`);
          await this.unsubscribe(subscription.endpoint);
          return;
        }
        const errorText = await response.text();
        throw new Error(`Push failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      console.log(`[PushService] Push notification sent successfully (no encryption)`);
    } catch (error) {
      console.error('Failed to send push notification:', error);
      throw error;
    }
  }

  /**
   * Send push notification to a specific subscription
   */
  async sendNotification(subscription: PushSubscription, title: string, body: string): Promise<void> {
    console.log(`[PushService] Sending to endpoint: ${subscription.endpoint.substring(0, 50)}...`);
    try {
      // Convert subscription to library format
      const libSubscription: LibPushSubscription = {
        endpoint: subscription.endpoint,
        expirationTime: null,
        keys: {
          auth: subscription.keys.auth,
          p256dh: subscription.keys.p256dh,
        },
      };

      // Build push payload with encryption using library
      const pushPayload = await buildPushPayload(
        {
          data: { title, body },
          options: { ttl: 86400 },
        },
        libSubscription,
        {
          subject: 'mailto:your-email@example.com',
          publicKey: this.vapidPublicKey,
          privateKey: this.vapidPrivateKey,
        }
      );

      console.log(`[PushService] Sending encrypted push with library`);

      // Send push notification
      const response = await fetch(subscription.endpoint, {
        method: pushPayload.method,
        headers: pushPayload.headers,
        body: pushPayload.body,
      });

      console.log(`[PushService] Push response status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        // If subscription is no longer valid, remove it
        if (response.status === 404 || response.status === 410) {
          console.log(`Removing invalid subscription: ${subscription.endpoint}`);
          await this.unsubscribe(subscription.endpoint);
          return;
        }
        const errorText = await response.text();
        throw new Error(`Push failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      console.log(`[PushService] Push notification sent successfully`);
    } catch (error) {
      console.error('Failed to send push notification:', error);
      throw error;
    }
  }

  /**
   * Create VAPID authentication headers with proper ES256 JWT signing
   */
  private async createVapidHeaders(endpoint: string): Promise<Record<string, string>> {
    const url = new URL(endpoint);
    const audience = `${url.protocol}//${url.host}`;

    // JWT header
    const header = {
      typ: 'JWT',
      alg: 'ES256',
    };

    // JWT payload
    const now = Math.floor(Date.now() / 1000);
    const jwtPayload = {
      aud: audience,
      exp: now + 43200, // 12 hours
      sub: 'mailto:noreply@ai-ocr.workers.dev',
    };

    // Encode header and payload
    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedPayload = this.base64UrlEncode(JSON.stringify(jwtPayload));
    const unsignedToken = `${encodedHeader}.${encodedPayload}`;

    // Import VAPID private key with public key coordinates
    const privateKeyBytes = this.urlBase64ToUint8Array(this.vapidPrivateKey);
    const publicKeyBytes = this.urlBase64ToUint8Array(this.vapidPublicKey);

    // Public key format: 0x04 + x (32 bytes) + y (32 bytes) = 65 bytes total
    if (publicKeyBytes.length !== 65 || publicKeyBytes[0] !== 0x04) {
      throw new Error('Invalid VAPID public key format');
    }

    const x = publicKeyBytes.slice(1, 33);
    const y = publicKeyBytes.slice(33, 65);

    // Create JWK for private key with public key coordinates
    const privateKeyJwk = {
      kty: 'EC',
      crv: 'P-256',
      d: this.arrayBufferToBase64Url(privateKeyBytes),
      x: this.arrayBufferToBase64Url(x),
      y: this.arrayBufferToBase64Url(y),
      ext: true,
    };

    const privateKey = await crypto.subtle.importKey(
      'jwk',
      privateKeyJwk,
      {
        name: 'ECDSA',
        namedCurve: 'P-256',
      },
      false,
      ['sign']
    );

    // Sign the JWT
    const signature = await crypto.subtle.sign(
      {
        name: 'ECDSA',
        hash: { name: 'SHA-256' },
      },
      privateKey,
      new TextEncoder().encode(unsignedToken)
    );

    // Cloudflare Workers returns raw format (64 bytes), not DER
    let rawSignature: Uint8Array;
    if (signature.byteLength === 64) {
      rawSignature = new Uint8Array(signature);
    } else {
      rawSignature = this.derToRaw(new Uint8Array(signature));
    }

    // Encode signature
    const encodedSignature = this.arrayBufferToBase64Url(rawSignature);

    const jwt = `${unsignedToken}.${encodedSignature}`;

    return {
      Authorization: `vapid t=${jwt}, k=${this.vapidPublicKey}`,
    };
  }

  /**
   * Convert DER-encoded ECDSA signature to raw R|S format
   */
  private derToRaw(derSignature: Uint8Array): Uint8Array {
    // DER format: 0x30 [total-length] 0x02 [R-length] [R] 0x02 [S-length] [S]
    let offset = 0;

    // Skip sequence tag and length
    if (derSignature[offset++] !== 0x30) {
      throw new Error('Invalid DER signature');
    }
    offset++; // Skip total length

    // Parse R
    if (derSignature[offset++] !== 0x02) {
      throw new Error('Invalid DER signature');
    }
    let rLen = derSignature[offset++];
    let r = derSignature.slice(offset, offset + rLen);
    offset += rLen;

    // Remove leading zero if present (for positive numbers)
    if (r[0] === 0x00) {
      r = r.slice(1);
    }

    // Parse S
    if (derSignature[offset++] !== 0x02) {
      throw new Error('Invalid DER signature');
    }
    let sLen = derSignature[offset++];
    let s = derSignature.slice(offset, offset + sLen);

    // Remove leading zero if present
    if (s[0] === 0x00) {
      s = s.slice(1);
    }

    // Pad R and S to 32 bytes each (for P-256)
    const rawSignature = new Uint8Array(64);
    rawSignature.set(r, 32 - r.length);
    rawSignature.set(s, 64 - s.length);

    return rawSignature;
  }

  /**
   * Convert ArrayBuffer to base64url string
   */
  private arrayBufferToBase64Url(buffer: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < buffer.length; i++) {
      binary += String.fromCharCode(buffer[i]);
    }
    const base64 = btoa(binary);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  }

  /**
   * Encrypt payload for push notification using aes128gcm
   * Implements RFC 8291 - Message Encryption for Web Push
   */
  private async encryptPayload(
    subscription: PushSubscription,
    payload: string
  ): Promise<ArrayBuffer> {
    // Generate a random salt (16 bytes)
    const salt = crypto.getRandomValues(new Uint8Array(16));

    // Generate a local key pair
    const localKeyPair = await crypto.subtle.generateKey(
      {
        name: 'ECDH',
        namedCurve: 'P-256',
      },
      true,
      ['deriveBits']
    );

    // Import the subscription's public key (p256dh)
    const userPublicKeyBuffer = this.urlBase64ToUint8Array(subscription.keys.p256dh);
    const userPublicKey = await crypto.subtle.importKey(
      'raw',
      userPublicKeyBuffer,
      {
        name: 'ECDH',
        namedCurve: 'P-256',
      },
      false,
      []
    );

    // Derive shared secret
    const sharedSecret = await crypto.subtle.deriveBits(
      {
        name: 'ECDH',
        public: userPublicKey,
      },
      localKeyPair.privateKey,
      256
    );

    // Export local public key
    const localPublicKeyBuffer = await crypto.subtle.exportKey('raw', localKeyPair.publicKey);
    const localPublicKey = new Uint8Array(localPublicKeyBuffer);

    // Derive the encryption key and nonce using HKDF
    const authSecret = this.urlBase64ToUint8Array(subscription.keys.auth);

    // Create the info parameters for HKDF
    const authInfo = new Uint8Array([
      ...new TextEncoder().encode('Content-Encoding: auth\0'),
    ]);

    const keyInfo = this.createInfo('aesgcm', userPublicKeyBuffer, localPublicKey);

    // Import shared secret for HKDF
    const importedSecret = await crypto.subtle.importKey(
      'raw',
      sharedSecret,
      'HKDF',
      false,
      ['deriveBits']
    );

    // Derive PRK (Pseudo-Random Key)
    const prk = await this.hkdf(new Uint8Array(sharedSecret), authSecret, authInfo, 32);

    // Derive content encryption key
    const contentEncryptionKey = await this.hkdf(prk, salt, keyInfo, 16);

    // Derive nonce
    const nonceInfo = this.createInfo('nonce', userPublicKeyBuffer, localPublicKey);
    const nonce = await this.hkdf(prk, salt, nonceInfo, 12);

    // Import the content encryption key
    const key = await crypto.subtle.importKey(
      'raw',
      contentEncryptionKey,
      'AES-GCM',
      false,
      ['encrypt']
    );

    // Add padding to payload (at least 2 bytes)
    const paddingLength = 0;
    const payloadBytes = new TextEncoder().encode(payload);
    const paddedPayload = new Uint8Array(2 + paddingLength + payloadBytes.length);
    paddedPayload[0] = (paddingLength >> 8) & 0xff;
    paddedPayload[1] = paddingLength & 0xff;
    paddedPayload.set(payloadBytes, 2 + paddingLength);

    // Encrypt the payload
    const encryptedData = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
      },
      key,
      paddedPayload
    );

    // Build the final message with headers (aes128gcm format)
    // Format: salt (16) + rs (4) + idlen (1) + keyid (65) + ciphertext
    const rs = 4096; // Record size
    const message = new Uint8Array(
      salt.length + 4 + 1 + localPublicKey.length + encryptedData.byteLength
    );

    let offset = 0;

    // Salt
    message.set(salt, offset);
    offset += salt.length;

    // Record size (4 bytes, big-endian)
    message[offset] = (rs >> 24) & 0xff;
    message[offset + 1] = (rs >> 16) & 0xff;
    message[offset + 2] = (rs >> 8) & 0xff;
    message[offset + 3] = rs & 0xff;
    offset += 4;

    // Key ID length (1 byte)
    message[offset] = localPublicKey.length;
    offset += 1;

    // Key ID (local public key)
    message.set(localPublicKey, offset);
    offset += localPublicKey.length;

    // Encrypted data
    message.set(new Uint8Array(encryptedData), offset);

    return message.buffer;
  }

  /**
   * HKDF implementation for key derivation
   */
  private async hkdf(
    ikm: Uint8Array,
    salt: Uint8Array,
    info: Uint8Array,
    length: number
  ): Promise<Uint8Array> {
    // Import IKM
    const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);

    // Derive bits using HKDF
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: salt,
        info: info,
      },
      key,
      length * 8
    );

    return new Uint8Array(derivedBits);
  }

  /**
   * Create info string for HKDF (RFC 8291)
   */
  private createInfo(type: string, clientPublicKey: ArrayBuffer, serverPublicKey: Uint8Array): Uint8Array {
    const encoder = new TextEncoder();
    const typeBuffer = encoder.encode(`Content-Encoding: ${type}\0`);
    const contextBuffer = encoder.encode('P-256');

    // Calculate total length
    const totalLength =
      typeBuffer.length + // "Content-Encoding: {type}\0"
      1 + contextBuffer.length + // length prefix (1 byte) + "P-256"
      2 + clientPublicKey.byteLength + // length prefix (2 bytes) + client public key
      2 + serverPublicKey.length; // length prefix (2 bytes) + server public key

    const info = new Uint8Array(totalLength);
    let offset = 0;

    // Type string
    info.set(typeBuffer, offset);
    offset += typeBuffer.length;

    // Context: length prefix (1 byte) + "P-256"
    info[offset] = contextBuffer.length;
    offset += 1;
    info.set(contextBuffer, offset);
    offset += contextBuffer.length;

    // Client public key: length prefix (2 bytes big-endian) + key
    info[offset] = (clientPublicKey.byteLength >> 8) & 0xff;
    info[offset + 1] = clientPublicKey.byteLength & 0xff;
    offset += 2;
    info.set(new Uint8Array(clientPublicKey), offset);
    offset += clientPublicKey.byteLength;

    // Server public key: length prefix (2 bytes big-endian) + key
    info[offset] = (serverPublicKey.length >> 8) & 0xff;
    info[offset + 1] = serverPublicKey.length & 0xff;
    offset += 2;
    info.set(serverPublicKey, offset);

    return info;
  }

  /**
   * Base64 URL encode
   */
  private base64UrlEncode(input: string): string {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  }

  /**
   * Convert base64 URL string to Uint8Array
   */
  private urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  /**
   * Send job started notification
   */
  async notifyJobStarted(userId: string, jobId: string, filesCount: number): Promise<void> {
    await this.sendToUser(
      userId,
      '処理を開始しました',
      `${filesCount}ファイルの処理を開始しました`
    );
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
    await this.sendToUser(
      userId,
      '処理中',
      currentFile
        ? `${processed}/${total} ${currentFile}を処理中...`
        : `${processed}/${total} ファイルの処理が完了`
    );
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
    await this.sendToUser(
      userId,
      hasErrors ? '処理が完了しました（一部エラー）' : 'すべての処理が完了しました',
      hasErrors
        ? `成功: ${successCount}件、エラー: ${errorCount}件`
        : `${successCount}件のファイルを処理しました`
    );
  }

  /**
   * Send job error notification
   */
  async notifyJobError(userId: string, jobId: string, error: string): Promise<void> {
    await this.sendToUser(userId, 'エラーが発生しました', error);
  }
}
