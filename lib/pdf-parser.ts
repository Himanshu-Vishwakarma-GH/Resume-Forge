/**
 * LinkedIn PDF text parser (SERVER-SIDE ONLY via API route).
 * Extracts structured sections from a LinkedIn "Save to PDF" export.
 */

export interface LinkedInProfile {
  name: string;
  headline: string;
  location: string;
  summary: string;
  email: string;
  phone: string;
  linkedin: string;
  experience: WorkEntry[];
  education: EducationEntry[];
  skills: string[];
  projects: ProjectEntry[];
  certifications: CertEntry[];
  languages: string[];
  rawText: string;
}

export interface WorkEntry {
  company: string;
  title: string;
  duration: string;
  location: string;
  bullets: string[];
}

export interface EducationEntry {
  institution: string;
  degree: string;
  field: string;
  years: string;
  gpa?: string;
}

export interface ProjectEntry {
  name: string;
  description: string;
  technologies: string[];
}

import { callOpenRouter, extractJSON } from './openrouter';

export interface CertEntry {
  name: string;
  issuer: string;
  date: string;
}

function segmentResumeText(rawText: string) {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const segments: Record<string, string[]> = {
    contact: [],
    summary: [],
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
  };

  let activeSegment = 'contact';

  const EXPERIENCE_REGEX = /^(experience|work experience|employment history|professional experience|work history|employment|history)$/i;
  const EDUCATION_REGEX = /^(education|academic background|academics|academic history|university|qualifications)$/i;
  const SKILLS_REGEX = /^(skills|technical skills|skills & expertise|technologies|competencies|expertise|skills summary)$/i;
  const PROJECTS_REGEX = /^(projects|personal projects|key projects|academic projects|software projects)$/i;
  const CERTS_REGEX = /^(certifications|licenses & certifications|credentials|courses|certifications & licenses|awards)$/i;
  const SUMMARY_REGEX = /^(summary|professional summary|about me|about|profile|objective|career objective)$/i;

  for (const line of lines) {
    const cleanLine = line.replace(/^[#*\s-]+|[#*\s:-]+$/g, '').trim();
    if (EXPERIENCE_REGEX.test(cleanLine)) {
      activeSegment = 'experience';
      continue;
    } else if (EDUCATION_REGEX.test(cleanLine)) {
      activeSegment = 'education';
      continue;
    } else if (SKILLS_REGEX.test(cleanLine)) {
      activeSegment = 'skills';
      continue;
    } else if (PROJECTS_REGEX.test(cleanLine)) {
      activeSegment = 'projects';
      continue;
    } else if (CERTS_REGEX.test(cleanLine)) {
      activeSegment = 'certifications';
      continue;
    } else if (SUMMARY_REGEX.test(cleanLine)) {
      activeSegment = 'summary';
      continue;
    }

    segments[activeSegment].push(line);
  }

  return {
    contact: segments.contact.join('\n'),
    summary: segments.summary.join('\n'),
    experience: segments.experience.join('\n'),
    education: segments.education.join('\n'),
    skills: segments.skills.join('\n'),
    projects: segments.projects.join('\n'),
    certifications: segments.certifications.join('\n'),
  };
}

/**
 * Universal Fallback Parser: Uses OpenRouter to parse standard (non-LinkedIn) resumes
 * and maps them neatly into the same structured profile schema.
 */
export async function parseGeneralResumeText(rawText: string): Promise<LinkedInProfile> {
  const segments = segmentResumeText(rawText);

  const prompt = `You are a precise technical resume parsing assistant. Extract structured candidate details from the following segmented resume text.

--- CONTACT & HEADLINE SECTION ---
${segments.contact}

--- SUMMARY SECTION ---
${segments.summary}

--- EXPERIENCE SECTION ---
${segments.experience}

--- EDUCATION SECTION ---
${segments.education}

--- TECHNICAL SKILLS SECTION ---
${segments.skills}

--- PROJECTS SECTION ---
${segments.projects}

--- CERTIFICATIONS SECTION ---
${segments.certifications}

--- REQUIREMENTS ---
1. Extract name, headline, location, phone, email, and linkedin strictly from the CONTACT & HEADLINE and SUMMARY sections if present.
2. Under experience, extract list of jobs with company name, job title, duration, location, and key metric-focused bullets.
3. Under education, extract school name, degree, field of study, and years.
4. Extract skills as a flat array of strings from TECHNICAL SKILLS.
5. Extract projects and certifications into their respective arrays.

Return ONLY a JSON object matching this TypeScript structure:
{
  "name": "string",
  "headline": "string",
  "location": "string",
  "summary": "string",
  "email": "string",
  "phone": "string",
  "linkedin": "string",
  "experience": [
    {
      "company": "string",
      "title": "string",
      "duration": "string",
      "location": "string",
      "bullets": ["string"]
    }
  ],
  "education": [
    {
      "institution": "string",
      "degree": "string",
      "field": "string",
      "years": "string"
    }
  ],
  "skills": ["string"],
  "projects": [
    {
      "name": "string",
      "description": "string",
      "technologies": ["string"]
    }
  ],
  "certifications": [
    {
      "name": "string",
      "issuer": "string",
      "date": "string"
    }
  ],
  "languages": ["string"]
}

Return ONLY valid JSON. Do not wrap in markdown or include extra text.`;

  try {
    const result = await callOpenRouter({
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
      max_tokens: 2200,
      response_format: { type: 'json_object' }
    });

    const parsed = extractJSON(result.content) as any;
    return {
      name: parsed.name ?? '',
      headline: parsed.headline ?? '',
      location: parsed.location ?? '',
      summary: parsed.summary ?? '',
      email: parsed.email ?? '',
      phone: parsed.phone ?? '',
      linkedin: parsed.linkedin ?? '',
      experience: Array.isArray(parsed.experience) ? parsed.experience : [],
      education: Array.isArray(parsed.education) ? parsed.education : [],
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      certifications: Array.isArray(parsed.certifications) ? parsed.certifications : [],
      languages: Array.isArray(parsed.languages) ? parsed.languages : [],
      rawText
    };
  } catch (e) {
    console.error('[parseGeneralResumeText] Failed to parse LLM response, falling back to basic parse:', e);
    return parseLinkedInText(rawText);
  }
}

/**
 * Parse raw PDF text into a structured LinkedInProfile object.
 * LinkedIn PDF exports follow a consistent section structure.
 */
export function parseLinkedInText(rawText: string): LinkedInProfile {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const profile: LinkedInProfile = {
    name: '',
    headline: '',
    location: '',
    summary: '',
    email: '',
    phone: '',
    linkedin: '',
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    languages: [],
    rawText,
  };

  // ── Extract name (first non-empty line usually) ──
  profile.name = lines[0] ?? '';
  if (lines[1] && !isSectionHeader(lines[1])) {
    profile.headline = lines[1];
  }

  // ── Extract contact info ──
  const emailMatch = rawText.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
  if (emailMatch) profile.email = emailMatch[0];

  const phoneMatch = rawText.match(/(\+?\d[\d\s\-().]{7,15}\d)/);
  if (phoneMatch) profile.phone = phoneMatch[0];

  const linkedinMatch = rawText.match(/linkedin\.com\/in\/[\w-]+/i);
  if (linkedinMatch) profile.linkedin = `https://${linkedinMatch[0]}`;

  // ── Section detection ──
  let currentSection = '';
  let currentWork: WorkEntry | null = null;
  let currentEdu: EducationEntry | null = null;
  let summaryLines: string[] = [];
  const skillLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sectionKey = getSectionKey(line);

    if (sectionKey) {
      // Flush in-progress entries
      if (currentWork) { profile.experience.push(currentWork); currentWork = null; }
      if (currentEdu)  { profile.education.push(currentEdu);   currentEdu = null;  }
      currentSection = sectionKey;
      continue;
    }

    switch (currentSection) {
      case 'summary':
        summaryLines.push(line);
        break;

      case 'experience': {
        // Heuristic: detect "Company\nTitle\nDuration" pattern
        const durationMatch = line.match(/(\w+ \d{4})\s*[-–]\s*(Present|\w+ \d{4})/i);
        if (durationMatch) {
          if (currentWork) profile.experience.push(currentWork);
          // Look back for company + title
          const company = lines[i - 2] ?? '';
          const title   = lines[i - 1] ?? '';
          const loc     = lines[i + 1] && !lines[i + 1].match(/^\d/) ? lines[i + 1] : '';
          currentWork = { company, title, duration: line, location: loc, bullets: [] };
        } else if (currentWork && line.startsWith('·')) {
          currentWork.bullets.push(line.replace(/^·\s*/, ''));
        } else if (currentWork && line.length > 40) {
          currentWork.bullets.push(line);
        }
        break;
      }

      case 'education': {
        const yearMatch = line.match(/(\d{4})\s*[-–]\s*(\d{4}|Present)/i);
        if (yearMatch) {
          if (currentEdu) profile.education.push(currentEdu);
          currentEdu = {
            institution: lines[i - 1] ?? '',
            degree: '',
            field: '',
            years: line,
          };
        } else if (currentEdu && !currentEdu.degree && line.match(/bachelor|master|phd|b\.|m\.|b\.s|m\.s|b\.e|m\.e/i)) {
          const parts = line.split(/,\s*/);
          currentEdu.degree = parts[0] ?? line;
          currentEdu.field  = parts[1] ?? '';
        }
        break;
      }

      case 'skills':
        skillLines.push(line);
        break;

      case 'certifications': {
        if (line.length > 3 && !line.match(/^(issued|credential)/i)) {
          const cert: CertEntry = { name: line, issuer: lines[i + 1] ?? '', date: lines[i + 2] ?? '' };
          profile.certifications.push(cert);
        }
        break;
      }
    }
  }

  // Flush last entries
  if (currentWork) profile.experience.push(currentWork);
  if (currentEdu)  profile.education.push(currentEdu);

  profile.summary = summaryLines.join(' ').slice(0, 1000);

  // Parse skills — usually comma or bullet separated
  const skillsRaw = skillLines.join(' ');
  profile.skills = skillsRaw
    .split(/[,·\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.length < 60);

  return profile;
}

const SECTION_MAP: Record<string, string> = {
  'summary':         'summary',
  'about':           'summary',
  'experience':      'experience',
  'work experience': 'experience',
  'education':       'education',
  'skills':          'skills',
  'top skills':      'skills',
  'projects':        'projects',
  'certifications':  'certifications',
  'licenses & certifications': 'certifications',
  'languages':       'languages',
  'accomplishments': 'projects',
};

function getSectionKey(line: string): string | null {
  const lower = line.toLowerCase().trim();
  return SECTION_MAP[lower] ?? null;
}

function isSectionHeader(line: string): boolean {
  return getSectionKey(line) !== null;
}
