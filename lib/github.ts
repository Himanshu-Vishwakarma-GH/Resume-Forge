/**
 * GitHub Deep Repository Scanner
 * SERVER-SIDE ONLY — uses GitHub OAuth access token with 'repo' scope.
 *
 * Performs a multi-pass analysis of each repository:
 *  1. Fetch repo list (sorted by recency + stars)
 *  2. Per repo: language breakdown, file tree, dependency manifests, README
 *  3. Classify tech stack (languages, frameworks, tools)
 *  4. Build AI-ready rich context string per repo
 */

// ── Types ──────────────────────────────────────────────────────────────────

export interface GitHubRepo {
  name:         string;
  fullName:     string;
  description:  string;
  url:          string;
  language:     string;        // Primary language
  languages:    Record<string, number>; // All languages + byte counts
  stars:        number;
  forks:        number;
  topics:       string[];
  readme:       string;        // First 800 chars of README
  techStack:    TechStack;     // Extracted from manifests
  keyFiles:     KeyFile[];     // Important files found
  isPrivate:    boolean;
  pushedAt:     string;
  createdAt:    string;
  aiContext:    string;        // Pre-built LLM-ready context string
}

export interface TechStack {
  languages:  string[];
  frameworks: string[];
  tools:      string[];
  databases:  string[];
  cloud:      string[];
  testing:    string[];
  raw:        string;          // Full manifest content (truncated)
}

export interface KeyFile {
  path:    string;
  type:    'manifest' | 'config' | 'main' | 'readme';
  content: string; // First 400 chars
}

export interface DeepScanResult {
  repos:        GitHubRepo[];
  scannedCount: number;
  login:        string;
}

// ── Cache ──────────────────────────────────────────────────────────────────

interface CacheEntry { data: DeepScanResult; expiresAt: number; }
const scanCache = new Map<string, CacheEntry>();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

const GH_HEADERS = (token: string) => ({
  Authorization:  `token ${token}`,
  Accept:         'application/vnd.github.v3+json',
  'User-Agent':   'ResumeForge/1.0',
});

// ── Main Export ────────────────────────────────────────────────────────────

/**
 * Full deep-scan of user's GitHub repositories.
 * Returns enriched repo data suitable for AI analysis.
 */
export async function deepScanGitHubRepos(accessToken: string): Promise<DeepScanResult> {
  // Cache hit
  const cached = scanCache.get(accessToken);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const headers = GH_HEADERS(accessToken);

  // ── Step 1: Fetch authenticated user's repos ──
  const reposRes = await fetch(
    'https://api.github.com/user/repos?per_page=100&sort=pushed&affiliation=owner',
    { headers }
  );

  if (!reposRes.ok) {
    throw new Error(`GitHub API error fetching repos: ${reposRes.status}`);
  }

  const rawRepos: RawGitHubRepo[] = await reposRes.json();

  // Get authenticated user login
  const login = rawRepos[0]?.owner?.login ?? '';

  // ── Step 2: Score repos and pick top 25 for deep scan ──
  // Scoring: recency + stars + has description
  const scored = rawRepos.map((r) => ({
    repo:  r,
    score: r.stargazers_count * 3
          + (r.description ? 5 : 0)
          + (r.topics?.length ?? 0) * 2
          + Math.max(0, 10 - Math.floor((Date.now() - new Date(r.pushed_at).getTime()) / (1000 * 60 * 60 * 24 * 30))),
  }));
  scored.sort((a, b) => b.score - a.score);

  const topRepos = scored.slice(0, 25).map((s) => s.repo);

  // ── Step 3: Deep-scan each repo in parallel (batched to avoid rate limits) ──
  const BATCH_SIZE = 5;
  const scannedRepos: GitHubRepo[] = [];

  for (let i = 0; i < topRepos.length; i += BATCH_SIZE) {
    const batch = topRepos.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map((repo) => deepScanRepo(repo, headers))
    );
    scannedRepos.push(...results);
  }

  const result: DeepScanResult = {
    repos:        scannedRepos,
    scannedCount: scannedRepos.length,
    login,
  };

  // Cache
  scanCache.set(accessToken, { data: result, expiresAt: Date.now() + CACHE_TTL });

  return result;
}

async function harvestCodeSignatures(
  fullName: string,
  tree: string[],
  headers: Record<string, string>
): Promise<string> {
  const ENTRY_FILES = [
    'main.py',
    'app.py',
    'src/main.ts',
    'src/main.js',
    'src/App.tsx',
    'src/App.js',
    'src/index.ts',
    'src/index.js',
    'index.ts',
    'index.js',
    'main.go',
    'src/lib.rs',
  ];

  // Find the first matching entry file
  const entryFile = tree.find((path) =>
    ENTRY_FILES.some((f) => path === f || path.endsWith('/' + f))
  );

  if (!entryFile) return '';

  try {
    const res = await fetch(
      `https://api.github.com/repos/${fullName}/contents/${entryFile}`,
      { headers }
    );
    if (!res.ok) return '';
    const data = await res.json();
    if (Array.isArray(data) || !data.content) return '';

    const content = Buffer.from(data.content, 'base64').toString('utf8');
    const lines = content.split(/\r?\n/);
    const signatures: string[] = [];

    // Match signature patterns: export, class, def, func, fn, function
    const SIGNATURE_REGEX = /^(export\s+(const|let|var|function|class|interface|type)\s+\w+|class\s+\w+|def\s+\w+\(|func\s+\w+\(|fn\s+\w+\(|function\s+\w+\()/;

    for (const line of lines) {
      const trimmed = line.trim();
      if (SIGNATURE_REGEX.test(trimmed)) {
        const clean = trimmed.replace(/\s*\{?\s*$/, '').trim();
        signatures.push(clean);
        if (signatures.length >= 8) break;
      }
    }

    if (signatures.length === 0) return '';
    return `[${entryFile}]:\n  ` + signatures.map((s) => `• ${s}`).join('\n  ');
  } catch (err) {
    console.error(`[harvestCodeSignatures] Failed for ${entryFile} in ${fullName}:`, err);
    return '';
  }
}

/**
 * Deep-scan a single repository.
 */
async function deepScanRepo(repo: RawGitHubRepo, headers: Record<string, string>): Promise<GitHubRepo> {
  const fullName = repo.full_name;

  // Run all fetches concurrently
  const [languages, readme, fileTree] = await Promise.allSettled([
    fetchLanguages(fullName, headers),
    fetchReadme(fullName, headers),
    fetchFileTree(fullName, repo.default_branch ?? 'main', headers),
  ]);

  const langData = languages.status === 'fulfilled' ? languages.value : {};
  const readmeText = readme.status === 'fulfilled' ? readme.value : '';
  const tree = fileTree.status === 'fulfilled' ? fileTree.value : [];

  // ── Extract key manifest files ──
  const keyFiles = await fetchKeyFiles(fullName, tree, headers);

  // ── Harvest code signatures ──
  const codeSignatures = await harvestCodeSignatures(fullName, tree, headers);

  // ── Build tech stack ──
  const techStack = buildTechStack(langData, keyFiles, repo.topics ?? []);

  // ── Build AI context string ──
  const aiContext = buildAIContext(repo, langData, readmeText, techStack, keyFiles, codeSignatures);

  return {
    name:        repo.name,
    fullName:    repo.full_name,
    description: repo.description ?? '',
    url:         repo.html_url,
    language:    repo.language ?? '',
    languages:   langData,
    stars:       repo.stargazers_count,
    forks:       repo.forks_count,
    topics:      repo.topics ?? [],
    readme:      readmeText.slice(0, 800),
    techStack,
    keyFiles,
    isPrivate:   repo.private,
    pushedAt:    repo.pushed_at,
    createdAt:   repo.created_at,
    aiContext,
  };
}

// ── Fetch Helpers ──────────────────────────────────────────────────────────

async function fetchLanguages(
  fullName: string,
  headers: Record<string, string>
): Promise<Record<string, number>> {
  const res = await fetch(`https://api.github.com/repos/${fullName}/languages`, { headers });
  if (!res.ok) return {};
  return res.json();
}

async function fetchReadme(
  fullName: string,
  headers: Record<string, string>
): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${fullName}/readme`, { headers });
  if (!res.ok) return '';
  const data = await res.json();
  const decoded = Buffer.from(data.content ?? '', 'base64').toString('utf8');
  // Strip markdown formatting for cleaner AI context
  return decoded
    .replace(/!\[.*?\]\(.*?\)/g, '')   // images
    .replace(/\[([^\]]+)\]\(.*?\)/g, '$1') // links → text
    .replace(/#{1,6}\s/g, '')          // headers
    .replace(/`{3}[\s\S]*?`{3}/g, '')  // code blocks
    .replace(/\*\*(.*?)\*\*/g, '$1')   // bold
    .replace(/\*(.*?)\*/g, '$1')       // italic
    .replace(/\n{3,}/g, '\n\n')        // extra newlines
    .trim()
    .slice(0, 1000);
}

async function fetchFileTree(
  fullName: string,
  branch: string,
  headers: Record<string, string>
): Promise<string[]> {
  const res = await fetch(
    `https://api.github.com/repos/${fullName}/git/trees/${branch}?recursive=1`,
    { headers }
  );
  if (!res.ok) return [];
  const data = await res.json();
  return (data.tree ?? [])
    .filter((f: { type: string }) => f.type === 'blob')
    .map((f: { path: string }) => f.path)
    .slice(0, 500); // Cap to prevent huge trees
}

// Files to look for in priority order
const MANIFEST_FILES = [
  // JavaScript / Node
  'package.json',
  'package-lock.json',
  // Python
  'requirements.txt',
  'requirements-dev.txt',
  'Pipfile',
  'pyproject.toml',
  'setup.py',
  // Rust
  'Cargo.toml',
  // Go
  'go.mod',
  // Java / Kotlin
  'build.gradle',
  'build.gradle.kts',
  'pom.xml',
  // Ruby
  'Gemfile',
  // PHP
  'composer.json',
  // .NET
  '*.csproj',
  '*.fsproj',
  // Docker / Infra
  'Dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  // CI/CD
  '.github/workflows',
  '.gitlab-ci.yml',
  'Jenkinsfile',
  // Config
  'vercel.json',
  'netlify.toml',
  'terraform.tf',
  'main.tf',
  // Framework-specific
  'next.config.js',
  'next.config.ts',
  'vite.config.ts',
  'vite.config.js',
  'angular.json',
  'vue.config.js',
  'nuxt.config.ts',
  'svelte.config.js',
];

async function fetchKeyFiles(
  fullName: string,
  tree: string[],
  headers: Record<string, string>
): Promise<KeyFile[]> {
  const found: { path: string; type: KeyFile['type'] }[] = [];

  // Match files from tree
  for (const manifest of MANIFEST_FILES) {
    const isPattern = manifest.includes('*');
    const match = isPattern
      ? tree.find((f) => f.endsWith(manifest.replace('*', '')))
      : tree.find((f) => f === manifest || f.endsWith(`/${manifest}`));

    if (match) {
      found.push({ path: match, type: 'manifest' });
      if (found.length >= 6) break; // Cap at 6 key files
    }
  }

  // Fetch content of found files
  const contents = await Promise.allSettled(
    found.map(async ({ path, type }) => {
      const res = await fetch(
        `https://api.github.com/repos/${fullName}/contents/${path}`,
        { headers }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const content = Array.isArray(data)
        ? '' // it's a directory
        : Buffer.from(data.content ?? '', 'base64').toString('utf8').slice(0, 1500);
      return { path, type, content } as KeyFile;
    })
  );

  return contents
    .filter((r): r is PromiseFulfilledResult<KeyFile | null> => r.status === 'fulfilled' && r.value !== null)
    .map((r) => r.value as KeyFile);
}

// ── Tech Stack Builder ─────────────────────────────────────────────────────

const FRAMEWORK_PATTERNS: Array<{ pattern: RegExp; name: string; category: keyof TechStack }> = [
  // Frontend frameworks
  { pattern: /"react"/,           name: 'React',        category: 'frameworks' },
  { pattern: /"next"/,            name: 'Next.js',      category: 'frameworks' },
  { pattern: /"vue"/,             name: 'Vue.js',       category: 'frameworks' },
  { pattern: /"angular"/,         name: 'Angular',      category: 'frameworks' },
  { pattern: /"svelte"/,          name: 'Svelte',       category: 'frameworks' },
  { pattern: /"nuxt"/,            name: 'Nuxt.js',      category: 'frameworks' },
  { pattern: /"remix"/,           name: 'Remix',        category: 'frameworks' },
  // Backend frameworks
  { pattern: /"express"/,         name: 'Express.js',   category: 'frameworks' },
  { pattern: /"fastapi"/i,        name: 'FastAPI',      category: 'frameworks' },
  { pattern: /"django"/i,         name: 'Django',       category: 'frameworks' },
  { pattern: /"flask"/i,          name: 'Flask',        category: 'frameworks' },
  { pattern: /"spring"/i,         name: 'Spring',       category: 'frameworks' },
  { pattern: /"rails"/i,          name: 'Rails',        category: 'frameworks' },
  { pattern: /"nestjs"/i,         name: 'NestJS',       category: 'frameworks' },
  { pattern: /"fastify"/,         name: 'Fastify',      category: 'frameworks' },
  // AI/ML
  { pattern: /"tensorflow"/,      name: 'TensorFlow',   category: 'frameworks' },
  { pattern: /"torch"/,           name: 'PyTorch',      category: 'frameworks' },
  { pattern: /"transformers"/,    name: 'HuggingFace',  category: 'frameworks' },
  { pattern: /"langchain"/i,      name: 'LangChain',    category: 'frameworks' },
  { pattern: /"openai"/,          name: 'OpenAI SDK',   category: 'frameworks' },
  { pattern: /"scikit-learn"/,    name: 'scikit-learn', category: 'frameworks' },
  // Databases
  { pattern: /"mongoose"/,        name: 'MongoDB',      category: 'databases'  },
  { pattern: /"pg"|"postgres"/,   name: 'PostgreSQL',   category: 'databases'  },
  { pattern: /"mysql2?"/,         name: 'MySQL',        category: 'databases'  },
  { pattern: /"redis"/i,          name: 'Redis',        category: 'databases'  },
  { pattern: /"prisma"/,          name: 'Prisma',       category: 'databases'  },
  { pattern: /"drizzle-orm"/,     name: 'Drizzle',      category: 'databases'  },
  { pattern: /"firebase"/,        name: 'Firebase',     category: 'databases'  },
  { pattern: /"supabase"/,        name: 'Supabase',     category: 'databases'  },
  // Cloud / DevOps
  { pattern: /aws-sdk|@aws-sdk/,  name: 'AWS SDK',      category: 'cloud'      },
  { pattern: /"@google-cloud"/,   name: 'GCP',          category: 'cloud'      },
  { pattern: /"@azure"/,          name: 'Azure',        category: 'cloud'      },
  { pattern: /Dockerfile/i,       name: 'Docker',       category: 'tools'      },
  { pattern: /kubernetes|kubectl/i, name: 'Kubernetes', category: 'tools'      },
  { pattern: /terraform/i,        name: 'Terraform',    category: 'cloud'      },
  // Testing
  { pattern: /"jest"/,            name: 'Jest',         category: 'testing'    },
  { pattern: /"vitest"/,          name: 'Vitest',       category: 'testing'    },
  { pattern: /"pytest"/,          name: 'pytest',       category: 'testing'    },
  { pattern: /"cypress"/,         name: 'Cypress',      category: 'testing'    },
  { pattern: /"playwright"/,      name: 'Playwright',   category: 'testing'    },
  // Styling
  { pattern: /"tailwindcss"/,     name: 'Tailwind CSS', category: 'frameworks' },
  { pattern: /"styled-components"/, name: 'Styled Components', category: 'frameworks' },
  // State management
  { pattern: /"@reduxjs\/toolkit"/, name: 'Redux Toolkit', category: 'frameworks' },
  { pattern: /"zustand"/,         name: 'Zustand',      category: 'frameworks' },
  // Tools
  { pattern: /"graphql"/,         name: 'GraphQL',      category: 'tools'      },
  { pattern: /"trpc"/i,           name: 'tRPC',         category: 'tools'      },
  { pattern: /"stripe"/,          name: 'Stripe',       category: 'tools'      },
];

function buildTechStack(
  languages: Record<string, number>,
  keyFiles: KeyFile[],
  topics: string[]
): TechStack {
  const stack: TechStack = {
    languages:  [],
    frameworks: [],
    tools:      [],
    databases:  [],
    cloud:      [],
    testing:    [],
    raw:        '',
  };

  // Languages from GitHub API
  stack.languages = Object.keys(languages);

  // Combine all manifest content
  const allContent = keyFiles.map((f) => f.content).join('\n');
  stack.raw = allContent.slice(0, 2000);

  // Detect frameworks/tools from file content
  const detected = new Set<string>();
  for (const { pattern, name, category } of FRAMEWORK_PATTERNS) {
    if (pattern.test(allContent) || topics.some((t) => pattern.test(t))) {
      if (!detected.has(name)) {
        detected.add(name);
        if (Array.isArray(stack[category])) {
          (stack[category] as string[]).push(name);
        }
      }
    }
  }

  // Add topics as additional tools context
  const techTopics = topics.filter((t) =>
    !['awesome', 'tutorial', 'demo', 'example', 'learning'].includes(t.toLowerCase())
  );
  for (const topic of techTopics) {
    const capitalized = topic.charAt(0).toUpperCase() + topic.slice(1);
    if (!detected.has(capitalized) && stack.tools.length < 10) {
      stack.tools.push(capitalized);
    }
  }

  return stack;
}

// ── AI Context Builder ─────────────────────────────────────────────────────

function buildAIContext(
  repo: RawGitHubRepo,
  languages: Record<string, number>,
  readme: string,
  techStack: TechStack,
  keyFiles: KeyFile[],
  codeSignatures?: string
): string {
  const totalBytes  = Object.values(languages).reduce((a, b) => a + b, 0);
  const langPercent = Object.entries(languages)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([l, b]) => `${l} (${Math.round((b / totalBytes) * 100)}%)`)
    .join(', ');

  const allTech = [
    ...techStack.languages,
    ...techStack.frameworks,
    ...techStack.tools,
    ...techStack.databases,
    ...techStack.cloud,
    ...techStack.testing,
  ].filter(Boolean);

  const manifestSummary = keyFiles
    .slice(0, 3)
    .map((f) => `  [${f.path}]: ${f.content.slice(0, 300).replace(/\n/g, ' ')}`)
    .join('\n');

  return `
REPOSITORY: ${repo.full_name}
Description: ${repo.description ?? 'No description'}
Language breakdown: ${langPercent || repo.language || 'Unknown'}
Stars: ${repo.stargazers_count} | Forks: ${repo.forks_count}
Last active: ${new Date(repo.pushed_at).toLocaleDateString()}
${repo.topics?.length ? `Topics: ${repo.topics.join(', ')}` : ''}

Tech stack detected:
  Languages:  ${techStack.languages.join(', ') || 'Unknown'}
  Frameworks: ${techStack.frameworks.join(', ') || 'None detected'}
  Tools:      ${techStack.tools.join(', ') || 'None detected'}
  Databases:  ${techStack.databases.join(', ') || 'None detected'}
  Cloud:      ${techStack.cloud.join(', ') || 'None detected'}
  Testing:    ${techStack.testing.join(', ') || 'None detected'}

All technologies: ${allTech.join(', ') || 'See language breakdown'}

${readme ? `README summary:\n${readme.slice(0, 400)}` : ''}

${manifestSummary ? `Key files:\n${manifestSummary}` : ''}

${codeSignatures ? `Code signatures harvested:\n${codeSignatures}` : ''}
`.trim();
}

// ── JD Relevance Scorer ────────────────────────────────────────────────────

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Score a repo against a list of JD keywords.
 * Returns a relevance score (higher = more relevant).
 */
export function scoreRepoRelevance(repo: GitHubRepo, jdKeywords: string[]): number {
  const searchText = repo.aiContext.toLowerCase();
  let score = repo.stars * 0.1; // Base: stars

  for (const kw of jdKeywords) {
    const kwLower = kw.toLowerCase();
    const count = (searchText.match(new RegExp(escapeRegExp(kwLower), 'g')) ?? []).length;
    score += count * 8;
  }

  // Bonus for recent activity
  const daysSincePush = (Date.now() - new Date(repo.pushedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (daysSincePush < 30)  score += 15;
  if (daysSincePush < 180) score += 8;

  // Bonus for richer content
  if (repo.techStack.frameworks.length > 0) score += 5;
  if (repo.keyFiles.length > 0)            score += 3;
  if (repo.description)                     score += 4;
  if (repo.stars > 5)                       score += 5;

  return score;
}

/**
 * Select the most JD-relevant repos from the scanned list.
 * Returns top N repos sorted by relevance.
 */
export function selectRelevantRepos(
  repos: GitHubRepo[],
  jdKeywords: string[],
  topN: number = 8
): GitHubRepo[] {
  const scored = repos
    .map((r) => ({ repo: r, score: scoreRepoRelevance(r, jdKeywords) }))
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topN).map((s) => s.repo);
}

/**
 * Format repos for LLM context (concise but rich).
 */
export function formatReposForLLM(repos: GitHubRepo[]): string {
  return repos
    .map((r, i) => `--- Repo ${i + 1}: ${r.fullName} ---\n${r.aiContext}`)
    .join('\n\n');
}

// Backward-compat alias used in other files
export async function fetchGitHubRepos(accessToken: string): Promise<GitHubRepo[]> {
  const result = await deepScanGitHubRepos(accessToken);
  return result.repos;
}

// ── Raw GitHub API Types ───────────────────────────────────────────────────

interface RawGitHubRepo {
  name:              string;
  full_name:         string;
  description:       string | null;
  html_url:          string;
  language:          string | null;
  stargazers_count:  number;
  forks_count:       number;
  topics:            string[];
  private:           boolean;
  pushed_at:         string;
  created_at:        string;
  default_branch:    string;
  owner: {
    login: string;
  };
}
