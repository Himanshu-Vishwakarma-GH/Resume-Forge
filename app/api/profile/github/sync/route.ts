/**
 * POST /api/profile/github/sync
 * Fetches GitHub repos using the OAuth token stored in Firestore.
 * Caches results server-side for 1 hour.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyIdToken, adminDb } from '@/lib/firebase-admin';
import { fetchGitHubRepos } from '@/lib/github';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    // ── Auth ──
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const idToken = authHeader.slice(7);
    const decoded = await verifyIdToken(idToken);
    const uid     = decoded.uid;

    // ── Read GitHub token from request body (sent after OAuth popup) ──
    const { githubToken } = await req.json();
    if (!githubToken) {
      return NextResponse.json({ error: 'GitHub token is required' }, { status: 400 });
    }

    // ── Fetch repos ──
    const repos = await fetchGitHubRepos(githubToken);

    // ── Save to Firestore ──
    const db = adminDb();
    await db.collection('users').doc(uid).set(
      {
        githubToken,
        githubRepos: repos,
        githubUpdatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return NextResponse.json({ success: true, repoCount: repos.length, repos });
  } catch (err) {
    console.error('[/api/profile/github/sync]', err);
    return NextResponse.json(
      { error: (err as Error).message ?? 'Internal server error' },
      { status: 500 }
    );
  }
}
