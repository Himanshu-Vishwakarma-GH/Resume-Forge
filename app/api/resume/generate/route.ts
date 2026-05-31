/**
 * POST /api/resume/generate
 *
 * Core AI engine:
 *  1. Load user profile from Firestore (LinkedIn + deep-scanned GitHub repos)
 *  2. Select the most JD-relevant repos using scoreRepoRelevance()
 *  3. Analyze JD vs profile → detect gaps
 *  4. Return either: { mode: 'interview', questions: [...] }
 *               or: { mode: 'latex', code: '...' }
 */
import { NextRequest, NextResponse } from 'next/server';
import { verifyIdToken, adminDb } from '@/lib/firebase-admin';
import { callOpenRouter, extractJSON } from '@/lib/openrouter';
import { generateLaTeXResume, ResumeData } from '@/lib/latex-templates';
import { selectRelevantRepos, formatReposForLLM, type GitHubRepo } from '@/lib/github';
import type { LinkedInProfile } from '@/lib/pdf-parser';

export const runtime    = 'nodejs';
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

    const { jobDescription } = await req.json();
    if (!jobDescription?.trim()) {
      return NextResponse.json({ error: 'jobDescription is required' }, { status: 400 });
    }

    // ── Load profile from Firestore ──
    const db       = adminDb();
    const userDoc  = await db.collection('users').doc(uid).get();
    const userData = userDoc.data() ?? {};

    const linkedinProfile: LinkedInProfile | null = userData.linkedinProfile ?? null;
    // Filter repositories to only active ones
    const allGithubRepos: GitHubRepo[]            = (userData.githubRepos     ?? []).filter((r: any) => r.active !== false);
    const githubLogin: string                     = userData.github?.login   ?? '';

    // ── Step 1: Quick keyword extraction from JD (cheap call) ──
    const jdKeywords = await extractJDKeywords(jobDescription);

    // ── Step 2: Select top JD-relevant repos using deep scan data ──
    const relevantRepos = selectRelevantRepos(allGithubRepos, jdKeywords, 8);

    // ── Step 3: Gap Analysis ──
    const gapResult = await analyzeGaps(jobDescription, linkedinProfile, relevantRepos, jdKeywords);

    if (gapResult.hasGaps && gapResult.questions.length > 0) {
      return NextResponse.json({
        mode:      'interview',
        questions: gapResult.questions,
        jdSummary: gapResult.jdSummary,
        seniority: gapResult.seniority,
        jdKeywords,
      });
    }

    // ── Step 4: Generate LaTeX ──
    const latex = await generateResume({
      jobDescription,
      linkedinProfile,
      relevantRepos,
      allRepos: allGithubRepos,
      githubLogin,
      answers:    [],
      seniority:  gapResult.seniority,
      jdKeywords,
      uid,
    });

    return NextResponse.json({ mode: 'latex', code: latex, jdKeywords });
  } catch (err) {
    console.error('[/api/resume/generate]', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Fast keyword extraction — cheap single call.
 */
async function extractJDKeywords(jd: string): Promise<string[]> {
  const result = await callOpenRouter({
    messages: [{
      role: 'user',
      content: `Extract the top 20 technical keywords from this job description.
Return ONLY a JSON array of strings, no markdown.
JD: ${jd.slice(0, 2000)}`,
    }],
    temperature:     0.1,
    max_tokens:      300,
    response_format: { type: 'json_object' },
  });

  try {
    const parsed = extractJSON(result.content);
    if (Array.isArray(parsed)) return parsed.slice(0, 20) as string[];
    const obj = parsed as Record<string, unknown>;
    const arr  = obj.keywords ?? obj.skills ?? obj.technologies ?? Object.values(obj)[0];
    return Array.isArray(arr) ? (arr as string[]).slice(0, 20) : [];
  } catch {
    // Fallback: simple extraction
    return jd.match(/\b(React|Vue|Angular|Node|Python|Java|TypeScript|JavaScript|AWS|Docker|Kubernetes|SQL|MongoDB|Redis|GraphQL|REST|CI\/CD|Git|Agile|Machine Learning|AI)\b/g) ?? [];
  }
}

async function analyzeGaps(
  jd:         string,
  profile:    LinkedInProfile | null,
  repos:      GitHubRepo[],
  jdKeywords: string[]
) {
  // Build rich profile summary using deep-scanned repo data
  const repoSummary = repos
    .slice(0, 6)
    .map((r) => {
      const allTech = [
        ...r.techStack.languages,
        ...r.techStack.frameworks,
        ...r.techStack.tools,
        ...r.techStack.databases,
      ].join(', ');
      return `  • ${r.name}: ${r.description || 'No description'} | Stack: ${allTech || r.language}`;
    })
    .join('\n');

  const profileSummary = profile
    ? `Name: ${profile.name}
Current/Recent Roles: ${profile.experience.slice(0, 3).map((e) => `${e.title} at ${e.company}`).join('; ')}
Skills Listed: ${profile.skills.slice(0, 25).join(', ')}
Education: ${profile.education.map((e) => `${e.degree} from ${e.institution}`).join('; ')}
GitHub Repositories (with deep scan):
${repoSummary}`
    : `No LinkedIn profile — GitHub repos only:\n${repoSummary}`;

  const jdKeywordList = jdKeywords.join(', ');

  const prompt = `You are a senior technical recruiter and resume expert.

CANDIDATE PROFILE:
${profileSummary}

JOB DESCRIPTION (key requirements):
${jd.slice(0, 2500)}

DETECTED JD KEYWORDS: ${jdKeywordList}

Perform a gap analysis. Return a JSON object:
{
  "hasGaps": boolean,
  "questions": [
    {
      "text": "string — the target question",
      "suggestions": ["string"] — 3-4 dynamic context-aware suggestion cards (pills) matching this candidate profile to quickly answer this question
    }
  ],
  "jdSummary": "string",
  "seniority": "junior" | "mid" | "senior" | "lead"
}

Gap analysis rules:
- hasGaps = true ONLY if there are genuine MISSING technical competencies critical to this role
- questions: 0–8 targeted questions. Ask ONLY about:
  * Specific experience with required tech that isn't evident from repos/profile
  * Quantifiable achievements (metrics, scale, impact)  
  * Architecture decisions or system design experience
  * Leadership or collaboration context
- Do NOT ask about things clearly demonstrated in their GitHub repos
- Do NOT ask obvious questions (name, email, etc.)
- seniority: estimate from years of experience and complexity of work
- jdSummary: one clear sentence describing the role and company type

Return ONLY valid JSON.`;

  const result = await callOpenRouter({
    messages:        [{ role: 'user', content: prompt }],
    temperature:     0.25,
    max_tokens:      1200,
    response_format: { type: 'json_object' },
  });

  return extractJSON(result.content) as {
    hasGaps:   boolean;
    questions: Array<{ text: string; suggestions: string[] }>;
    jdSummary: string;
    seniority: string;
  };
}

interface GenerateResumeOpts {
  jobDescription: string;
  linkedinProfile: LinkedInProfile | null;
  relevantRepos:   GitHubRepo[];
  allRepos:        GitHubRepo[];
  githubLogin:     string;
  answers:         Array<{ question: string; answer: string }>;
  seniority:       string;
  jdKeywords:      string[];
  uid:             string;
}

async function generateResume(opts: GenerateResumeOpts): Promise<string> {
  const {
    jobDescription, linkedinProfile, relevantRepos, allRepos,
    githubLogin, answers, seniority, jdKeywords, uid,
  } = opts;

  const pageCount = ({ junior: 1, mid: 2, senior: 3, lead: 4 } as Record<string, number>)[seniority] ?? 2;

  const answersText = answers.length
    ? '\n\nCANDIDATE SUPPLEMENTAL ANSWERS:\n' + answers.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join('\n\n')
    : '';

  // ── Build rich GitHub context from deep scans ──
  const richRepoContext = formatReposForLLM(relevantRepos);

  const profileText = linkedinProfile
    ? `Name: ${linkedinProfile.name}
Email: ${linkedinProfile.email}
Phone: ${linkedinProfile.phone}
Headline: ${linkedinProfile.headline}
Summary: ${linkedinProfile.summary}

EXPERIENCE:
${linkedinProfile.experience.map((e) =>
  `${e.title} at ${e.company} (${e.duration})
  ${e.bullets.slice(0, 5).map((b) => `  - ${b}`).join('\n')}`
).join('\n\n')}

EDUCATION:
${linkedinProfile.education.map((e) => `${e.degree} — ${e.institution} (${e.years})`).join('\n')}

SKILLS: ${linkedinProfile.skills.join(', ')}

CERTIFICATIONS: ${linkedinProfile.certifications.map((c) => c.name).join(', ') || 'None'}`
    : 'No LinkedIn profile provided.';

  // ── Load old resume text if available from Firestore ──
  let oldResumeContext = '';
  try {
    const db = adminDb();
    const userDoc = await db.collection('users').doc(uid).get();
    const userData = userDoc.data() ?? {};
    if (userData.oldResumeText) {
      oldResumeContext = `\n\n═══════════════════════════════════════\nCANDIDATE EXISTING/OLD RESUME TEXT (incorporate key projects/metrics from here if relevant):\n${userData.oldResumeText}`;
    }
  } catch (e) {
    console.warn('[generateResume] Failed to fetch old resume context:', e);
  }

  const enhancementPrompt = `You are a world-class technical resume writer who crafts ATS-optimized, STAR-format resumes.

TASK: Generate a JSON object to populate a LaTeX resume template for this specific job.

═══════════════════════════════════════
CANDIDATE LINKEDIN PROFILE:
${profileText}${oldResumeContext}
═══════════════════════════════════════
GITHUB REPOSITORIES (deep-scanned, ${relevantRepos.length} most JD-relevant selected from ${allRepos.length} total):
${richRepoContext}
═══════════════════════════════════════
JOB DESCRIPTION:
${jobDescription.slice(0, 2500)}

TARGET KEYWORDS TO INCORPORATE: ${jdKeywords.join(', ')}
EXPERIENCE LEVEL: ${seniority} (${pageCount} page resume)
${answersText}
═══════════════════════════════════════

Return a JSON object:
{
  "summary": "string — 2-3 impactful sentences tailored to this exact JD. Open with seniority + domain. Include 2-3 JD keywords naturally.",
  
  "selectedSkills": ["string"] — top 18-22 skills most relevant to this JD. Prioritize exact JD keyword matches. Include languages, frameworks, tools, cloud.",
  
  "experienceHighlights": [
    {
      "company": "string",
      "title": "string — tailor job title slightly if it better matches the JD (keep honest)",
      "duration": "string — keep exact from profile",
      "location": "string",
      "bullets": ["string"] — ${pageCount === 1 ? '2-3' : '3-5'} bullets per role.
        Each bullet MUST follow STAR format: action verb + what + how + quantified result.
        Incorporate JD keywords naturally. Add metrics where inferable.
        Bad: 'Worked on React app'
        Good: 'Engineered a React + TypeScript dashboard serving 50K daily users, reducing page load time by 40% through code splitting and lazy loading'
    }
  ],
  
  "selectedProjects": [
    {
      "name": "string — use exact repo name",
      "description": "string — 2-3 sentences. What problem it solves, tech used, measurable impact. Use JD keywords.",
      "technologies": ["string"] — list all detected tech stack items,
      "url": "string — GitHub URL"
    }
  ] — select ${pageCount === 1 ? '2' : '4-5'} projects from GitHub repos. Prioritize repos with:
    1. Highest relevance to JD keywords
    2. Complex tech stack matching JD requirements
    3. Clear descriptions/READMEs
    4. Recent activity
}

CRITICAL RULES:
1. Every bullet must start with a strong past-tense action verb
2. Add metrics where reasonable to infer (%, ms, users, requests/sec)
3. Weave JD keywords into experience bullets naturally
4. Project descriptions should sound like resume achievements, not README intros
5. Do NOT attempt to escape LaTeX special characters (like &, %, _, #) yourself. Always output clean, raw plain-text as the backend templating engine handles all LaTeX escaping.
6. Return ONLY valid JSON — no markdown, no explanation`;

  const aiResult = await callOpenRouter({
    messages:        [{ role: 'user', content: enhancementPrompt }],
    temperature:     0.4,
    max_tokens:      5000,
    response_format: { type: 'json_object' },
  });

  const enhanced = extractJSON(aiResult.content) as {
    summary:               string;
    selectedSkills:        string[];
    experienceHighlights:  LinkedInProfile['experience'];
    selectedProjects:      ResumeData['projects'];
  };

  // ── Build final resume data ──
  const resumeData: ResumeData = {
    name:    linkedinProfile?.name ?? '',
    email:   linkedinProfile?.email ?? '',
    phone:   linkedinProfile?.phone ?? '',
    linkedin: linkedinProfile?.linkedin ?? '',
    github:  githubLogin ? `https://github.com/${githubLogin}` : '',
    summary:  enhanced.summary ?? '',
    experience:    enhanced.experienceHighlights ?? linkedinProfile?.experience ?? [],
    education:     linkedinProfile?.education ?? [],
    skills:        enhanced.selectedSkills ?? [],
    projects:      (enhanced.selectedProjects ?? []).slice(0, pageCount === 1 ? 2 : 5),
    certifications: linkedinProfile?.certifications ?? [],
    pageCount:     pageCount as 1 | 2 | 3 | 4,
  };

  const latex = generateLaTeXResume(resumeData);

  // ── Save to Firestore history ──
  try {
    const db = adminDb();
    await db.collection('users').doc(uid).collection('history').add({
      createdAt:      new Date().toISOString(),
      jdSnippet:      jobDescription.slice(0, 200),
      latex,
      seniority,
      jdKeywords,
      reposUsed:      relevantRepos.map((r) => r.name),
    });
  } catch (e) {
    console.warn('[history save]', e);
  }

  return latex;
}

// Export for /api/resume/answer
export { generateResume };
