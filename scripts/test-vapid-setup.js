#!/usr/bin/env node

/**
 * Test VAPID setup and verify keys match
 *
 * This script helps debug push notification issues by:
 * 1. Showing the current VAPID public key from wrangler.jsonc
 * 2. Instructions for setting the private key
 * 3. Verifying key format
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('\n=== VAPID Setup Checker ===\n');

// Read wrangler.jsonc
const wranglerPath = join(__dirname, '..', 'wrangler.jsonc');
const wranglerContent = readFileSync(wranglerPath, 'utf-8');

// Extract VAPID_PUBLIC_KEY using regex (since it's JSONC with comments)
const publicKeyMatch = wranglerContent.match(/"VAPID_PUBLIC_KEY"\s*:\s*"([^"]+)"/);

if (!publicKeyMatch) {
  console.error('❌ VAPID_PUBLIC_KEY not found in wrangler.jsonc');
  console.log('\nPlease add VAPID_PUBLIC_KEY to wrangler.jsonc under vars:');
  console.log('Run: node scripts/generate-vapid-keys.js');
  process.exit(1);
}

const publicKey = publicKeyMatch[1];
console.log('✅ VAPID Public Key found in wrangler.jsonc:');
console.log(publicKey);

// Verify key format
console.log('\n=== Key Format Validation ===');

// Decode base64url to check length
function base64UrlDecode(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  try {
    const rawData = Buffer.from(base64, 'base64');
    return rawData;
  } catch (e) {
    return null;
  }
}

const publicKeyBytes = base64UrlDecode(publicKey);
if (!publicKeyBytes) {
  console.error('❌ Invalid base64url format');
  process.exit(1);
}

console.log(`✅ Public key length: ${publicKeyBytes.length} bytes`);
if (publicKeyBytes.length !== 65) {
  console.error(`❌ Expected 65 bytes for uncompressed P-256 public key, got ${publicKeyBytes.length}`);
  process.exit(1);
}

if (publicKeyBytes[0] !== 0x04) {
  console.error(`❌ Expected first byte to be 0x04 (uncompressed), got 0x${publicKeyBytes[0].toString(16)}`);
  process.exit(1);
}

console.log('✅ Public key format is correct (65 bytes, uncompressed P-256)');

// Check private key setup
console.log('\n=== Private Key Setup ===');
console.log('⚠️  The VAPID private key must be set as a Cloudflare Workers secret.');
console.log('');
console.log('To check if VAPID_PRIVATE_KEY secret is set:');
console.log('  npx wrangler secret list');
console.log('');
console.log('If VAPID_PRIVATE_KEY is NOT in the list, you need to set it:');
console.log('  npx wrangler secret put VAPID_PRIVATE_KEY');
console.log('  (paste the private key when prompted)');
console.log('');
console.log('⚠️  IMPORTANT: The private key must match the public key!');
console.log('If you regenerated VAPID keys, you MUST:');
console.log('1. Update VAPID_PUBLIC_KEY in wrangler.jsonc');
console.log('2. Update VAPID_PRIVATE_KEY secret: npx wrangler secret put VAPID_PRIVATE_KEY');
console.log('3. Have all users resubscribe to push notifications');

console.log('\n=== Debugging Push Notifications ===');
console.log('');
console.log('Common issues:');
console.log('1. ❌ Private key not set or mismatched');
console.log('   → Run: npx wrangler secret list');
console.log('   → If missing: npx wrangler secret put VAPID_PRIVATE_KEY');
console.log('');
console.log('2. ❌ Keys regenerated but clients not resubscribed');
console.log('   → Clear browser data and resubscribe');
console.log('   → Or unsubscribe old subscriptions in DB');
console.log('');
console.log('3. ❌ FCM accepts (201) but browser does not receive');
console.log('   → This means VAPID signature is accepted by FCM');
console.log('   → But encryption keys mismatch between server and client');
console.log('   → Check that subscription was created with current VAPID public key');
console.log('');
console.log('To verify push notifications are working:');
console.log('1. Check Cloudflare Workers logs: npx wrangler tail');
console.log('2. Check browser console for Service Worker logs');
console.log('3. Look for "[SW] ===== PUSH EVENT RECEIVED =====" in browser console');
console.log('');
