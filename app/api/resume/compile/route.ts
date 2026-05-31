import { NextRequest, NextResponse } from 'next/server';
import { verifyIdToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';
export const maxDuration = 45;

// In-memory cache to hold compiled PDF buffers per user session
const pdfCache = new Map<string, Buffer>();

function cleanUnicodeLatex(text: string): string {
  if (!text) return '';
  return text
    // Replace narrow no-break space (U+202F) and non-breaking space (U+00A0) with normal spaces
    .replace(/[\u202F\u00A0]/g, ' ')
    // Replace zero-width spaces / invisible characters that crash compilers
    .replace(/[\u200B-\u200D\uFEFF\u200E\u200F]/g, '')
    // Replace curly/smart single quotes
    .replace(/[\u2018\u2019\u201A\u201B`´]/g, "'")
    // Replace curly/smart double quotes
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    // Replace en-dash and em-dash with standard hyphen
    .replace(/[\u2013\u2014]/g, '-')
    // Replace horizontal ellipsis U+2026 with \dots
    .replace(/\u2026/g, '\\dots')
    // Replace bullet character U+2022 with normal bullet symbol
    .replace(/\u2022/g, '*')
    // Replace math minus sign with hyphen
    .replace(/[\u2212]/g, '-')
    // Replace soft hyphen with empty string
    .replace(/[\u00AD]/g, '');
}

function parseLaTeXLog(log: string): { error: string; line: number | null; errorText: string } {
  const errorMatch = log.match(/!(.*)/);
  const shortError = errorMatch ? errorMatch[1].trim() : 'LaTeX compilation syntax error';

  const lineMatch = log.match(/\r?\nl\.(\d+)/);
  let lineNumber: number | null = null;
  if (lineMatch) {
    const compiledLine = parseInt(lineMatch[1], 10);
    // Since we prepended "\nonstopmode\n" (which adds exactly 1 line),
    // subtract 1 to get the user's exact input line number.
    lineNumber = Math.max(1, compiledLine - 1);
  }

  const lines = log.split(/\r?\n/);
  const errIdx = lines.findIndex(l => l.startsWith('!'));
  let snippet = '';
  if (errIdx !== -1) {
    snippet = lines.slice(errIdx, errIdx + 6).join('\n');
  } else {
    snippet = log.slice(0, 1000);
  }

  return {
    error: shortError,
    line: lineNumber,
    errorText: snippet
  };
}

export async function POST(req: NextRequest) {
  try {
    // ── Auth Verification ──
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const idToken = authHeader.slice(7);
    const decoded = await verifyIdToken(idToken);
    const uid = decoded.uid;

    const { latex } = await req.json();
    if (!latex?.trim()) {
      return NextResponse.json({ error: 'latex code is required' }, { status: 400 });
    }

    // Sanitize non-standard Unicode characters (e.g. U+202F, U+00A0, curly quotes, dashes, invisible spaces)
    const sanitizedLatex = cleanUnicodeLatex(latex);

    // TeXLive.net requires DOS line endings (\r\n) for safe compilation
    // Prepend \nonstopmode to compile through syntax errors and force PDF preview rendering
    const formattedLatex = '\\nonstopmode\r\n' + sanitizedLatex.replace(/\r?\n/g, '\r\n');

    // Create multipart form data payload
    const formData = new FormData();
    const fileBlob = new Blob([formattedLatex], { type: 'text/x-tex' });
    formData.append('filecontents[]', fileBlob, 'document.tex');
    formData.append('filename[]', 'document.tex');
    formData.append('engine', 'pdflatex');
    formData.append('return', 'pdf');

    // Forward request to TeXLive.net
    const compileRes = await fetch('https://texlive.net/cgi-bin/latexcgi', {
      method: 'POST',
      body: formData,
    });

    if (!compileRes.ok) {
      const errText = await compileRes.text();
      return NextResponse.json(
        { error: `LaTeX compilation failed upstream: ${errText}` },
        { status: 502 }
      );
    }

    const contentType = compileRes.headers.get('Content-Type') ?? '';
    if (!contentType.includes('application/pdf')) {
      const logText = await compileRes.text();
      const parsedError = parseLaTeXLog(logText);
      return NextResponse.json(
        { 
          success: false,
          error: `${parsedError.error}. Please review your LaTeX syntax.`,
          line: parsedError.line,
          errorText: parsedError.errorText
        },
        { status: 422 }
      );
    }

    // Fetch the binary PDF array buffer and store in session cache
    const pdfBuffer = await compileRes.arrayBuffer();
    pdfCache.set(uid, Buffer.from(pdfBuffer));

    // Return the preview URL
    return NextResponse.json({
      success: true,
      previewUrl: `/api/resume/compile?uid=${uid}`,
    });
  } catch (err) {
    console.error('[/api/resume/compile] POST error:', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const uid = searchParams.get('uid');

    if (!uid) {
      return NextResponse.json({ error: 'uid parameter is required' }, { status: 400 });
    }

    const pdfBuffer = pdfCache.get(uid);
    if (!pdfBuffer) {
      return NextResponse.json({ error: 'No compiled preview found for this session' }, { status: 404 });
    }

    return new NextResponse(pdfBuffer as any, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="resume.pdf"',
      },
    });
  } catch (err) {
    console.error('[/api/resume/compile] GET error:', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
