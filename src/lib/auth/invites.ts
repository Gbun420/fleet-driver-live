import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { constantTimeEqual } from './pin';

export type InviteStatus = 'pending' | 'accepted' | 'revoked';

export interface InviteRecord {
  id: string;
  email: string;
  code: string;
  role: 'driver';
  status: InviteStatus;
  createdAt: string;
  createdBy: 'owner';
  acceptedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
  emailSent?: boolean;
  emailError?: string;
}

interface InvitesStoreFile {
  version: 1;
  invites: InviteRecord[];
}

function getInvitesFilePath(): string {
  if (process.env.INVITES_FILE_PATH) {
    return process.env.INVITES_FILE_PATH;
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join('/tmp', 'fleet-driver-live', 'invites.json');
  }
  return path.join(process.cwd(), '.data', 'invites.json');
}

// Serialize writes within this Node process to prevent concurrent rename races
let writeQueue: Promise<unknown> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => undefined);
  return next;
}

async function readStore(): Promise<InvitesStoreFile> {
  const filePath = getInvitesFilePath();
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<InvitesStoreFile>;
    if (Array.isArray(parsed?.invites)) {
      return { version: 1, invites: parsed.invites };
    }
    return { version: 1, invites: [] };
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { version: 1, invites: [] };
    }
    throw err;
  }
}

async function writeStoreAtomic(store: InvitesStoreFile): Promise<void> {
  const filePath = getInvitesFilePath();
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const payload = JSON.stringify(store, null, 2);
  await fs.writeFile(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmpPath, filePath);
}

function generateInviteCode(): string {
  // Unambiguous uppercase alphanumeric 8-char code (e.g., "A7K9M2P4")
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

export function buildInviteLink(origin: string, email: string, code: string): string {
  const base = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    invite: code,
    email,
  });
  return `${base}/login?${params.toString()}`;
}

async function sendInviteEmailViaResend(
  email: string,
  code: string,
  inviteLink: string
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { sent: false };
  }

  const from = process.env.RESEND_FROM_EMAIL || 'Fleet Driver Live <onboarding@resend.dev>';

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'Your Fleet Driver Live Access Invite',
        html: `
          <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:12px;">
            <h2 style="margin:0 0 12px;color:#38bdf8;">Fleet Driver Live — Malta</h2>
            <p style="margin:0 0 16px;color:#cbd5e1;line-height:1.5;">
              You have been invited as a driver to Fleet Driver Live. Use the invite code below or click the direct sign-in link:
            </p>
            <div style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:14px;text-align:center;margin-bottom:18px;">
              <div style="font-size:12px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;">Invite Code</div>
              <div style="font-size:24px;font-weight:700;letter-spacing:0.16em;color:#f8fafc;margin-top:4px;">${code}</div>
            </div>
            <a href="${inviteLink}" style="display:inline-block;background:#0284c7;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px;">
              Open Driver Sign-In
            </a>
          </div>
        `,
        text: `You have been invited to Fleet Driver Live.\n\nEmail: ${email}\nInvite Code: ${code}\nSign-in Link: ${inviteLink}`,
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      return { sent: false, error: `Resend HTTP ${res.status}: ${errText.slice(0, 180)}` };
    }
    return { sent: true };
  } catch (err: unknown) {
    return { sent: false, error: err instanceof Error ? err.message : 'Resend request failed' };
  }
}

export async function listInvites(): Promise<InviteRecord[]> {
  const store = await readStore();
  return [...store.invites].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function createInvite(
  rawEmail: string,
  origin: string
): Promise<{
  invite: InviteRecord;
  inviteCode: string;
  inviteLink: string;
  emailSent: boolean;
  emailError?: string;
}> {
  const email = rawEmail.trim().toLowerCase();
  const code = generateInviteCode();
  const inviteLink = buildInviteLink(origin, email, code);
  const nowIso = new Date().toISOString();

  // Send email outside file lock if RESEND_API_KEY is configured
  const emailResult = await sendInviteEmailViaResend(email, code, inviteLink);

  const newInvite: InviteRecord = {
    id: crypto.randomUUID(),
    email,
    code,
    role: 'driver',
    status: 'pending',
    createdAt: nowIso,
    createdBy: 'owner',
    emailSent: emailResult.sent,
    ...(emailResult.error ? { emailError: emailResult.error } : {}),
  };

  await runSerialized(async () => {
    const store = await readStore();
    // Revoke any prior active invites for the same email so there is one clean active code
    for (const existing of store.invites) {
      if (existing.email === email && existing.status !== 'revoked') {
        existing.status = 'revoked';
        existing.revokedAt = nowIso;
      }
    }
    store.invites.push(newInvite);
    await writeStoreAtomic(store);
  });

  return {
    invite: newInvite,
    inviteCode: code,
    inviteLink,
    emailSent: emailResult.sent,
    ...(emailResult.error ? { emailError: emailResult.error } : {}),
  };
}

export async function revokeInvite(id: string): Promise<InviteRecord | null> {
  return runSerialized(async () => {
    const store = await readStore();
    const target = store.invites.find((inv) => inv.id === id);
    if (!target) return null;

    if (target.status !== 'revoked') {
      target.status = 'revoked';
      target.revokedAt = new Date().toISOString();
      await writeStoreAtomic(store);
    }
    return target;
  });
}

export async function verifyAndConsumeInvite(
  rawEmail: string,
  rawCode: string
): Promise<InviteRecord | null> {
  const email = rawEmail.trim().toLowerCase();
  const code = rawCode.trim().toUpperCase();
  if (!email || !code) return null;

  return runSerialized(async () => {
    const store = await readStore();
    const match = store.invites.find(
      (inv) =>
        inv.email === email &&
        inv.status !== 'revoked' &&
        constantTimeEqual(inv.code.toUpperCase(), code)
    );

    if (!match) return null;

    const nowIso = new Date().toISOString();
    if (match.status === 'pending') {
      match.status = 'accepted';
      match.acceptedAt = nowIso;
    }
    match.lastUsedAt = nowIso;
    await writeStoreAtomic(store);
    return match;
  });
}

export async function isInviteActive(inviteId: string | undefined): Promise<boolean> {
  if (!inviteId) return false;
  const store = await readStore();
  const found = store.invites.find((inv) => inv.id === inviteId);
  return Boolean(found && found.status !== 'revoked');
}
