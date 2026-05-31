'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';

// Monaco editor loaded client-side only
const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false });

const DEFAULT_LATEX = `% Paste your LaTeX resume code here
% or use the Dashboard to generate one automatically

\\documentclass[letterpaper,11pt]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[empty]{fullpage}
\\usepackage{geometry}
\\geometry{top=0.5in, bottom=0.5in, left=0.6in, right=0.6in}
\\usepackage{hyperref}
\\usepackage{enumitem}
\\usepackage{titlesec}

\\begin{document}

\\begin{center}
    {\\Huge \\scshape \\textbf{Your Name}} \\\\
    \\small your.email@example.com $|$ linkedin.com/in/yourhandle $|$ github.com/yourusername
\\end{center}

\\section*{Experience}
\\textbf{Company Name} \\hfill Month Year -- Present \\\\
\\textit{Your Title}
\\begin{itemize}[noitemsep]
    \\item Accomplished [X] by doing [Y] which led to [Z]
    \\item Improved performance by 30\\% through optimization of database queries
\\end{itemize}

\\section*{Education}
\\textbf{University Name} \\hfill Year \\\\
B.S. in Computer Science

\\section*{Skills}
\\textbf{Languages}: Python, TypeScript, Java \\\\
\\textbf{Frameworks}: React, Next.js, FastAPI \\\\
\\textbf{Tools}: Docker, AWS, Git

\\end{document}
`;

type CompileStatus = 'idle' | 'compiling' | 'success' | 'error';

export default function EditorPage() {
  const { user, loading, getIdToken } = useAuth();
  const router = useRouter();

  const [code, setCode]                     = useState(DEFAULT_LATEX);
  const [pdfUrl, setPdfUrl]                 = useState<string | null>(null);
  const [compileStatus, setCompileStatus]   = useState<CompileStatus>('idle');
  const [compileError, setCompileError]     = useState('');
  const [autoCompile, setAutoCompile]       = useState(false);

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auth guard
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [user, loading, router]);

  // Load LaTeX from dashboard session storage
  useEffect(() => {
    const stored = sessionStorage.getItem('rf_latex');
    if (stored) {
      setCode(stored);
      sessionStorage.removeItem('rf_latex');
    }
  }, []);

  // Debounced auto-compile
  useEffect(() => {
    if (!autoCompile) return;
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      compileLatex(code);
    }, 800);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, autoCompile]);

  const compileLatex = async (latexCode: string) => {
    setCompileStatus('compiling');
    setCompileError('');

    try {
      const idToken = await getIdToken();
      const res = await fetch('/api/resume/compile', {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({ latex: latexCode }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Compilation failed');
      }

      // Point iframe directly to server-cached preview (bypasses browser blob sandboxing)
      const url = `${data.previewUrl}&t=${Date.now()}`;
      setPdfUrl(url);
      setCompileStatus('success');
    } catch (err) {
      setCompileStatus('error');
      setCompileError((err as Error).message ?? 'Compilation failed');
    }
  };

  const downloadPdf = () => {
    if (!pdfUrl) return;
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = 'resume.pdf';
    a.click();
  };

  const handleCompile = () => {
    compileLatex(code);
  };

  const statusColors: Record<CompileStatus, string> = {
    idle:      'var(--text-muted)',
    compiling: 'var(--accent-amber)',
    success:   'var(--accent-green)',
    error:     'var(--accent-rose)',
  };

  const statusLabels: Record<CompileStatus, string> = {
    idle:      '◌ Ready',
    compiling: '⟳ Compiling...',
    success:   '✓ Compiled',
    error:     '✗ Error',
  };

  if (loading) {
    return (
      <div className="auth-layout">
        <div className="spinner" style={{ width: 32, height: 32 }} />
      </div>
    );
  }

  return (
    <div className="app-layout">
      <Sidebar />

      <main className="app-content" style={{ padding: '24px 32px', display: 'flex', flexDirection: 'column' }}>
        {/* Toolbar */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-h3" style={{ marginBottom: 2 }}>
              LaTeX Editor <span className="highlighter-yellow">⌨</span>
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
              Edit your LaTeX code and preview the compiled PDF in real-time
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Status indicator */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.82rem',
                color: statusColors[compileStatus],
                padding: '6px 12px',
                background: 'var(--clay-surface-2)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--clay-border)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {compileStatus === 'compiling' && <div className="spinner" style={{ width: 12, height: 12 }} />}
              {statusLabels[compileStatus]}
            </div>

            {/* Auto compile toggle */}
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.82rem',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '6px 12px',
                background: 'var(--clay-surface-2)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--clay-border)',
              }}
            >
              <input
                type="checkbox"
                checked={autoCompile}
                onChange={(e) => setAutoCompile(e.target.checked)}
                style={{ accentColor: 'var(--accent-violet)' }}
              />
              Auto-compile
            </label>



            {/* Compile */}
            <button
              id="btn-compile"
              className="clay-btn clay-btn-primary"
              onClick={handleCompile}
              disabled={compileStatus === 'compiling'}
            >
              {compileStatus === 'compiling' ? <div className="spinner" /> : '▶ Compile'}
            </button>

            {/* Download */}
            {pdfUrl && (
              <button
                id="btn-download-pdf"
                className="clay-btn clay-btn-cyan"
                onClick={downloadPdf}
              >
                ⬇ Download PDF
              </button>
            )}
          </div>
        </div>

        {/* Error banner */}
        {compileStatus === 'error' && compileError && (
          <div
            style={{
              background: 'rgba(244,63,94,0.1)',
              border: '1px solid rgba(244,63,94,0.3)',
              borderRadius: 'var(--radius-md)',
              padding: '10px 16px',
              fontSize: '0.85rem',
              color: 'var(--accent-rose)',
              marginBottom: 16,
              fontFamily: 'var(--font-mono)',
            }}
          >
            {compileError}
          </div>
        )}

        {/* Split Editor */}
        <div className="split-editor" style={{ flex: 1 }}>
          {/* Left: Monaco Editor */}
          <div className="editor-pane relative" style={{ paddingTop: 20 }}>
            <div className="paperclip-brass" />
            <div className="editor-pane-header">
              <span className="editor-pane-title">LaTeX Source</span>
              <div className="flex items-center gap-2">
                <span style={{ fontSize: '0.75rem', color: 'var(--text-faint)', fontFamily: 'var(--font-mono)' }}>
                  {code.split('\n').length} lines
                </span>
              </div>
            </div>
            <div className="editor-pane-body">
              <MonacoEditor
                height="100%"
                language="latex"
                value={code}
                onChange={(val) => setCode(val ?? '')}
                theme="vs-dark"
                options={{
                  fontSize: 13,
                  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                  minimap:         { enabled: false },
                  wordWrap:        'on',
                  scrollBeyondLastLine: false,
                  lineNumbers:     'on',
                  renderLineHighlight: 'line',
                  smoothScrolling: true,
                  cursorBlinking:  'smooth',
                  padding:         { top: 16 },
                  tabSize:         2,
                }}
              />
            </div>
          </div>

          {/* Right: PDF Preview */}
          <div className="editor-pane relative" style={{ paddingTop: 20 }}>
            <div className="paperclip" />
            <div className="editor-pane-header">
              <span className="editor-pane-title">PDF Preview</span>
              {pdfUrl && (
                <span className="clay-badge clay-badge-green" style={{ fontSize: '0.7rem' }}>Live</span>
              )}
            </div>
            <div className="editor-pane-body" style={{ background: '#525659', position: 'relative' }}>
              {!pdfUrl ? (
                <div
                  style={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-faint)',
                    gap: 12,
                  }}
                >
                  <span style={{ fontSize: '3rem', opacity: 0.3 }}>📄</span>
                  <p style={{ fontSize: '0.85rem' }}>
                    Click "Compile" to preview your PDF
                  </p>
                </div>
              ) : (
                <iframe
                  src={pdfUrl}
                  className="pdf-preview-frame"
                  title="PDF Preview"
                />
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}


