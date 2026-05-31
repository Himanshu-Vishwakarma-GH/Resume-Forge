'use client';

import { useState, useEffect } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { useRouter } from 'next/navigation';

interface HistoryEntry {
  id: string;
  jdSnippet: string;
  seniority: string;
  createdAt: string;
  latex: string;
}

export default function HistoryPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [entries, setEntries]   = useState<HistoryEntry[]>([]);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const [copied, setCopied]     = useState(false);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'users', user.uid, 'history'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(q, (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as HistoryEntry));
      setEntries(docs);
      setFetching(false);
    });
    return unsub;
  }, [user]);

  const copyLatex = (latex: string) => {
    navigator.clipboard.writeText(latex).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const openInEditor = (latex: string) => {
    sessionStorage.setItem('rf_latex', latex);
    router.push('/editor');
  };

  if (loading) return <div className="auth-layout"><div className="spinner" style={{ width: 32, height: 32 }} /></div>;

  return (
    <div className="app-layout">
      <Sidebar />

      <main className="app-content" style={{ padding: '32px 40px' }}>
        <div className="mb-8">
          <h1 className="text-h3" style={{ marginBottom: 4 }}>
            Resume History <span className="highlighter-yellow">◷</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            All previously generated resumes — click to view and reuse
          </p>
        </div>

        {fetching ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[...Array(4)].map((_, i) => (
              <div key={i} className="skeleton" style={{ height: 72, borderRadius: 'var(--radius-lg)' }} />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="clay-card p-8 relative" style={{ textAlign: 'center', paddingTop: 36 }}>
            <div className="paperclip" />
            <div style={{ fontSize: '3rem', marginBottom: 12, opacity: 0.4 }}>📂</div>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>No resumes generated yet</p>
            <button
              className="clay-btn clay-btn-primary"
              onClick={() => router.push('/dashboard')}
            >
              Generate Your First Resume →
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: selected ? '320px minmax(0, 1fr)' : '1fr', gap: 24 }}>
            {/* List */}
            <div className="clay-card relative" style={{ padding: 12, height: 'fit-content', paddingTop: 28 }}>
              <div className="paperclip-brass" />
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className={`history-item ${selected?.id === entry.id ? 'active' : ''}`}
                  style={{
                    background: selected?.id === entry.id ? 'var(--clay-bg-2)' : undefined,
                    border: selected?.id === entry.id ? '1.8px solid var(--clay-border-hover)' : '1.8px solid transparent',
                  }}
                  onClick={() => setSelected(entry)}
                >
                  <div className="history-item-icon">📄</div>
                  <div className="history-item-content">
                    <div className="history-item-title">
                      {entry.jdSnippet?.slice(0, 60) ?? 'Resume'}...
                    </div>
                    <div className="history-item-meta">
                      <span className="clay-badge clay-badge-violet" style={{ fontSize: '0.68rem', marginRight: 6 }}>
                        {entry.seniority}
                      </span>
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Detail */}
            {selected && (
              <div className="fade-in" style={{ minWidth: 0 }}>
                <div className="latex-viewer relative" style={{ paddingTop: 28 }}>
                  <div className="paperclip" />
                  <div className="latex-viewer-header">
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      LaTeX Code
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        className="clay-btn clay-btn-cyan clay-btn-sm"
                        onClick={() => openInEditor(selected.latex)}
                      >
                        ⌨ Open in Editor
                      </button>
                      <button
                        className="clay-btn clay-btn-secondary clay-btn-sm"
                        onClick={() => copyLatex(selected.latex)}
                      >
                        {copied ? '✓ Copied!' : '⎘ Copy'}
                      </button>
                    </div>
                  </div>
                  <pre className="latex-viewer-pre">{selected.latex}</pre>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
