import { NextRequest, NextResponse } from 'next/server';
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '@/lib/auth/session';
import { isInviteActive } from '@/lib/auth/invites';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    return NextResponse.json({ authenticated: false, session: null });
  }

  if (session.role === 'driver') {
    const active = await isInviteActive(session.inviteId);
    if (!active) {
      const response = NextResponse.json({ authenticated: false, session: null });
      response.cookies.set(getSessionCookieOptions(0).name, '', getSessionCookieOptions(0));
      return response;
    }
  }

  return NextResponse.json({
    authenticated: true,
    session: {
      role: session.role,
      ...(session.email ? { email: session.email } : {}),
      expiresAt: new Date(session.exp * 1000).toISOString(),
    },
  });
}
