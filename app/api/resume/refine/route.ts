/**
 * POST /api/resume/refine
 *
 * Secure server-side LaTeX conversational refinement gateway:
 *  1. Authenticate candidate session
 *  2. Take the existing LaTeX code + the candidate's plain-text edit prompt
 *  3. Prompt OpenRouter to apply the exact refinement, returning ONLY compile-ready LaTeX code
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyIdToken } from '@/lib/firebase-admin';
import { callOpenRouter } from '@/lib/openrouter';

export const runtime    = 'nodejs';
export const maxDuration = 45;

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

    const { latexCode, prompt } = await req.json();
    if (!latexCode?.trim() || !prompt?.trim()) {
      return NextResponse.json({ error: 'latexCode and prompt are required' }, { status: 400 });
    }

    const refinementPrompt = `You are a strict, world-class technical resume assistant and a compiler-safe LaTeX systems engineer.

YOUR TASK:
Refine the provided LaTeX resume code based on the candidate's feedback instructions.

═══════════════════════════════════════
FEW-SHOT EXAMPLES OF CORRECT LaTeX FORMATTING:

Example 1: Escaping Special Symbols
Feedback: "Add project named R&D tracker"
Correct LaTeX: \\textbf{R\\&D Tracker}

Example 2: Adding an itemize bullet
Feedback: "Add bullet: handled CI/CD deployment using Docker & AWS"
Correct LaTeX: \\resumeItem{Handled CI/CD deployment using Docker \\& AWS}

Example 3: Safe nested items
Correct LaTeX:
\\begin{itemize}
  \\item\\small{Bullet one \\vspace{-2pt}}
  \\item\\small{Bullet two \\vspace{-2pt}}
\\end{itemize}
═══════════════════════════════════════

EXISTING LATEX CODE:
${latexCode}
═══════════════════════════════════════
CANDIDATE FEEDBACK INSTRUCTIONS:
"${prompt}"
═══════════════════════════════════════

CRITICAL COMPILER INSTRUCTIONS:
1. Modify ONLY the relevant sections indicated by the candidate's request. Keep everything else intact.
2. Ensure you preserve ALL LaTeX packages, document layout geometries, itemize declarations, and document structure tags (e.g., \\documentclass, \\begin{document}, \\end{document}).
3. Prevent syntax crashes. Escape special LaTeX characters appropriately in new text (e.g., % should be \\%, & should be \\&, # should be \\#, _ should be \\_).
4. Do NOT abbreviate or truncate the output. Output the FULL corrected LaTeX document.
5. Return ONLY valid, compile-ready LaTeX code. Do NOT wrap it in markdown code blocks like \`\`\`latex or write any explanatory text. Just start directly with the LaTeX code.

Return the fully refined LaTeX code below:`;

    const aiResult = await callOpenRouter({
      messages:        [{ role: 'user', content: refinementPrompt }],
      temperature:     0.2,
      max_tokens:      4500,
    });

    let refinedLatex = aiResult.content ?? '';

    // Strip markdown formatting if the model ignored instructions
    if (refinedLatex.includes('```')) {
      refinedLatex = refinedLatex.replace(/```(?:latex)?/g, '').trim();
    }

    if (!refinedLatex.trim()) {
      throw new Error('Received empty response from the AI refinement engine.');
    }

    return NextResponse.json({ success: true, code: refinedLatex });
  } catch (err) {
    console.error('[/api/resume/refine]', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
