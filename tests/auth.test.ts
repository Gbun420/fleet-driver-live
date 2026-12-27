import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';
import { verifyOwnerPin } from '@/lib/auth/pin';
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from '@/lib/auth/session';
import {
  createInvite,
  isInviteActive,
  listInvites,
  revokeInvite,
  verifyAndConsumeInvite,
  verifyStatelessInviteCode,
} from '@/lib/auth/invites';
import { requireOwner, requireSession } from '@/lib/auth/guard';

describe('Owner PIN Verification', () => {
  it('accepts exact, lowercase, and whitespace-padded master PIN', () => {
    expect(verifyOwnerPin('489586M')).toBe(true);
    expect(verifyOwnerPin('489586m')).toBe(true);
    expect(verifyOwnerPin('  489586m  ')).toBe(true);
  });

  it('rejects empty or incorrect PINs', () => {
    expect(verifyOwnerPin('')).toBe(false);
    expect(verifyOwnerPin('   ')).toBe(false);
    expect(verifyOwnerPin('489586')).toBe(false);
    expect(verifyOwnerPin('000000A')).toBe(false);
  });
});

describe('HMAC-SHA256 Session Tokens', () => {
  it('signs and verifies owner and driver session tokens', async () => {
    const ownerToken = await signSessionToken({ role: 'owner' });
    const ownerSession = await verifySessionToken(ownerToken);
    expect(ownerSession).not.toBeNull();
    expect(ownerSession?.role).toBe('owner');

    const driverToken = await signSessionToken({
      role: 'driver',
      email: 'driver@example.com',
      inviteId: 'inv-123',
    });
    const driverSession = await verifySessionToken(driverToken);
    expect(driverSession?.role).toBe('driver');
    expect(driverSession?.email).toBe('driver@example.com');
    expect(driverSession?.inviteId).toBe('inv-123');
  });

  it('rejects tampered or expired tokens', async () => {
    const token = await signSessionToken({ role: 'owner' });
    const parts = token.split('.');
    const tampered = `${parts[0]}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    expect(await verifySessionToken(tampered)).toBeNull();
    expect(await verifySessionToken('not-a-valid-token')).toBeNull();

    const expiredToken = await signSessionToken({ role: 'owner' }, -10);
    expect(await verifySessionToken(expiredToken)).toBeNull();
  });
});

describe('Email Invites & Owner-Only Guard', () => {
  let tmpDir: string;
  let prevInvitesPath: string | undefined;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdl-invites-test-'));
    prevInvitesPath = process.env.INVITES_FILE_PATH;
    process.env.INVITES_FILE_PATH = path.join(tmpDir, 'invites.json');
  });

  afterEach(async () => {
    if (prevInvitesPath === undefined) {
      delete process.env.INVITES_FILE_PATH;
    } else {
      process.env.INVITES_FILE_PATH = prevInvitesPath;
    }
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('creates, lists, verifies/consumes, and revokes email invites atomically', async () => {
    const created = await createInvite('Driver@Malta.com', 'https://fleet.example.com');
    expect(created.invite.email).toBe('driver@malta.com');
    expect(created.invite.status).toBe('pending');
    expect(created.inviteLink).toContain('https://fleet.example.com/login?');
    expect(created.inviteLink).toContain(`invite=${created.inviteCode}`);

    const listed = await listInvites();
    expect(listed).toHaveLength(1);

    // Wrong code fails
    expect(await verifyAndConsumeInvite('driver@malta.com', 'WRONGCODE')).toBeNull();

    // Valid code (case-insensitive) succeeds and transitions to accepted
    const consumed = await verifyAndConsumeInvite(
      '  DRIVER@malta.com ',
      created.inviteCode.toLowerCase()
    );
    expect(consumed).not.toBeNull();
    expect(consumed?.status).toBe('accepted');
    expect(await isInviteActive(created.invite.id)).toBe(true);

    // Revoking immediately blocks future logins and active session check
    const revoked = await revokeInvite(created.invite.id);
    expect(revoked?.status).toBe('revoked');
    expect(await isInviteActive(created.invite.id)).toBe(false);
    expect(await verifyAndConsumeInvite('driver@malta.com', created.inviteCode)).toBeNull();
  });

  it('enforces owner-only access on requireOwner and rejects revoked drivers', async () => {
    const unauthReq = new NextRequest('http://localhost/api/auth/invites');
    const unauthRes = await requireOwner(unauthReq);
    expect(unauthRes.ok).toBe(false);
    if (!unauthRes.ok) expect(unauthRes.response.status).toBe(401);

    const created = await createInvite('driver2@malta.com', 'http://localhost:3000');
    const driverToken = await signSessionToken({
      role: 'driver',
      email: created.invite.email,
      inviteId: created.invite.id,
    });
    const driverReq = new NextRequest('http://localhost/api/auth/invites', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${driverToken}` },
    });

    // Driver passes requireSession while active, but is forbidden (403) on requireOwner
    const driverSessCheck = await requireSession(driverReq);
    expect(driverSessCheck.ok).toBe(true);

    const driverOwnerCheck = await requireOwner(driverReq);
    expect(driverOwnerCheck.ok).toBe(false);
    if (!driverOwnerCheck.ok) expect(driverOwnerCheck.response.status).toBe(403);

    // Owner passes requireOwner
    const ownerToken = await signSessionToken({ role: 'owner' });
    const ownerReq = new NextRequest('http://localhost/api/auth/invites', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${ownerToken}` },
    });
    const ownerCheck = await requireOwner(ownerReq);
    expect(ownerCheck.ok).toBe(true);

    // After revoking driver's invite, requireSession returns 401
    await revokeInvite(created.invite.id);
    const revokedDriverCheck = await requireSession(driverReq);
    expect(revokedDriverCheck.ok).toBe(false);
    if (!revokedDriverCheck.ok) expect(revokedDriverCheck.response.status).toBe(401);
  });

  it('verifies stateless HMAC invites across cold starts when /tmp store is wiped', async () => {
    const created = await createInvite('coldstart@malta.com', 'https://fleet.example.com');
    expect(created.invite.id.startsWith('stl_')).toBe(true);
    expect(verifyStatelessInviteCode('coldstart@malta.com', created.inviteCode)).toBe(true);

    // Wrong email or tampered code fails stateless verification
    expect(verifyStatelessInviteCode('other@malta.com', created.inviteCode)).toBe(false);
    expect(verifyStatelessInviteCode('coldstart@malta.com', 'AAAAAAAA-BBBBBBBBBBBB')).toBe(false);

    // Simulate serverless cold start by deleting the local invites.json file
    await fs.rm(process.env.INVITES_FILE_PATH!, { force: true });
    expect(await listInvites()).toHaveLength(0);

    // Existing stateless session remains active on a cold-started instance
    expect(await isInviteActive(created.invite.id)).toBe(true);

    // Driver can still sign in on the cold-started instance using the HMAC-signed code
    const accepted = await verifyAndConsumeInvite(
      'ColdStart@Malta.com',
      created.inviteCode.toLowerCase()
    );
    expect(accepted).not.toBeNull();
    expect(accepted?.id).toBe(created.invite.id);
    expect(accepted?.email).toBe('coldstart@malta.com');
    expect(accepted?.status).toBe('accepted');

    // Once revoked in the active store, both login and session check are blocked
    await revokeInvite(created.invite.id);
    expect(await isInviteActive(created.invite.id)).toBe(false);
    expect(await verifyAndConsumeInvite('coldstart@malta.com', created.inviteCode)).toBeNull();
  });
});
