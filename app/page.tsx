'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LandingPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [user, loading, router]);

  const features = [
    {
      icon: '🧠',
      title: 'AI Gap Analysis',
      description: 'Our engine cross-references your profile against any JD, detecting missing skills and asking targeted questions — max 8 — to fill the gaps.',
    },
    {
      icon: '📄',
      title: 'LaTeX Precision',
      description: 'Generates compile-ready, ATS-friendly LaTeX code. 1-page for juniors, up to 4 pages for seniors. Zero manual formatting.',
    },
    {
      icon: '🐙',
      title: 'GitHub Intelligence',
      description: 'Connects to your GitHub, scores repos by JD relevance, and surfaces the most impactful projects automatically.',
    },
    {
      icon: '⚡',
      title: 'Live LaTeX Editor',
      description: 'Edit generated code in a Monaco editor with real-time WASM-compiled PDF preview and instant local download.',
    },
    {
      icon: '🔒',
      title: 'Secure by Design',
      description: 'AI API keys live server-side only. Your documents are isolated to your account workspace. Never exposed to third parties.',
    },
    {
      icon: '🎯',
      title: 'ATS Optimized',
      description: 'Jake\'s Resume-inspired layout with proper keyword density, clean parsing-friendly structure, and no tables or columns.',
    },
  ];

  if (loading) {
    return (
      <div className="auth-layout">
        <div className="spinner" style={{ width: 32, height: 32 }} />
      </div>
    );
  }

  return (
    <main style={{ position: 'relative', zIndex: 1 }}>
      {/* ── Hero ── */}
      <section className="hero-section">
        <div style={{ maxWidth: 780, margin: '0 auto' }}>
          <div className="fade-in" style={{ animationDelay: '0ms' }}>
            <div className="hero-eyebrow">
              <span>✦</span>
              <span>AI-Powered Resume Engine</span>
              <span className="pulse-dot" />
            </div>
          </div>

          <div className="fade-in" style={{ animationDelay: '80ms' }}>
            <h1 className="text-display" style={{ marginBottom: 24 }}>
              Land interviews with a{' '}
              <span className="highlighter-yellow">perfectly tailored</span>{' '}
              resume
            </h1>
          </div>

          <div className="fade-in" style={{ animationDelay: '160ms' }}>
            <p
              style={{
                fontSize: '1.15rem',
                color: 'var(--text-secondary)',
                maxWidth: 580,
                margin: '0 auto 40px',
                lineHeight: 1.7,
              }}
            >
              Upload your LinkedIn PDF, connect GitHub, paste any Job Description.
              ResumeForge analyzes the gaps and generates a compile-ready{' '}
              <strong style={{ color: 'var(--text-primary)' }}>ATS-friendly LaTeX resume</strong> in seconds.
            </p>
          </div>

          <div className="fade-in flex items-center justify-center gap-4" style={{ animationDelay: '240ms' }}>
            <Link href="/signup" className="clay-btn clay-btn-primary clay-btn-xl glow-pulse">
              Get Started Free
              <span>→</span>
            </Link>
            <Link href="/login" className="clay-btn clay-btn-secondary clay-btn-xl">
              Sign In
            </Link>
          </div>

          {/* Stats */}
          <div
            className="fade-in flex items-center justify-center gap-12"
            style={{ marginTop: 48, animationDelay: '320ms' }}
          >
            {[
              { value: '8 Free Models', label: 'tested AI endpoints' },
              { value: '1–4 Page Budget', label: 'scaled for seniority' },
              { value: 'Instant Preview', label: 'server compiled PDF' },
            ].map((stat) => (
              <div key={stat.label} style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: '1.8rem',
                    fontWeight: 900,
                    color: 'var(--clay-border-hover)',
                    fontFamily: 'var(--font-hand)',
                  }}
                >
                  {stat.value}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How It Works ── */}
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="page-container">
          <div className="text-center mb-8">
            <h2 className="text-h2" style={{ marginBottom: 8 }}>
              How it works
            </h2>
            <p style={{ color: 'var(--text-muted)' }}>Four steps from profile to perfect resume</p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20 }}>
            {[
              { step: '01', title: 'Upload LinkedIn PDF', desc: 'Export your LinkedIn profile and drop it in. We parse everything automatically.' },
              { step: '02', title: 'Connect GitHub', desc: 'OAuth connects to your repos. We score them by JD relevance behind the scenes.' },
              { step: '03', title: 'Paste the JD', desc: 'Drop any job description. The AI engine analyzes gaps and asks up to 8 smart questions.' },
              { step: '04', title: 'Get LaTeX', desc: 'Receive compile-ready LaTeX. Edit live with WASM preview. Download as PDF.' },
            ].map((item, idx) => (
              <div key={item.step} className="clay-card p-6 fade-in" style={{ paddingTop: 32 }}>
                {idx % 2 === 0 ? <div className="paperclip" /> : <div className="paperclip-brass" />}
                <div
                  style={{
                    fontSize: '2.5rem',
                    fontWeight: 900,
                    color: 'var(--clay-border)',
                    marginBottom: 12,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {item.step}
                </div>
                <h3 className="text-h4" style={{ marginBottom: 8 }}>{item.title}</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', lineHeight: 1.6 }}>{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="section">
        <div className="page-container">
          <div className="text-center mb-8">
            <h2 className="text-h2" style={{ marginBottom: 8 }}>
              Built for developers, by developers
            </h2>
            <p style={{ color: 'var(--text-muted)' }}>Every feature designed to maximize your interview conversion rate</p>
          </div>

          <div className="feature-grid">
            {features.map((f, index) => (
              <div key={f.title} className="clay-card feature-card fade-in" style={{ paddingTop: 32 }}>
                {index % 3 === 0 && <div className="paperclip" />}
                {index % 3 === 1 && <div className="paperclip-brass" />}
                {index % 3 === 2 && <div className="doodle-scribble-blue" style={{ width: 32, height: 32, top: 8, right: 8, bottom: 'auto' }} />}
                <div className="feature-icon">{f.icon}</div>
                <h3 className="text-h4" style={{ marginBottom: 8 }}>{f.title}</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', lineHeight: 1.65 }}>{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section
        className="section"
        style={{
          textAlign: 'center',
          paddingBottom: 120,
        }}
      >
        <div className="page-container">
          <div
            className="clay-card clay-card-lg p-8 relative"
            style={{
              background: 'var(--clay-surface)',
              border: '3px solid var(--clay-border)',
              maxWidth: 640,
              margin: '0 auto',
              paddingTop: 48,
            }}
          >
            <div className="paperclip" />
            <div className="paperclip-brass" />
            <h2 className="text-h2" style={{ marginBottom: 12, color: 'var(--clay-border)' }}>
              Ready to <span className="highlighter-yellow">forge your resume</span>?
            </h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 32, lineHeight: 1.7 }}>
              Free to use. Powered by open-source AI models. No credit card required.
            </p>
            <Link href="/signup" className="clay-btn clay-btn-primary clay-btn-xl">
              Start Building →
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
