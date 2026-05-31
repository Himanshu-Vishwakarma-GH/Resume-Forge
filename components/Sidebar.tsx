'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

const NAV_ITEMS = [
  { href: '/dashboard', icon: '✦', label: 'New Resume' },
  { href: '/history',   icon: '◷', label: 'History' },
];

const BOTTOM_ITEMS = [
  { href: '/editor',   icon: '⌨', label: 'LaTeX Editor' },
  { href: '/settings', icon: '⚙', label: 'Settings' },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { user, logOut } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await logOut();
    router.replace('/login');
  };

  const initials = user?.displayName
    ? user.displayName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
    : user?.email?.[0]?.toUpperCase() ?? '?';

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">⚡</div>
        <span className="sidebar-logo-text">ResumeForge</span>
      </div>

      {/* Main Nav */}
      <nav className="sidebar-nav">
        <span className="sidebar-section-label">Workspace</span>

        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`sidebar-link ${pathname === item.href ? 'active' : ''}`}
          >
            <span className="sidebar-link-icon">{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        ))}

        <span className="sidebar-section-label" style={{ marginTop: 8 }}>Tools</span>

        {BOTTOM_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`sidebar-link ${pathname === item.href ? 'active' : ''}`}
          >
            <span className="sidebar-link-icon">{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        ))}

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* Logout */}
        <button
          onClick={handleLogout}
          className="sidebar-link"
          style={{ border: 'none', background: 'none', cursor: 'pointer', width: '100%', textAlign: 'left' }}
        >
          <span className="sidebar-link-icon">⎋</span>
          <span>Sign Out</span>
        </button>
      </nav>

      {/* User Footer */}
      <div className="sidebar-footer">
        <Link href="/settings" style={{ textDecoration: 'none' }}>
          <div className="sidebar-user">
            <div className="sidebar-avatar">{initials}</div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">
                {user?.displayName ?? 'User'}
              </div>
              <div className="sidebar-user-email">{user?.email}</div>
            </div>
          </div>
        </Link>
      </div>
    </aside>
  );
}
