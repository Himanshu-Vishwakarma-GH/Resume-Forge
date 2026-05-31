'use client';

import { useState, useEffect, Suspense } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDropzone } from 'react-dropzone';

function SettingsContent() {
  const { user, loading, logOut, getIdToken } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [phone, setPhone]           = useState('');
  const [saving, setSaving]         = useState(false);
  const [saved, setSaved]           = useState(false);
  const [profileData, setProfileData] = useState<{ 
    linkedinUpdatedAt?: string; 
    githubUpdatedAt?: string; 
    githubRepos?: { name: string; language: string; active?: boolean; relevanceScore?: number }[];
    oldResumeUpdatedAt?: string;
    oldResumeFileName?: string;
  } | null>(null);

  // General message state for GitHub operations
  const [ghMsg, setGhMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // GitHub repository selector checklist states
  const [showAllRepos, setShowAllRepos] = useState(false);

  const handleToggleRepo = async (repoName: string, currentActive: boolean) => {
    if (!user || !profileData?.githubRepos) return;

    const updatedRepos = profileData.githubRepos.map((r) => {
      if (r.name === repoName) {
        return { ...r, active: !currentActive };
      }
      return r;
    });

    setProfileData((prev: any) => ({
      ...prev,
      githubRepos: updatedRepos,
    }));

    try {
      await setDoc(doc(db, 'users', user.uid), {
        githubRepos: updatedRepos
      }, { merge: true });
    } catch (err) {
      console.error('Failed to update repository active status:', err);
    }
  };

  // Re-upload LinkedIn
  const [pdfFile, setPdfFile]       = useState<File | null>(null);
  const [pdfStatus, setPdfStatus]   = useState<'idle' | 'parsing' | 'done' | 'error'>('idle');
  const [pdfError, setPdfError]     = useState('');

  // Upload old resume
  const [resumeFile, setResumeFile]     = useState<File | null>(null);
  const [resumeStatus, setResumeStatus] = useState<'idle' | 'parsing' | 'done' | 'error'>('idle');
  const [resumeError, setResumeError]   = useState('');

  // Dropzone toggle states
  const [showLinkedInDropzone, setShowLinkedInDropzone] = useState(false);
  const [showResumeDropzone, setShowResumeDropzone] = useState(false);

  // ── Handle GitHub OAuth callback redirect ──
  useEffect(() => {
    const github = searchParams.get('github');
    const repos  = searchParams.get('repos');
    const login  = searchParams.get('login');

    if (github === 'success') {
      setGhMsg({
        type: 'success',
        text: `Successfully connected GitHub account @${login}! Synced ${repos} repositories.`,
      });
      // Clean URL
      router.replace('/settings', { scroll: false });
    } else if (github === 'error') {
      const reason = searchParams.get('reason') ?? 'unknown';
      setGhMsg({
        type: 'error',
        text: `GitHub connection failed: ${reason}. Please try again.`,
      });
      router.replace('/settings', { scroll: false });
    }
  }, [searchParams, router]);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [user, loading, router]);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'users', user.uid)).then((snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setPhone(d.phone ?? '');
        setProfileData(d as any);
      }
    });
  }, [user]);

  const saveProfile = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'users', user.uid), { phone }, { merge: true });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const connectGitHub = () => {
    if (!user) return;
    // Redirect to connect endpoint specifying Settings page as the source context
    window.location.href = `/api/profile/github/connect?uid=${encodeURIComponent(user.uid)}&source=settings`;
  };

  const disconnectGitHub = async () => {
    if (!user) return;
    setSaving(true);
    try {
      // Clear all github keys in Firestore doc
      await setDoc(
        doc(db, 'users', user.uid),
        {
          github: null,
          githubToken: null,
          githubRepos: null,
          githubScannedAt: null,
          githubUpdatedAt: null,
        },
        { merge: true }
      );

      // Reset local state
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              githubRepos: undefined,
              githubUpdatedAt: undefined,
            }
          : null
      );
      setGhMsg({ type: 'success', text: 'GitHub connection disconnected successfully.' });
      setTimeout(() => setGhMsg(null), 4000);
    } catch (err) {
      console.error(err);
      setGhMsg({ type: 'error', text: 'Failed to disconnect GitHub account.' });
    } finally {
      setSaving(false);
    }
  };

  // Dropzones
  const { getRootProps: getLinkedInRootProps, getInputProps: getLinkedInInputProps, isDragActive: isLinkedInDragActive } = useDropzone({
    onDrop: (files) => files[0] && setPdfFile(files[0]),
    accept: { 'application/pdf': ['.pdf'] },
    maxFiles: 1,
  });

  const { getRootProps: getResumeRootProps, getInputProps: getResumeInputProps, isDragActive: isResumeDragActive } = useDropzone({
    onDrop: (files) => files[0] && setResumeFile(files[0]),
    accept: { 'application/pdf': ['.pdf'] },
    maxFiles: 1,
  });

  const parseLinkedInPDF = async () => {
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
      // Refresh settings data state
      getDoc(doc(db, 'users', user!.uid)).then((snap) => {
        if (snap.exists()) setProfileData(snap.data() as any);
      });
    } catch (err) {
      setPdfStatus('error');
      setPdfError((err as Error).message);
    }
  };

  const parseResumePDF = async () => {
    if (!resumeFile) return;
    setResumeStatus('parsing');
    setResumeError('');
    try {
      const idToken  = await getIdToken();
      const formData = new FormData();
      formData.append('file', resumeFile);
      const res  = await fetch('/api/profile/resume', {
        method:  'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body:    formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Upload failed');
      setResumeStatus('done');
      // Refresh settings data state
      getDoc(doc(db, 'users', user!.uid)).then((snap) => {
        if (snap.exists()) setProfileData(snap.data() as any);
      });
    } catch (err) {
      setResumeStatus('error');
      setResumeError((err as Error).message);
    }
  };

  const handleLogout = async () => {
    await logOut();
    router.replace('/login');
  };

  if (loading) return <div className="auth-layout"><div className="spinner" style={{ width: 32, height: 32 }} /></div>;

  return (
    <div className="app-layout">
      <Sidebar />

      <main className="app-content" style={{ padding: '32px 40px' }}>
        <div className="mb-8">
          <h1 className="text-h3" style={{ marginBottom: 4 }}>
            Settings <span className="highlighter-yellow">⚙</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Manage your profile, data, and preferences
          </p>
        </div>

        {/* Global Connection Banner Messages */}
        {ghMsg && (
          <div
            style={{
              background: ghMsg.type === 'success' ? 'var(--clay-surface-3)' : 'rgba(244, 63, 94, 0.1)',
              border: '2px solid var(--clay-border)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 16px',
              fontSize: '0.88rem',
              color: ghMsg.type === 'success' ? 'var(--clay-border)' : 'var(--accent-rose)',
              marginBottom: 20,
              maxWidth: 950,
            }}
          >
            {ghMsg.type === 'success' ? '✓' : '⚠'} {ghMsg.text}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, maxWidth: 950 }}>
          {/* ── Profile Card ── */}
          <div className="clay-card p-6 relative" style={{ paddingTop: 36 }}>
            <div className="paperclip" />
            <h2 className="text-h4" style={{ marginBottom: 20 }}>Account</h2>

            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  background: 'var(--clay-bg-2)',
                  border: '2px solid var(--clay-border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '1.4rem',
                  fontWeight: 700,
                  boxShadow: 'var(--shadow-clay-sm)',
                }}
              >
                {user?.displayName?.[0]?.toUpperCase() ?? user?.email?.[0]?.toUpperCase()}
              </div>
              <div>
                <p style={{ fontWeight: 600, marginBottom: 2 }}>{user?.displayName ?? 'User'}</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{user?.email}</p>
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label htmlFor="settings-phone" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Phone Number
              </label>
              <input
                id="settings-phone"
                className="clay-input"
                placeholder="+1 (555) 000-0000"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            {saved && (
              <p style={{ color: 'var(--accent-green)', fontSize: '0.85rem', marginBottom: 12 }}>
                ✓ Profile saved
              </p>
            )}

            <button
              id="btn-save-profile"
              className="clay-btn clay-btn-primary"
              onClick={saveProfile}
              disabled={saving}
            >
              {saving ? <div className="spinner" /> : 'Save Changes'}
            </button>
          </div>

          {/* ── Data Status ── */}
          <div className="clay-card p-6 relative" style={{ paddingTop: 36 }}>
            <div className="paperclip-brass" />
            <h2 className="text-h4" style={{ marginBottom: 20 }}>Connected Data</h2>

            {/* LinkedIn Status */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: 'var(--clay-surface-2)',
                borderRadius: 'var(--radius-md)',
                border: '1.8px solid var(--clay-border)',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '1.3rem' }}>💼</span>
                <div>
                  <p style={{ fontSize: '0.88rem', fontWeight: 600 }}>LinkedIn Profile</p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {profileData?.linkedinUpdatedAt
                       ? `Updated ${new Date(profileData.linkedinUpdatedAt).toLocaleDateString()}`
                      : 'Not uploaded'}
                  </p>
                </div>
              </div>
              <div className={`clay-badge ${profileData?.linkedinUpdatedAt ? 'clay-badge-green' : 'clay-badge-amber'}`}>
                {profileData?.linkedinUpdatedAt ? 'Connected' : 'Missing'}
              </div>
            </div>

            {/* GitHub Status */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: 'var(--clay-surface-2)',
                borderRadius: 'var(--radius-md)',
                border: '1.8px solid var(--clay-border)',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '1.3rem' }}>🐙</span>
                <div>
                  <p style={{ fontSize: '0.88rem', fontWeight: 600 }}>GitHub Repositories</p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {profileData?.githubRepos
                      ? `${profileData.githubRepos.length} repos synced`
                      : 'Not connected'}
                  </p>
                </div>
              </div>
              
              {/* Connect / Disconnect Action Button */}
              <div>
                {profileData?.githubRepos ? (
                  <button
                    id="btn-disconnect-github"
                    className="clay-btn clay-btn-secondary clay-btn-sm"
                    style={{ borderColor: 'rgba(244,63,94,0.3)', color: 'var(--accent-rose)', padding: '5px 12px', fontSize: '0.78rem' }}
                    onClick={disconnectGitHub}
                    disabled={saving}
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    id="btn-connect-github"
                    className="clay-btn clay-btn-cyan clay-btn-sm"
                    style={{ padding: '5px 12px', fontSize: '0.78rem' }}
                    onClick={connectGitHub}
                    disabled={saving}
                  >
                    Connect ➔
                  </button>
                )}
              </div>
            </div>

            {/* Old Resume Status */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: 'var(--clay-surface-2)',
                borderRadius: 'var(--radius-md)',
                border: '1.8px solid var(--clay-border)',
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '1.3rem' }}>📄</span>
                <div>
                  <p style={{ fontSize: '0.88rem', fontWeight: 600 }}>Existing Resume PDF</p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {profileData?.oldResumeFileName
                      ? profileData.oldResumeFileName
                      : profileData?.oldResumeUpdatedAt
                      ? `Uploaded ${new Date(profileData.oldResumeUpdatedAt).toLocaleDateString()}`
                      : 'Not uploaded'}
                  </p>
                </div>
              </div>
              <div className={`clay-badge ${profileData?.oldResumeUpdatedAt ? 'clay-badge-green' : 'clay-badge-amber'}`}>
                {profileData?.oldResumeUpdatedAt ? 'Connected' : 'Missing'}
              </div>
            </div>

            {/* Granular Repo Selector Checklist */}
            {profileData?.githubRepos && profileData.githubRepos.length > 0 && (
              <div 
                style={{ 
                  marginTop: 16, 
                  padding: 16, 
                  background: 'var(--clay-surface)', 
                  border: '1.8px dashed var(--clay-border)', 
                  borderRadius: 'var(--radius-md)' 
                }}
              >
                <p style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
                  Selected Repositories for AI Context
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 300, overflowY: 'auto', paddingRight: 6 }}>
                  {profileData.githubRepos
                    .slice(0, showAllRepos ? undefined : 10)
                    .map((repo) => {
                      const isActive = repo.active !== false;
                      return (
                        <label 
                          key={repo.name} 
                          style={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'space-between', 
                            padding: '8px 12px', 
                            background: isActive ? 'var(--clay-bg-2)' : 'transparent',
                            border: isActive ? '1.5px solid var(--clay-border)' : '1.5px dashed var(--text-muted)',
                            borderRadius: 'var(--radius-sm)',
                            cursor: 'pointer',
                            transition: 'all 150ms ease'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <input 
                              type="checkbox" 
                              checked={isActive}
                              onChange={() => handleToggleRepo(repo.name, isActive)}
                              style={{ accentColor: 'var(--accent-violet)', cursor: 'pointer' }}
                            />
                            <div>
                              <p style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>{repo.name}</p>
                              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{repo.language || 'Unknown'}</p>
                            </div>
                          </div>
                          {repo.relevanceScore !== undefined && (
                            <span className="clay-badge clay-badge-violet" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>
                              Score: {repo.relevanceScore}
                            </span>
                          )}
                        </label>
                      );
                    })}
                </div>
                {profileData.githubRepos.length > 10 && (
                  <button 
                    className="clay-btn clay-btn-ghost clay-btn-sm" 
                    style={{ marginTop: 12, width: '100%', justifyContent: 'center' }}
                    onClick={() => setShowAllRepos(!showAllRepos)}
                  >
                    {showAllRepos ? 'Hide extra repositories' : `Show all ${profileData.githubRepos.length} repositories`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ── Re-upload LinkedIn ── */}
          <div className="clay-card p-6 relative" style={{ paddingTop: 36 }}>
            <div className="paperclip" />
            <h2 className="text-h4" style={{ marginBottom: 8 }}>Update LinkedIn PDF</h2>
            
            {profileData?.linkedinUpdatedAt && !showLinkedInDropzone ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 0', textAlign: 'center' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>💼</div>
                <p style={{ color: 'var(--accent-green-2)', fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>LinkedIn profile is active & synced</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: 18 }}>
                  Updated on {new Date(profileData.linkedinUpdatedAt).toLocaleDateString()}
                </p>
                <button 
                  className="clay-btn clay-btn-ghost clay-btn-sm" 
                  onClick={() => setShowLinkedInDropzone(true)}
                >
                  ✎ Re-upload PDF
                </button>
              </div>
            ) : (
              <>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 16, lineHeight: 1.6 }}>
                  Re-upload a fresh LinkedIn PDF export to update your profile data.
                </p>
                {pdfStatus !== 'done' ? (
                  <>
                    <div
                      {...getLinkedInRootProps()}
                      className={`drop-zone ${isLinkedInDragActive ? 'drag-active' : ''}`}
                      style={{ padding: '32px 24px', marginBottom: 12 }}
                    >
                      <input {...getLinkedInInputProps()} />
                      <div style={{ fontSize: '2rem', marginBottom: 8, opacity: 0.5 }}>📄</div>
                      {pdfFile ? (
                        <p style={{ fontWeight: 600, color: 'var(--accent-violet-2)' }}>{pdfFile.name}</p>
                      ) : (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Drop PDF or click to browse</p>
                      )}
                    </div>

                    {pdfError && (
                      <p style={{ color: 'var(--accent-rose)', fontSize: '0.85rem', marginBottom: 8 }}>⚠ {pdfError}</p>
                    )}

                    <div className="flex gap-2">
                      <button
                        id="btn-update-linkedin"
                        className="clay-btn clay-btn-primary"
                        onClick={parseLinkedInPDF}
                        disabled={!pdfFile || pdfStatus === 'parsing'}
                      >
                        {pdfStatus === 'parsing' ? <><div className="spinner" /> Parsing...</> : 'Update Profile'}
                      </button>
                      {profileData?.linkedinUpdatedAt && (
                        <button
                          className="clay-btn clay-btn-ghost"
                          onClick={() => {
                            setShowLinkedInDropzone(false);
                            setPdfFile(null);
                            setPdfStatus('idle');
                          }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '12px 0' }}>
                    <div style={{ color: 'var(--accent-green)', fontWeight: 600, marginBottom: 12 }}>
                      ✅ LinkedIn profile updated successfully!
                    </div>
                    <button 
                      className="clay-btn clay-btn-secondary clay-btn-sm"
                      onClick={() => {
                        setPdfStatus('idle');
                        setPdfFile(null);
                        setShowLinkedInDropzone(false);
                      }}
                    >
                      Done
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ── Upload Existing Resume ── */}
          <div className="clay-card p-6 relative" style={{ paddingTop: 36 }}>
            <div className="paperclip-brass" />
            <h2 className="text-h4" style={{ marginBottom: 8 }}>Upload Existing Resume PDF</h2>
            
            {profileData?.oldResumeUpdatedAt && !showResumeDropzone ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 0', textAlign: 'center' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>📄</div>
                <p style={{ color: 'var(--accent-green-2)', fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>Existing Resume PDF is synced</p>
                {profileData.oldResumeFileName && (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600, marginBottom: 2 }}>{profileData.oldResumeFileName}</p>
                )}
                <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: 18 }}>
                  Uploaded on {new Date(profileData.oldResumeUpdatedAt).toLocaleDateString()}
                </p>
                <button 
                  className="clay-btn clay-btn-ghost clay-btn-sm" 
                  onClick={() => setShowResumeDropzone(true)}
                >
                  ✎ Replace Resume
                </button>
              </div>
            ) : (
              <>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 16, lineHeight: 1.6 }}>
                  Upload your current or old resume so the AI can extract extra projects, tech stacks, or phrasing metrics.
                </p>
                {resumeStatus !== 'done' ? (
                  <>
                    <div
                      {...getResumeRootProps()}
                      className={`drop-zone ${isResumeDragActive ? 'drag-active' : ''}`}
                      style={{ padding: '32px 24px', marginBottom: 12 }}
                    >
                      <input {...getResumeInputProps()} />
                      <div style={{ fontSize: '2rem', marginBottom: 8, opacity: 0.5 }}>📄</div>
                      {resumeFile ? (
                        <p style={{ fontWeight: 600, color: 'var(--accent-cyan-2)' }}>{resumeFile.name}</p>
                      ) : (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>Drop PDF or click to browse</p>
                      )}
                    </div>

                    {resumeError && (
                      <p style={{ color: 'var(--accent-rose)', fontSize: '0.85rem', marginBottom: 8 }}>⚠ {resumeError}</p>
                    )}

                    <div className="flex gap-2">
                      <button
                        id="btn-update-resume"
                        className="clay-btn clay-btn-cyan"
                        onClick={parseResumePDF}
                        disabled={!resumeFile || resumeStatus === 'parsing'}
                      >
                        {resumeStatus === 'parsing' ? <><div className="spinner" /> Parsing...</> : 'Upload Resume'}
                      </button>
                      {profileData?.oldResumeUpdatedAt && (
                        <button
                          className="clay-btn clay-btn-ghost"
                          onClick={() => {
                            setShowResumeDropzone(false);
                            setResumeFile(null);
                            setResumeStatus('idle');
                          }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: '12px 0' }}>
                    <div style={{ color: 'var(--accent-green)', fontWeight: 600, marginBottom: 12 }}>
                      ✅ Existing resume uploaded and parsed successfully!
                    </div>
                    <button 
                      className="clay-btn clay-btn-secondary clay-btn-sm"
                      onClick={() => {
                        setResumeStatus('idle');
                        setResumeFile(null);
                        setShowResumeDropzone(false);
                      }}
                    >
                      Done
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ── Danger Zone ── */}
          <div className="clay-card p-6 relative" style={{ border: '2px solid var(--clay-border-hover)', paddingTop: 36 }}>
            <div className="paperclip" />
            <h2 className="text-h4" style={{ marginBottom: 8, color: 'var(--accent-rose)' }}>Account</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20, lineHeight: 1.6 }}>
              Sign out of your ResumeForge account.
            </p>
            <button
              id="btn-logout"
              className="clay-btn clay-btn-secondary"
              style={{ borderColor: 'rgba(244,63,94,0.3)', color: 'var(--accent-rose)' }}
              onClick={handleLogout}
            >
              ⎋ Sign Out
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={
      <div className="auth-layout">
        <div className="spinner" style={{ width: 32, height: 32 }} />
      </div>
    }>
      <SettingsContent />
    </Suspense>
  );
}


