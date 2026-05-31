/**
 * POST /api/profile/linkedin
 * Secure server-side PDF text extraction + LinkedIn parsing.
 * Saves parsed profile to Firestore.
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyIdToken, adminDb } from '@/lib/firebase-admin';
import { parseLinkedInText, parseGeneralResumeText } from '@/lib/pdf-parser';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    // ── Auth ──
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const token = authHeader.slice(7);
    const decoded = await verifyIdToken(token);
    const uid = decoded.uid;

    // ── Extract text from PDF bytes ──
    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file || file.type !== 'application/pdf') {
      return NextResponse.json({ error: 'A PDF file is required' }, { status: 400 });
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large (max 5MB)' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Dynamic import to avoid edge runtime issues
    const pdfParse = (await import('pdf-parse')).default;
    const parsed   = await pdfParse(buffer);
    const rawText  = parsed.text;

    if (!rawText || rawText.trim().length < 50) {
      return NextResponse.json({ error: 'Could not extract text from PDF. Please ensure it is a LinkedIn export.' }, { status: 422 });
    }

    // ── Parse into structured profile ──
    let profile = parseLinkedInText(rawText);
    if ((!profile.experience || profile.experience.length === 0) && (!profile.skills || profile.skills.length === 0)) {
      // Synchronous parse failed. Fallback to universal LLM parser.
      profile = await parseGeneralResumeText(rawText);
    }

    // ── Save to Firestore ──
    const db = adminDb();
    await db.collection('users').doc(uid).set(
      { linkedinProfile: profile, linkedinUpdatedAt: new Date().toISOString() },
      { merge: true }
    );

    return NextResponse.json({ success: true, profile });
  } catch (err) {
    console.error('[/api/profile/linkedin]', err);
    return NextResponse.json(
      { error: (err as Error).message ?? 'Internal server error' },
      { status: 500 }
    );
  }
}
