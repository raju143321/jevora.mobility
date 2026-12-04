import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { JevoraAiChatbot } from './components/JevoraAiChatbot';
import { AuthPortalPage } from './pages/AuthPortalPage';
import { PassengerPortal } from './pages/PassengerPortal';
import { CaptainPortal } from './pages/CaptainPortal';
import { AdminPortal } from './pages/AdminPortal';
import { SupportPortal } from './pages/SupportPortal';
import type { UserRole } from './types/domain';

function RoleHomeRedirect({ role }: { role: UserRole }) {
  const pathMap: Record<UserRole, string> = {
    passenger: '/passenger',
    captain: '/captain',
    admin: '/admin',
    support: '/support',
  };
  return <Navigate to={pathMap[role]} replace />;
}

function ProtectedRoute({ allowed, children }: { allowed: UserRole; children: JSX.Element }) {
  const { loading, user, role } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-navy-900 text-warm-50 flex items-center justify-center text-sm font-semibold">
        Verifying JEVORA session...
      </div>
    );
  }
  if (!user || !role) {
    return <Navigate to="/auth" replace />;
  }
  if (role !== allowed) {
    return <RoleHomeRedirect role={role} />;
  }
  return children;
}

function AppRoutes() {
  const { loading, user, role } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-900 text-warm-50 flex items-center justify-center text-sm font-semibold">
        Loading JEVORA Mobility Platform...
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/auth"
        element={user && role ? <RoleHomeRedirect role={role} /> : <AuthPortalPage />}
      />
      <Route
        path="/passenger/*"
        element={
          <ProtectedRoute allowed="passenger">
            <PassengerPortal />
          </ProtectedRoute>
        }
      />
      <Route
        path="/captain/*"
        element={
          <ProtectedRoute allowed="captain">
            <CaptainPortal />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/*"
        element={
          <ProtectedRoute allowed="admin">
            <AdminPortal />
          </ProtectedRoute>
        }
      />
      <Route
        path="/support/*"
        element={
          <ProtectedRoute allowed="support">
            <SupportPortal />
          </ProtectedRoute>
        }
      />
      <Route
        path="*"
        element={user && role ? <RoleHomeRedirect role={role} /> : <Navigate to="/auth" replace />}
      />
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
        <JevoraAiChatbot />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
