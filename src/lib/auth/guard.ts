import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, SessionPayload, verifySessionToken } from './session';
import { isInviteActive } from './invites';

export type AuthCheckResult =
  | { ok: true; session: SessionPayload }
  | { ok: false; response: NextResponse };

/**
 * Verifies the request's session cookie (and checks invite revocation for driver sessions).
 */
export async function requireSession(request: NextRequest): Promise<AuthCheckResult> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  // Owner is always active and cannot be revoked
  if (session.role === 'driver') {
    const active = await isInviteActive(session.inviteId);
    if (!active) {
      const res = NextResponse.json({ error: 'Invite revoked or inactive' }, { status: 401 });
      res.cookies.delete(SESSION_COOKIE_NAME);
      return { ok: false, response: res };
    }
  }

  return { ok: true, session };
}

/**
 * Requires an authenticated session with `role === 'owner'`.
 */
export async function requireOwner(request: NextRequest): Promise<AuthCheckResult> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth;

  if (auth.session.role !== 'owner') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden: owner role required' }, { status: 403 }),
    };
  }

  return auth;
}
