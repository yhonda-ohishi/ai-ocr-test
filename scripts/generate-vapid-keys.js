#!/usr/bin/env node

/**
 * Generate VAPID keys for Web Push notifications
 *
 * Usage: node scripts/generate-vapid-keys.js
 *
 * This will generate a new VAPID key pair in base64url format
 * suitable for use with Cloudflare Workers and Web Push API.
 */

import { webcrypto } from 'crypto';

async function generateVapidKeys() {
  // Generate ECDSA P-256 key pair
  const keyPair = await webcrypto.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['sign', 'verify']
  );

  // Export public key
  const publicKeyRaw = await webcrypto.subtle.exportKey('raw', keyPair.publicKey);
  const publicKeyArray = new Uint8Array(publicKeyRaw);

  // Export private key
  const privateKeyJwk = await webcrypto.subtle.exportKey('jwk', keyPair.privateKey);

  // Convert JWK d parameter (private key) to raw bytes
  const privateKeyBase64 = privateKeyJwk.d;
  const privateKeyArray = Buffer.from(privateKeyBase64, 'base64url');

  // Convert to base64url
  const publicKey = base64UrlEncode(publicKeyArray);
  const privateKey = base64UrlEncode(privateKeyArray);

  console.log('\n=== VAPID Keys Generated ===\n');
  console.log('Public Key (add to wrangler.jsonc as VAPID_PUBLIC_KEY):');
  console.log(publicKey);
  console.log('\nPrivate Key (add to wrangler.jsonc as VAPID_PRIVATE_KEY secret):');
  console.log(privateKey);
  console.log('\n=== Instructions ===\n');
  console.log('1. Add to wrangler.jsonc under vars:');
  console.log('   "VAPID_PUBLIC_KEY": "' + publicKey + '"');
  console.log('\n2. Set the private key as a secret:');
  console.log('   npx wrangler secret put VAPID_PRIVATE_KEY');
  console.log('   (paste the private key when prompted)');
  console.log('\n');
}

function base64UrlEncode(buffer) {
  const base64 = Buffer.from(buffer).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

generateVapidKeys().catch((error) => {
  console.error('Error generating VAPID keys:', error);
  process.exit(1);
});
