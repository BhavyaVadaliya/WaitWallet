import { NavLink, Outlet } from 'react-router-dom';

import { useAuth } from '@/lib/auth';

type NavItem = {
  to: string;
  label: string;
  emoji: string;
  /** Hidden from the nav unless the user holds one of these roles. */
  requires?: 'moderator' | 'superAdmin';
};

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', emoji: '📊' },
      { to: '/analytics', label: 'Analytics', emoji: '📈' },
    ],
  },
  {
    title: 'Community',
    items: [
      { to: '/users', label: 'Users', emoji: '👥' },
      { to: '/requests', label: 'Purchase requests', emoji: '🛍️' },
      { to: '/comments', label: 'Comments', emoji: '💬' },
      { to: '/groups', label: 'Groups', emoji: '🔒' },
    ],
  },
  {
    title: 'Moderation',
    items: [
      { to: '/reports', label: 'Reports', emoji: '🚩', requires: 'moderator' },
      { to: '/audit', label: 'Audit log', emoji: '📜', requires: 'moderator' },
    ],
  },
  {
    title: 'Content',
    items: [
      { to: '/categories', label: 'Categories', emoji: '🗂️', requires: 'moderator' },
      { to: '/games', label: 'Game products', emoji: '🎯', requires: 'moderator' },
      { to: '/notifications', label: 'Notifications', emoji: '🔔', requires: 'moderator' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/admins', label: 'Admin users', emoji: '🛡️', requires: 'superAdmin' },
      { to: '/settings', label: 'App settings', emoji: '⚙️', requires: 'superAdmin' },
    ],
  },
];

export function Layout() {
  const { session, roles, isModerator, isSuperAdmin, signOut } = useAuth();

  const canSee = (item: NavItem) => {
    if (item.requires === 'superAdmin') return isSuperAdmin;
    if (item.requires === 'moderator') return isModerator;
    return true;
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">💚</span>
          <div>
            <div className="brand-name">WaitWallet</div>
            <div className="brand-sub">Admin console</div>
          </div>
        </div>

        {SECTIONS.map((section) => {
          const visible = section.items.filter(canSee);
          if (visible.length === 0) return null;

          return (
            <div key={section.title}>
              <div className="nav-section">{section.title}</div>
              {visible.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <span>{item.emoji}</span>
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          );
        })}

        <div style={{ marginTop: 'auto', paddingTop: 20 }}>
          <div style={{ padding: '0 10px 10px' }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{session?.user.email}</div>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              {roles.length > 0 ? roles.join(', ') : 'no role'}
            </div>
          </div>
          <button
            className="btn outline sm"
            style={{ width: '100%' }}
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
