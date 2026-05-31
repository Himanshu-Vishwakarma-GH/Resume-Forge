'use client';

import { useState, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

export default function SignupPage() {
  const [name, setName]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const { signUp, signInWithGoogle } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      await signUp(email, password, name);
      router.replace('/onboarding');
    } catch (err: unknown) {
      const code = (err as { code?: string }).code;
      const map: Record<string, string> = {
        'auth/email-already-in-use': 'This email is already registered.',
        'auth/invalid-email':        'Invalid email address.',
        'auth/weak-password':        'Password is too weak.',
      };
      setError(map[code ?? ''] ?? 'Signup failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      router.replace('/onboarding');
    } catch (err: unknown) {
      setError('Google sign-in failed. Please try again.');
      console.error(err);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="auth-layout">
      <div style={{ width: '100%', maxWidth: 420 }} className="fade-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <div
            style={{
              width: 52,
              height: 52,
              background: 'var(--clay-surface)',
              border: '2.5px solid var(--clay-border)',
              borderRadius: 'var(--radius-lg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.6rem',
              margin: '0 auto 16px',
              boxShadow: 'var(--shadow-clay-sm)',
            }}
          >
            ⚡
          </div>
          <h1 className="text-h2" style={{ marginBottom: 6 }}>Create your account</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Start building ATS-optimized resumes in minutes
          </p>
        </div>

        <div className="clay-card p-8 relative">
          <div className="paperclip-brass" />
          {/* Google signup button */}
          <button
            id="btn-google-signup"
            className="clay-btn clay-btn-secondary w-full"
            style={{ 
              justifyContent: 'center', 
              marginBottom: 20,
              background: 'var(--clay-surface)',
              border: '2px solid var(--clay-border)',
            }}
            onClick={handleGoogle}
            disabled={googleLoading}
          >
            {googleLoading ? (
              <div className="spinner" />
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" style={{ marginRight: 8 }}>
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v3.92h6.58c-.28 1.48-1.12 2.74-2.38 3.58v2.98h3.84c2.24-2.06 3.5-5.09 3.5-8.41z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.97-1.08 7.96-2.91l-3.84-2.98c-1.07.72-2.45 1.16-4.12 1.16-3.17 0-5.85-2.14-6.81-5.02H1.3v3.09c1.98 3.93 6.04 6.66 10.7 6.66z"/>
                  <path fill="#FBBC05" d="M5.19 14.25c-.24-.72-.38-1.49-.38-2.25s.14-1.53.38-2.25V6.66H1.3C.47 8.27 0 10.08 0 12s.47 3.73 1.3 5.34l3.89-3.09z"/>
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.96 1.19 15.24 0 12 0 7.34 0 3.28 2.73 1.3 6.66l3.89 3.09c.96-2.88 3.64-5 6.81-5z"/>
                </svg>
                Continue with Google
              </>
            )}
          </button>

          <div className="flex items-center gap-3 mb-5">
            <div className="divider flex-1" style={{ margin: 0 }} />
            <span style={{ color: 'var(--text-faint)', fontSize: '0.78rem' }}>or</span>
            <div className="divider flex-1" style={{ margin: 0 }} />
          </div>

          <form onSubmit={handleSubmit} className="flex-col gap-4" style={{ display: 'flex' }}>
            <div>
              <label htmlFor="fullname" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Full name
              </label>
              <input
                id="fullname"
                type="text"
                className="clay-input"
                placeholder="John Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="email" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Email address
              </label>
              <input
                id="email"
                type="email"
                className="clay-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="password" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                Password
              </label>
              <input
                id="password"
                type="password"
                className="clay-input"
                placeholder="Min. 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>

            {error && (
              <div
                style={{
                  background: 'rgba(244, 63, 94, 0.12)',
                  border: '1px solid rgba(244, 63, 94, 0.3)',
                  borderRadius: 'var(--radius-md)',
                  padding: '10px 14px',
                  fontSize: '0.85rem',
                  color: 'var(--accent-rose)',
                }}
              >
                {error}
              </div>
            )}

            <button
              id="btn-email-signup"
              type="submit"
              className="clay-btn clay-btn-primary"
              style={{ justifyContent: 'center', marginTop: 4 }}
              disabled={loading}
            >
              {loading ? <div className="spinner" /> : 'Create Account →'}
            </button>
          </form>
        </div>

        <p className="text-center mt-6" style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
          Already have an account?{' '}
          <Link href="/login" style={{ color: 'var(--accent-violet-2)', fontWeight: 600, textDecoration: 'none' }}>
            Sign in →
          </Link>
        </p>
      </div>
    </div>
  );
}

