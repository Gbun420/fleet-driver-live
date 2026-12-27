import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireOwner } from '@/lib/auth/guard';
import { buildInviteLink, createInvite, listInvites } from '@/lib/auth/invites';

const createInviteSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(254),
});

function getRequestOrigin(request: NextRequest): string {
  const proto = request.headers.get('x-forwarded-proto') || request.nextUrl.protocol.replace(':', '') || 'http';
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host;
  return `${proto}://${host}`;
}

export async function GET(request: NextRequest) {
  const auth = await requireOwner(request);
  if (!auth.ok) return auth.response;

  try {
    const origin = getRequestOrigin(request);
    const invites = await listInvites();
    return NextResponse.json({
      invites: invites.map((inv) => ({
        ...inv,
        inviteLink: buildInviteLink(origin, inv.email, inv.code),
      })),
    });
  } catch (error: unknown) {
    console.error('GET /api/auth/invites error:', error);
    return NextResponse.json({ error: 'Failed to load invites' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner(request);
  if (!auth.ok) return auth.response;

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = createInviteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid email address', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const origin = getRequestOrigin(request);
    const result = await createInvite(parsed.data.email, origin);

    return NextResponse.json(
      {
        invite: {
          ...result.invite,
          inviteLink: result.inviteLink,
        },
        inviteCode: result.inviteCode,
        inviteLink: result.inviteLink,
        emailSent: result.emailSent,
        ...(result.emailError ? { emailError: result.emailError } : {}),
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error('POST /api/auth/invites error:', error);
    return NextResponse.json({ error: 'Failed to create invite' }, { status: 500 });
  }
}
