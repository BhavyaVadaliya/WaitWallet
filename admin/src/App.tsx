import { Navigate, Route, Routes } from 'react-router-dom';

import { Layout } from '@/components/Layout';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { Admins } from '@/pages/Admins';
import { Analytics } from '@/pages/Analytics';
import { AuditLogs } from '@/pages/AuditLogs';
import { Categories } from '@/pages/Categories';
import { Comments } from '@/pages/Comments';
import { Dashboard } from '@/pages/Dashboard';
import { Games } from '@/pages/Games';
import { Groups } from '@/pages/Groups';
import { Login } from '@/pages/Login';
import { Notifications } from '@/pages/Notifications';
import { Reports } from '@/pages/Reports';
import { Requests } from '@/pages/Requests';
import { Settings } from '@/pages/Settings';
import { Users } from '@/pages/Users';

/**
 * Routing is a convenience, not a security boundary.
 *
 * Gating routes on `isStaff` keeps non-staff out of the UI, but the
 * real protection is that every query these pages make is refused by
 * Row Level Security for a user without the right role. Someone who
 * edits the bundle to render <Admins /> gets an empty table and a
 * permission error, not data.
 */
export function App() {
  const { session, isStaff, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <Loading label="Checking your access…" />
      </div>
    );
  }

  if (!session || !isStaff) {
    return <Login />;
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="users" element={<Users />} />
        <Route path="requests" element={<Requests />} />
        <Route path="comments" element={<Comments />} />
        <Route path="groups" element={<Groups />} />
        <Route path="reports" element={<Reports />} />
        <Route path="audit" element={<AuditLogs />} />
        <Route path="categories" element={<Categories />} />
        <Route path="games" element={<Games />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="admins" element={<Admins />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
