'use client';

import { useState, useCallback, useEffect, Suspense } from 'react';
import { useDropzone } from 'react-dropzone';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, setDoc } from 'firebase/firestore';

type Step = 0 | 1 | 2;

interface StepInfo { title: string; subtitle: string; }

const STEPS: StepInfo[] = [
  { title: 'Profile Setup',    subtitle: 'Tell us your name and contact info' },
  { title: 'LinkedIn Profile', subtitle: 'Upload your LinkedIn PDF export' },
  { title: 'Connect GitHub',   subtitle: 'Link GitHub to scan your repositories for the AI' },
];

function OnboardingContent() {
  const [step, setStep]             = useState<Step>(0);
  const [phone, setPhone]           = useState('');
  const [pdfFile, setPdfFile]       = useState<File | null>(null);
  const [pdfStatus, setPdfStatus]   = useState<'idle' | 'parsing' | 'done' | 'error'>('idle');
  const [pdfError, setPdfError]     = useState('');
  const [ghStatus, setGhStatus]     = useState<'idle' | 'waiting' | 'done' | 'error'>('idle');
  const [ghRepoCount, setGhRepoCount] = useState(0);
  const [ghLogin, setGhLogin]       = useState('');
  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState('');

  const { user, getIdToken } = useAuth();
  const router     = useRouter();
  const searchParams = useSearchParams();

  // ── Handle GitHub OAuth callback redirect ──
  useEffect(() => {
    const github = searchParams.get('github');
    const repos  = searchParams.get('repos');
    const login  = searchParams.get('login');

    if (github === 'success') {
      setGhStatus('done');
      setGhRepoCount(parseInt(repos ?? '0', 10));
      setGhLogin(login ?? '');
      setStep(2);
      // Clean URL
      router.replace('/onboarding', { scroll: false });
    } else if (github === 'error') {
      const reason = searchParams.get('reason') ?? 'unknown';
      setGhStatus('error');
      setStep(2);
      console.error('GitHub OAuth error:', reason);
      router.replace('/onboarding', { scroll: false });
    }
  }, [searchParams, router]);

  // ── Step 0: Save profile ──
  const saveProfile = async () => {
    if (!user) return;
    setSaving(true);
    setError('');
    try {
      await setDoc(doc(db, 'users', user.uid), {
        displayName: user.displayName ?? '',
        email:       user.email ?? '',
        phone,
        onboardingStep: 1,
      }, { merge: true });
      setStep(1);
    } catch (err: any) {
      console.error('Error saving profile:', err);
      setError(err?.message ?? 'Failed to save profile. Ensure Firestore is enabled in the Firebase Console.');
    } finally {
      setSaving(false);
    }
  };

  // ── Step 1: LinkedIn PDF ──
  const onDrop = useCallback((accepted: File[]) => {
    if (accepted[0]) setPdfFile(accepted[0]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] },
    maxFiles: 1,
    maxSize: 5 * 1024 * 1024,
  });

  const parsePDF = async () => {
    if (!pdfFile) return;
    setPdfStatus('parsing');
    setPdfError('');
    try {
      const idToken  = await getIdToken();
      const formData = new FormData();
      formData.append('file', pdfFile);
      const res  = await fetch('/api/profile/linkedin', {
        method:  'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body:    formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Parse failed');
      setPdfStatus('done');
    } catch (err) {
      setPdfStatus('error');
      setPdfError((err as Error).message);
    }
  };

  // ── Step 2: GitHub OAuth (redirect-based) ──
  const connectGitHub = () => {
    if (!user) return;
    setGhStatus('waiting');
    // Redirect to our connect endpoint with uid as state payload
    window.location.href = `/api/profile/github/connect?uid=${encodeURIComponent(user.uid)}`;
  };

  const finishOnboarding = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'users', user.uid), { onboardingComplete: true }, { merge: true });
      router.replace('/dashboard');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="auth-layout" style={{ alignItems: 'flex-start', paddingTop: 80 }}>
      <div style={{ width: '100%', maxWidth: 520 }} className="fade-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{
              width: 36, height: 36,
              background: 'var(--clay-surface)',
              border: '2px solid var(--clay-border)',
              borderRadius: 'var(--radius-md)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '1.1rem', boxShadow: 'var(--shadow-clay-sm)',
            }}>⚡</div>
            <span className="sidebar-logo-text" style={{ fontSize: '1.3rem' }}>ResumeForge</span>
          </div>
          <h1 className="text-h3" style={{ marginBottom: 6 }}>{STEPS[step].title}</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{STEPS[step].subtitle}</p>
        </div>

        {/* Step Progress */}
        <div className="step-bar mb-8">
          {STEPS.map((_, i) => (
            <div key={i} className="step-item">
              <div className={`step-circle ${i < step ? 'done' : i === step ? 'active' : 'pending'}`}>
                {i < step ? '✓' : i + 1}
              </div>
              {i < STEPS.length - 1 && <div className={`step-line ${i < step ? 'done' : ''}`} />}
            </div>
          ))}
        </div>

        {/* ── Step 0: Profile ── */}
        {step === 0 && (
          <div className="clay-card p-8 fade-in relative">
            <div className="paperclip" />
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Full Name
              </label>
              <input className="clay-input" value={user?.displayName ?? ''} readOnly style={{ opacity: 0.7 }} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Email
              </label>
              <input className="clay-input" value={user?.email ?? ''} readOnly style={{ opacity: 0.7 }} />
            </div>
            <div style={{ marginBottom: 24 }}>
              <label htmlFor="phone" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Phone Number <span style={{ color: 'var(--text-muted)' }}>(optional)</span>
              </label>
              <input id="phone" className="clay-input" placeholder="+1 (555) 000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            {error && (
              <div style={{ color: 'var(--accent-rose)', fontSize: '0.85rem', marginBottom: 12 }}>
                ⚠ {error}
              </div>
            )}
            <button id="btn-onboarding-next-0" className="clay-btn clay-btn-primary w-full" style={{ justifyContent: 'center' }} onClick={saveProfile} disabled={saving}>
              {saving ? <div className="spinner" /> : 'Continue →'}
            </button>
          </div>
        )}

        {/* ── Step 1: LinkedIn PDF ── */}
        {step === 1 && (
          <div className="clay-card p-8 fade-in relative">
            <div className="paperclip-brass" />
            <div style={{ background: 'var(--clay-surface-3)', border: '2px solid var(--clay-border)', borderRadius: 'var(--radius-md)', padding: '12px 16px', fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: 20, lineHeight: 1.6 }}>
              <strong style={{ color: 'var(--clay-border-hover)' }}>How to export:</strong> LinkedIn → Profile → More → Save to PDF
            </div>

            {pdfStatus !== 'done' ? (
              <>
                <div {...getRootProps()} className={`drop-zone ${isDragActive ? 'drag-active' : ''}`} style={{ marginBottom: 16 }} id="linkedin-dropzone">
                  <input {...getInputProps()} />
                  <div className="drop-zone-icon">📄</div>
                  {pdfFile ? (
                    <>
                      <p style={{ fontWeight: 600, color: 'var(--accent-violet-2)', marginBottom: 4 }}>{pdfFile.name}</p>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>{(pdfFile.size / 1024).toFixed(0)} KB</p>
                    </>
                  ) : (
                    <>
                      <p style={{ fontWeight: 600, marginBottom: 4 }}>{isDragActive ? 'Drop here' : 'Drag & drop LinkedIn PDF'}</p>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>or click to browse — max 5MB</p>
                    </>
                  )}
                </div>
                {pdfError && <div style={{ color: 'var(--accent-rose)', fontSize: '0.85rem', marginBottom: 12 }}>⚠ {pdfError}</div>}
                <div className="flex gap-3">
                  <button id="btn-parse-linkedin" className="clay-btn clay-btn-primary flex-1" style={{ justifyContent: 'center' }} onClick={parsePDF} disabled={!pdfFile || pdfStatus === 'parsing'}>
                    {pdfStatus === 'parsing' ? <><div className="spinner" /> Parsing...</> : 'Upload & Parse'}
                  </button>
                  <button id="btn-skip-linkedin" className="clay-btn clay-btn-ghost" onClick={() => setStep(2)}>Skip</button>
                </div>
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <div style={{ fontSize: '3rem', marginBottom: 12 }}>✅</div>
                <p style={{ fontWeight: 600, color: 'var(--accent-green)', marginBottom: 4 }}>LinkedIn profile parsed!</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 24 }}>Securely processed and saved to your account.</p>
                <button id="btn-onboarding-next-1" className="clay-btn clay-btn-primary" onClick={() => setStep(2)}>Next: Connect GitHub →</button>
              </div>
            )}
          </div>
        )}

        {/* ── Step 2: GitHub OAuth ── */}
        {step === 2 && (
          <div className="clay-card p-8 fade-in relative">
            <div className="paperclip" />
            {ghStatus !== 'done' ? (
              <>
                <div style={{ textAlign: 'center', marginBottom: 24 }}>
                  <div style={{ fontSize: '3.5rem', marginBottom: 12 }}>🐙</div>
                  <p style={{ color: 'var(--text-secondary)', lineHeight: 1.7, fontSize: '0.9rem' }}>
                    ResumeForge performs a <strong style={{ color: 'var(--text-primary)' }}>deep scan</strong> of your repositories — file trees, dependency manifests, tech stacks, README files — to intelligently select the most relevant projects for each job.
                  </p>
                </div>

                {/* What the AI scans */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 24 }}>
                  {[
                    { icon: '🗂️', text: 'File trees (recursive)' },
                    { icon: '📦', text: 'package.json, requirements.txt, Cargo.toml...' },
                    { icon: '🧠', text: 'Tech stack detection (40+ patterns)' },
                    { icon: '📖', text: 'README analysis' },
                    { icon: '🎯', text: 'JD relevance scoring' },
                    { icon: '🔒', text: 'Read-only · Never stores code' },
                  ].map((item) => (
                    <div key={item.text} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, background: 'var(--clay-surface-2)', borderRadius: 'var(--radius-md)', padding: '10px 12px', fontSize: '0.8rem', color: 'var(--text-secondary)', border: '1.5px solid var(--clay-border)' }}>
                      <span style={{ flexShrink: 0 }}>{item.icon}</span>
                      <span>{item.text}</span>
                    </div>
                  ))}
                </div>

                <div style={{ background: 'var(--clay-bg-2)', border: '2px dashed var(--clay-border)', borderRadius: 'var(--radius-md)', padding: '10px 14px', fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 20 }}>
                  ℹ You&apos;ll be redirected to GitHub to authorize. Requesting <code style={{ background: 'var(--clay-surface)', border: '1px solid var(--clay-border)', padding: '1px 4px', borderRadius: 4 }}>repo</code> + <code style={{ background: 'var(--clay-surface)', border: '1px solid var(--clay-border)', padding: '1px 4px', borderRadius: 4 }}>read:user</code> scopes.
                </div>

                {ghStatus === 'error' && (
                  <p style={{ color: 'var(--accent-rose)', fontSize: '0.85rem', marginBottom: 12, textAlign: 'center' }}>
                    ⚠ GitHub connection failed. Please try again.
                  </p>
                )}

                <div className="flex gap-3">
                  <button id="btn-connect-github" className="clay-btn clay-btn-primary flex-1" style={{ justifyContent: 'center' }} onClick={connectGitHub} disabled={ghStatus === 'waiting'}>
                    {ghStatus === 'waiting' ? (
                      <><div className="spinner" /> Redirecting to GitHub...</>
                    ) : (
                      <>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
                        </svg>
                        Authorize on GitHub
                      </>
                    )}
                  </button>
                  <button id="btn-skip-github" className="clay-btn clay-btn-ghost" onClick={finishOnboarding} disabled={saving}>Skip</button>
                </div>
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <div style={{ fontSize: '3rem', marginBottom: 12 }}>🎉</div>
                <p style={{ fontWeight: 700, fontSize: '1.15rem', marginBottom: 6 }}>GitHub connected!</p>
                {ghLogin && (
                  <p style={{ color: 'var(--accent-cyan-2)', fontWeight: 600, marginBottom: 6 }}>@{ghLogin}</p>
                )}
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: 6 }}>
                  Deep-scanned <span style={{ color: 'var(--accent-violet-2)', fontWeight: 700 }}>{ghRepoCount}</span> repositories
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginBottom: 28, lineHeight: 1.6 }}>
                  File trees, tech stacks, and READMEs analyzed. The AI will pick the best projects for each JD automatically.
                </p>
                <button id="btn-goto-dashboard" className="clay-btn clay-btn-primary clay-btn-lg" onClick={finishOnboarding} disabled={saving}>
                  {saving ? <div className="spinner" /> : 'Start Building Resumes →'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={
      <div className="auth-layout">
        <div className="spinner" style={{ width: 32, height: 32 }} />
      </div>
    }>
      <OnboardingContent />
    </Suspense>
  );
}
