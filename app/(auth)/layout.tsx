import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign In — ResumeForge',
  description: 'Sign in to your ResumeForge account',
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
