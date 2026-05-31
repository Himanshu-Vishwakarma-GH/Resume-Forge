/**
 * POST /api/resume/answer
 * Receives user's interview answers + original context → generates final LaTeX resume.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyIdToken, adminDb } from '@/lib/firebase-admin';
import { generateResume } from '../generate/route';
import { selectRelevantRepos, type GitHubRepo } from '@/lib/github';
import type { LinkedInProfile } from '@/lib/pdf-parser';

export const runtime  = 'nodejs';
export const maxDuration = 60;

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

    const {
      jobDescription,
      answers,
      seniority,
      jdKeywords,
    } = await req.json();

    if (!jobDescription || !answers) {
      return NextResponse.json({ error: 'jobDescription and answers are required' }, { status: 400 });
    }

    // ── Load profile from Firestore ──
    const db       = adminDb();
    const userDoc  = await db.collection('users').doc(uid).get();
    const userData = userDoc.data() ?? {};

    const linkedinProfile: LinkedInProfile | null = userData.linkedinProfile ?? null;
    const githubRepos: GitHubRepo[]               = userData.githubRepos     ?? [];
    const githubLogin: string                     = userData.github?.login   ?? '';

    // select relevant repos using the keywords
    const relevantRepos = selectRelevantRepos(githubRepos, jdKeywords ?? [], 8);

    // ── Generate final LaTeX ──
    const latex = await generateResume({
      jobDescription,
      linkedinProfile,
      relevantRepos,
      allRepos: githubRepos,
      githubLogin,
      answers,
      seniority: seniority ?? 'mid',
      jdKeywords: jdKeywords ?? [],
      uid,
    });

    return NextResponse.json({ mode: 'latex', code: latex });
  } catch (err) {
    console.error('[/api/resume/answer]', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

