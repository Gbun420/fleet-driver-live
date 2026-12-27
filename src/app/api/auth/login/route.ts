import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyOwnerPin } from '@/lib/auth/pin';
import { verifyAndConsumeInvite } from '@/lib/auth/invites';
import { getSessionCookieOptions, signSessionToken } from '@/lib/auth/session';

const loginSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('pin'),
    pin: z.string().min(1, 'PIN is required').max(64),
  }),
  z.object({
    mode: z.literal('invite'),
    email: z.string().email('Valid email is required').max(254),
    code: z.string().min(4, 'Invite code is required').max(32),
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid login payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;

    if (input.mode === 'pin') {
      if (!verifyOwnerPin(input.pin)) {
        return NextResponse.json({ error: 'Invalid owner PIN' }, { status: 401 });
      }

      const token = await signSessionToken({ role: 'owner' });
      const response = NextResponse.json({
        ok: true,
        session: {
          role: 'owner' as const,
        },
      });
      response.cookies.set(getSessionCookieOptions().name, token, getSessionCookieOptions());
      return response;
    }

    // Invite mode
    const invite = await verifyAndConsumeInvite(input.email, input.code);
    if (!invite) {
      return NextResponse.json(
        { error: 'Invalid, expired, or revoked invite credentials' },
        { status: 401 }
      );
    }

    const token = await signSessionToken({
      role: 'driver',
      email: invite.email,
      inviteId: invite.id,
    });

    const response = NextResponse.json({
      ok: true,
      session: {
        role: 'driver' as const,
        email: invite.email,
      },
    });
    response.cookies.set(getSessionCookieOptions().name, token, getSessionCookieOptions());
    return response;
  } catch (error: unknown) {
    console.error('POST /api/auth/login error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}
