/**
 * GET /api/profile/github/connect
 *
 * Initiates direct GitHub OAuth flow.
 * Redirects the browser to GitHub's authorization page.
 * After the user approves, GitHub redirects to /api/profile/github/callback.
 */
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json({ error: 'GitHub OAuth not configured' }, { status: 500 });
  }

  // Generate a state value for CSRF protection
  // We encode the user's Firebase UID and transition context source in state
  const uid    = req.nextUrl.searchParams.get('uid') ?? '';
  const source = req.nextUrl.searchParams.get('source') ?? 'onboarding';
  const state  = Buffer.from(JSON.stringify({ uid, ts: Date.now(), source })).toString('base64url');

  const params = new URLSearchParams({
    client_id:    clientId,
    redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL}/api/profile/github/callback`,
    scope:        'repo read:user user:email',   // 'repo' = full read access to public+private repos
    state,
    allow_signup: 'true',
  });

  const githubAuthUrl = `https://github.com/login/oauth/authorize?${params.toString()}`;

  return NextResponse.redirect(githubAuthUrl);
}
