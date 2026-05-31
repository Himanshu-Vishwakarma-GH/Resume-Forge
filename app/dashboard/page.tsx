'use client';

import { useState, useRef, useEffect, KeyboardEvent } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';

type AppMode = 'idle' | 'analyzing' | 'interview' | 'generating' | 'output';

interface Question { id: number; text: string; suggestions?: string[]; }
interface ChatMessage {
  id: number;
  role: 'ai' | 'user';
  content: string;
}

export default function DashboardPage() {
  const { user, loading, getIdToken } = useAuth();
  const router = useRouter();

  const [mode, setMode]                 = useState<AppMode>('idle');
  const [jd, setJd]                     = useState('');
  const [questions, setQuestions]       = useState<Question[]>([]);
  const [currentQIdx, setCurrentQIdx]   = useState(0);
  const [answers, setAnswers]           = useState<Array<{ question: string; answer: string }>>([]);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [messages, setMessages]         = useState<ChatMessage[]>([]);
  const [latex, setLatex]               = useState('');
  const [error, setError]               = useState('');
  const [copied, setCopied]             = useState(false);
  const [jdSummary, setJdSummary]       = useState('');
  const [seniority, setSeniority]       = useState('mid');
  const [jdKeywords, setJdKeywords]     = useState<string[]>([]);

  // Refinement states
  const [refinePrompt, setRefinePrompt] = useState('');
  const [refining, setRefining]         = useState(false);

  const terminalRef  = useRef<HTMLDivElement>(null);
  const answerRef    = useRef<HTMLInputElement>(null);

  // Auth guard
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [user, loading, router]);

  // Auto-scroll terminal
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [messages]);

  // Focus answer input when in interview mode
  useEffect(() => {
    if (mode === 'interview') answerRef.current?.focus();
  }, [mode, currentQIdx]);

  const addMessage = (role: 'ai' | 'user', content: string) => {
    setMessages((m) => [...m, { id: Date.now() + Math.random(), role, content }]);
  };

  const handleSubmitJD = async () => {
    if (!jd.trim() || mode !== 'idle') return;
    setError('');
    setMode('analyzing');
    setMessages([]);

    addMessage('ai', '🔍 Analyzing your profile against the job description...');

    try {
      const idToken = await getIdToken();
      const res = await fetch('/api/resume/generate', {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({ jobDescription: jd }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Generation failed');

      if (data.mode === 'interview') {
        setJdSummary(data.jdSummary ?? '');
        setSeniority(data.seniority ?? 'mid');
        setJdKeywords(data.jdKeywords ?? []);
        setQuestions(data.questions.map((q: any, i: number) => ({ id: i, text: q.text, suggestions: q.suggestions })));
        setCurrentQIdx(0);
        setAnswers([]);

        addMessage('ai', `📋 Role: ${data.jdSummary}`);
        setTimeout(() => {
          addMessage('ai', `I have ${data.questions.length} quick question${data.questions.length > 1 ? 's' : ''} to tailor your resume perfectly.`);
          setTimeout(() => {
            addMessage('ai', data.questions[0].text);
            setMode('interview');
          }, 600);
        }, 400);
      } else {
        // Direct LaTeX output (no gaps)
        addMessage('ai', '✅ Profile looks great for this role! Generating your tailored resume...');
        setMode('generating');
        setTimeout(() => {
          setLatex(data.code);
          setMode('output');
          addMessage('ai', '🎉 Your ATS-optimized LaTeX resume is ready!');
        }, 800);
      }
    } catch (err) {
      setError((err as Error).message);
      setMode('idle');
    }
  };

  const handleSubmitAnswer = async () => {
    if (!currentAnswer.trim()) return;

    const q = questions[currentQIdx];
    addMessage('user', currentAnswer);

    const newAnswers = [...answers, { question: q.text, answer: currentAnswer }];
    setAnswers(newAnswers);
    setCurrentAnswer('');

    if (currentQIdx < questions.length - 1) {
      // Next question
      const nextIdx = currentQIdx + 1;
      setCurrentQIdx(nextIdx);
      setTimeout(() => {
        addMessage('ai', questions[nextIdx].text);
      }, 400);
    } else {
      // All answered → generate
      setMode('generating');
      addMessage('ai', '✨ Perfect! Generating your tailored resume now...');

      try {
        const idToken = await getIdToken();
        const res = await fetch('/api/resume/answer', {
          method:  'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            jobDescription: jd,
            answers:        newAnswers,
            seniority,
            jdKeywords,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Generation failed');

        setLatex(data.code);
        setMode('output');
        addMessage('ai', '🎉 Your ATS-optimized LaTeX resume is ready!');
      } catch (err) {
        setError((err as Error).message);
        setMode('idle');
      }
    }
  };

  const handleSubmitAnswerFromPill = async (pillText: string) => {
    if (!pillText.trim()) return;

    const q = questions[currentQIdx];
    addMessage('user', pillText);

    const newAnswers = [...answers, { question: q.text, answer: pillText }];
    setAnswers(newAnswers);
    setCurrentAnswer('');

    if (currentQIdx < questions.length - 1) {
      const nextIdx = currentQIdx + 1;
      setCurrentQIdx(nextIdx);
      setTimeout(() => {
        addMessage('ai', questions[nextIdx].text);
      }, 400);
    } else {
      setMode('generating');
      addMessage('ai', '✨ Perfect! Generating your tailored resume now...');

      try {
        const idToken = await getIdToken();
        const res = await fetch('/api/resume/answer', {
          method:  'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            jobDescription: jd,
            answers:        newAnswers,
            seniority,
            jdKeywords,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Generation failed');

        setLatex(data.code);
        setMode('output');
        addMessage('ai', '🎉 Your ATS-optimized LaTeX resume is ready!');
      } catch (err) {
        setError((err as Error).message);
        setMode('idle');
      }
    }
  };

  const handleBack = () => {
    if (currentQIdx === 0) return;
    const prevIdx = currentQIdx - 1;
    setCurrentQIdx(prevIdx);

    setMessages((prev) => {
      const copy = [...prev];
      copy.pop(); // Pop current AI question
      copy.pop(); // Pop last user answer
      return copy;
    });

    const answersCopy = [...answers];
    const prevAnswer = answersCopy.pop();
    setAnswers(answersCopy);
    setCurrentAnswer(prevAnswer?.answer ?? '');
  };

  const handleSkip = async () => {
    const q = questions[currentQIdx];
    addMessage('user', 'Skipped');

    const newAnswers = [...answers, { question: q.text, answer: 'Skipped (Candidate preferred not to clarify)' }];
    setAnswers(newAnswers);
    setCurrentAnswer('');

    if (currentQIdx < questions.length - 1) {
      const nextIdx = currentQIdx + 1;
      setCurrentQIdx(nextIdx);
      setTimeout(() => {
        addMessage('ai', questions[nextIdx].text);
      }, 400);
    } else {
      setMode('generating');
      addMessage('ai', '✨ Perfect! Generating your tailored resume now...');

      try {
        const idToken = await getIdToken();
        const res = await fetch('/api/resume/answer', {
          method:  'POST',
          headers: {
            'Content-Type':  'application/json',
            'Authorization': `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            jobDescription: jd,
            answers:        newAnswers,
            seniority,
            jdKeywords,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Generation failed');

        setLatex(data.code);
        setMode('output');
        addMessage('ai', '🎉 Your ATS-optimized LaTeX resume is ready!');
      } catch (err) {
        setError((err as Error).message);
        setMode('idle');
      }
    }
  };

  const handleRefine = async () => {
    if (!refinePrompt.trim() || refining) return;
    setRefining(true);
    setError('');
    addMessage('user', refinePrompt);
    const userText = refinePrompt;
    setRefinePrompt('');

    addMessage('ai', '✍️ Refining your LaTeX resume...');

    try {
      const idToken = await getIdToken();
      const res = await fetch('/api/resume/refine', {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          latexCode: latex,
          prompt:    userText,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Refinement failed');

      setLatex(data.code);
      addMessage('ai', '🎉 Refined LaTeX code successfully!');
    } catch (err) {
      setError((err as Error).message);
      addMessage('ai', `⚠️ Refinement error: ${(err as Error).message}`);
    } finally {
      setRefining(false);
    }
  };

  const handleAnswerKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSubmitAnswer();
  };

  const copyLatex = () => {
    navigator.clipboard.writeText(latex).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const openInEditor = () => {
    sessionStorage.setItem('rf_latex', latex);
    router.push('/editor');
  };

  const reset = () => {
    setMode('idle');
    setJd('');
    setMessages([]);
    setLatex('');
    setError('');
    setQuestions([]);
    setAnswers([]);
    setCurrentAnswer('');
    setRefinePrompt('');
  };

  if (loading || !user) {
    return (
      <div className="auth-layout">
        <div className="spinner" style={{ width: 32, height: 32 }} />
      </div>
    );
  }

  const isProcessing = mode === 'analyzing' || mode === 'generating';
  const progressLabel: Record<AppMode, string> = {
    idle:       '',
    analyzing:  'Analyzing job description...',
    interview:  `Question ${currentQIdx + 1} of ${questions.length}`,
    generating: 'Generating your resume...',
    output:     '',
  };

  return (
    <div className="app-layout">
      <Sidebar />

      <main className="app-content" style={{ padding: '32px 40px' }}>
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-h3" style={{ marginBottom: 4 }}>
              New Resume <span className="highlighter-yellow">✦</span>
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Paste a job description to generate your tailored LaTeX resume
            </p>
          </div>

          {mode !== 'idle' && (
            <button className="clay-btn clay-btn-ghost clay-btn-sm" onClick={reset}>
              ↺ Start Over
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: mode === 'output' ? 'minmax(0, 1.8fr) minmax(0, 2.2fr)' : '1fr', gap: 24 }}>
          {/* ── Left Panel: JD Input / Terminal ── */}
          <div style={{ minWidth: 0 }}>
            {/* JD Input — shown when idle */}
            {mode === 'idle' && (
              <div className="clay-card p-6 fade-in relative" style={{ paddingTop: 36 }}>
                <div className="paperclip" />
                <label
                  htmlFor="jd-input"
                  style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'block', marginBottom: 12 }}
                >
                  Job Description
                </label>
                <textarea
                  id="jd-input"
                  className="clay-input clay-textarea"
                  placeholder="Paste the full job description here...&#10;&#10;Include: role title, responsibilities, required skills, nice-to-haves, company info."
                  value={jd}
                  onChange={(e) => setJd(e.target.value)}
                  style={{ minHeight: 300, fontSize: '0.92rem' }}
                />

                {error && (
                  <div
                    style={{
                      background: 'rgba(244,63,94,0.1)',
                      border: '1px solid rgba(244,63,94,0.3)',
                      borderRadius: 'var(--radius-md)',
                      padding: '10px 14px',
                      fontSize: '0.85rem',
                      color: 'var(--accent-rose)',
                      marginTop: 12,
                    }}
                  >
                    ⚠ {error}
                  </div>
                )}

                <div className="flex items-center justify-between mt-4">
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-faint)' }}>
                    {jd.length > 0 ? `${jd.length} characters` : 'Tip: more detail = better resume'}
                  </span>
                  <button
                    id="btn-generate-resume"
                    className="clay-btn clay-btn-primary clay-btn-lg glow-pulse"
                    onClick={handleSubmitJD}
                    disabled={!jd.trim()}
                  >
                    Generate Resume ✦
                  </button>
                </div>
              </div>
            )}

            {/* Terminal — shown during interview/processing/output */}
            {(mode !== 'idle') || messages.length > 0 ? (
              <div className="terminal fade-in relative" style={{ paddingLeft: 12 }}>
                <div className="notebook-rings">
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                  <div className="notebook-ring" />
                </div>
                {/* Terminal header */}
                <div className="terminal-header">
                  <div className="terminal-dot terminal-dot-red" />
                  <div className="terminal-dot terminal-dot-yellow" />
                  <div className="terminal-dot terminal-dot-green" />
                  <span className="terminal-title">
                    {isProcessing ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="spinner" style={{ width: 12, height: 12 }} />
                        {progressLabel[mode]}
                      </span>
                    ) : mode === 'interview' ? (
                      progressLabel[mode]
                    ) : mode === 'output' ? (
                      '⚡ Active Refinement Terminal'
                    ) : (
                      'ResumeForge AI'
                    )}
                  </span>
                </div>

                {/* Messages */}
                <div className="terminal-body" ref={terminalRef}>
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`chat-message ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
                      style={{ flexDirection: msg.role === 'user' ? 'row-reverse' : 'row' }}
                    >
                      <div className={`chat-avatar ${msg.role === 'ai' ? 'chat-avatar-ai' : 'chat-avatar-user'}`}>
                        {msg.role === 'ai' ? '⚡' : (user.displayName?.[0] ?? 'U')}
                      </div>
                      <div className={`chat-bubble ${msg.role === 'ai' ? 'chat-bubble-ai' : 'chat-bubble-user'}`}>
                        {msg.content}
                        {/* Typing cursor on last AI message while processing */}
                        {msg.role === 'ai' && (isProcessing || refining) && msg.id === messages[messages.length - 1]?.id && (
                          <span className="typing-cursor" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Suggested Reply Cards/Pills */}
                {mode === 'interview' && questions[currentQIdx]?.suggestions && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '0 20px 12px', background: 'var(--clay-surface)' }}>
                    {questions[currentQIdx].suggestions?.map((sug) => (
                      <button
                        key={sug}
                        className="clay-btn clay-btn-secondary clay-btn-sm"
                        onClick={() => {
                          setCurrentAnswer(sug);
                          setTimeout(() => {
                            handleSubmitAnswerFromPill(sug);
                          }, 100);
                        }}
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}

                {/* Answer input — shown during interview */}
                {mode === 'interview' && (
                  <div className="chat-input-row flex items-center gap-2">
                    {currentQIdx > 0 && (
                      <button
                        className="clay-btn clay-btn-secondary"
                        onClick={handleBack}
                        style={{ padding: '8px 12px' }}
                      >
                        ← Back
                      </button>
                    )}
                    <input
                      ref={answerRef}
                      id="interview-answer"
                      type="text"
                      className="clay-input flex-1"
                      style={{ margin: 0 }}
                      placeholder="Type your answer..."
                      value={currentAnswer}
                      onChange={(e) => setCurrentAnswer(e.target.value)}
                      onKeyDown={handleAnswerKey}
                    />
                    <button
                      id="btn-submit-answer"
                      className="clay-btn clay-btn-primary"
                      onClick={handleSubmitAnswer}
                      disabled={!currentAnswer.trim()}
                    >
                      Send →
                    </button>
                    <button
                      className="clay-btn clay-btn-ghost"
                      onClick={handleSkip}
                      style={{ padding: '8px 12px' }}
                    >
                      Skip
                    </button>
                  </div>
                )}

                {/* Refinement input — shown when output is ready */}
                {mode === 'output' && (
                  <div className="chat-input-row flex items-center gap-2">
                    <input
                      type="text"
                      className="clay-input flex-1"
                      style={{ margin: 0 }}
                      placeholder="Instruct AI to refine LaTeX (e.g. 'Add SQLite')"
                      value={refinePrompt}
                      onChange={(e) => setRefinePrompt(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleRefine(); }}
                      disabled={refining}
                    />
                    <button
                      className="clay-btn clay-btn-cyan"
                      onClick={handleRefine}
                      disabled={!refinePrompt.trim() || refining}
                    >
                      {refining ? <div className="spinner" style={{ width: 14, height: 14 }} /> : 'Refine ✨'}
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* ── Right Panel: LaTeX Output ── */}
          {mode === 'output' && latex && (
            <div className="fade-in" style={{ minWidth: 0 }}>
              <div className="latex-viewer relative" style={{ paddingTop: 28 }}>
                <div className="paperclip" />
                {/* Header */}
                <div className="latex-viewer-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      LaTeX Code
                    </span>
                    <div className="clay-badge clay-badge-green">ATS-Ready</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      id="btn-open-editor"
                      className="clay-btn clay-btn-cyan clay-btn-sm"
                      onClick={openInEditor}
                    >
                      ⌨ Live Editor
                    </button>
                    <button
                      id="btn-copy-latex"
                      className="clay-btn clay-btn-secondary clay-btn-sm"
                      onClick={copyLatex}
                    >
                      {copied ? '✓ Copied!' : '⎘ Copy'}
                    </button>
                  </div>
                </div>

                {/* Code */}
                <pre className="latex-viewer-pre">{latex}</pre>
              </div>

              {/* JD Keywords used */}
              {jdKeywords.length > 0 && (
                <div className="clay-card p-4 mt-4 relative" style={{ borderRadius: 'var(--radius-lg)', paddingTop: 24 }}>
                  <div className="paperclip-brass" />
                  <p style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                    Keywords Incorporated
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {jdKeywords.slice(0, 15).map((kw) => (
                      <span key={kw} className="clay-badge clay-badge-violet" style={{ fontSize: '0.72rem' }}>
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Empty state prompt when idle with no messages */}
        {mode === 'idle' && messages.length === 0 && (
          <div
            style={{
              display: 'flex',
              gap: 12,
              marginTop: 24,
              flexWrap: 'wrap',
            }}
          >
            {[
              '🚀 Software Engineer at Google',
              '💼 Senior Frontend Developer',
              '🤖 ML Engineer at Startup',
              '☁️ DevOps / SRE Role',
            ].map((example) => (
              <button
                key={example}
                className="clay-btn clay-btn-secondary clay-btn-sm"
                onClick={() => setJd(`I am applying for a ${example} position...`)}
              >
                {example}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
