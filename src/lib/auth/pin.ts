import crypto from 'crypto';

// Server-only Master Owner PIN. Never import this file from client components.
const MASTER_OWNER_PIN_NORMALIZED = (process.env.OWNER_PIN || '489586M').trim().toUpperCase();

/**
 * Constant-time comparison of two strings via SHA-256 digests so input length
 * never leaks timing information.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Verifies the Master Owner PIN (case-insensitive, trimmed, constant-time).
 */
export function verifyOwnerPin(candidatePin: string): boolean {
  if (typeof candidatePin !== 'string') return false;
  const normalized = candidatePin.trim().toUpperCase();
  if (!normalized) return false;
  return constantTimeEqual(normalized, MASTER_OWNER_PIN_NORMALIZED);
}
