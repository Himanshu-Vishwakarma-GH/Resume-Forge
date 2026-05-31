/**
 * GET /api/profile/github/callback
 *
 * Handles the OAuth callback from GitHub after user authorizes.
 * 1. Exchanges code → access token
 * 2. Fetches GitHub user profile
 * 3. Deep-scans repositories (file trees, manifests, README)
 * 4. Saves everything to Firestore
 * 5. Redirects back to /onboarding?github=success
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { deepScanGitHubRepos } from '@/lib/github';

export const runtime  = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code  = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

  // ── OAuth error from GitHub ──
  if (error) {
    return NextResponse.redirect(`${appUrl}/onboarding?github=error&reason=${error}`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${appUrl}/onboarding?github=error&reason=missing_params`);
  }

  // ── Decode state to get uid and source ──
  let uid = '';
  let source = 'onboarding';
  try {
    const decoded = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
    uid = decoded.uid ?? '';
    source = decoded.source ?? 'onboarding';
    // Optional: check timestamp freshness (15-minute window)
    if (Date.now() - decoded.ts > 15 * 60 * 1000) {
      throw new Error('OAuth state expired');
    }
  } catch {
    return NextResponse.redirect(`${appUrl}/onboarding?github=error&reason=invalid_state`);
  }

  // ── Exchange code for access token ──
  let accessToken: string;
  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept':       'application/json',
      },
      body: JSON.stringify({
        client_id:     process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri:  `${appUrl}/api/profile/github/callback`,
      }),
    });

    const tokenData = await tokenRes.json();
    if (tokenData.error) throw new Error(tokenData.error_description ?? tokenData.error);
    accessToken = tokenData.access_token;
  } catch (err) {
    console.error('[GitHub callback] token exchange failed:', err);
    return NextResponse.redirect(`${appUrl}/onboarding?github=error&reason=token_exchange`);
  }

  // ── Fetch GitHub user profile ──
  let githubUser: GitHubUser;
  try {
    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `token ${accessToken}`,
        Accept:        'application/vnd.github.v3+json',
        'User-Agent':  'ResumeForge/1.0',
      },
    });
    githubUser = await userRes.json();
  } catch (err) {
    console.error('[GitHub callback] user fetch failed:', err);
    return NextResponse.redirect(`${appUrl}/onboarding?github=error&reason=user_fetch`);
  }

  // ── Deep-scan repositories ──
  let repoData;
  try {
    repoData = await deepScanGitHubRepos(accessToken);
  } catch (err) {
    console.error('[GitHub callback] repo scan failed:', err);
    // Non-fatal — save token at least
    repoData = { repos: [], scannedCount: 0 };
  }

  // ── Save to Firestore (merge into user doc) ──
  if (uid) {
    try {
      const db = adminDb();
      await db.collection('users').doc(uid).set(
        {
          github: {
            login:     githubUser.login,
            name:      githubUser.name ?? githubUser.login,
            avatarUrl: githubUser.avatar_url,
            profileUrl:`https://github.com/${githubUser.login}`,
            bio:       githubUser.bio ?? '',
            location:  githubUser.location ?? '',
            company:   githubUser.company ?? '',
            publicRepos: githubUser.public_repos,
          },
          githubToken:       accessToken,
          githubRepos:       repoData.repos,
          githubScannedAt:   new Date().toISOString(),
          githubUpdatedAt:   new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      console.error('[GitHub callback] Firestore save failed:', err);
    }
  }

  const repoCount = repoData.repos.length;
  const redirectPath = source === 'settings' ? '/settings' : '/onboarding';
  return NextResponse.redirect(
    `${appUrl}${redirectPath}?github=success&repos=${repoCount}&login=${githubUser.login}`
  );
}

interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  bio: string | null;
  location: string | null;
  company: string | null;
  public_repos: number;
}
