import type { Metadata } from 'next';
import '@/styles/globals.css';
import { AuthProvider } from '@/contexts/AuthContext';

export const metadata: Metadata = {
  title: 'ResumeForge — AI-Powered ATS Resume Builder',
  description:
    'Generate highly tailored, ATS-friendly LaTeX resumes from your LinkedIn profile and GitHub repositories using AI. Powered by OpenRouter free models.',
  keywords: 'resume builder, ATS resume, LaTeX resume, AI resume, LinkedIn PDF, GitHub resume',
  openGraph: {
    title: 'ResumeForge — AI-Powered ATS Resume Builder',
    description: 'Generate tailored, ATS-friendly LaTeX resumes in seconds.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        <AuthProvider>
          {/* Hand-drawn ambient paper watermarks */}
          <div className="blob-bg" aria-hidden="true">
            <div className="blob blob-1" />
            <div className="blob blob-2" />
            <div className="blob blob-3" />
          </div>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
