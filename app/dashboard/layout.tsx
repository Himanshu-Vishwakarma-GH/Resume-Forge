import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dashboard — ResumeForge',
  description: 'Generate your tailored ATS-friendly resume',
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
