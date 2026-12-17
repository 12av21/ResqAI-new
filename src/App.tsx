import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getRoleDashboardPath, useResQ } from './context/ResQContext';
import { UserRole } from './types/domain';
import { HomePage } from './pages/public/HomePage';
import { AboutPage } from './pages/public/AboutPage';
import { FeaturesPage } from './pages/public/FeaturesPage';
import { HowItWorksPage } from './pages/public/HowItWorksPage';
import { PreparednessPage } from './pages/public/PreparednessPage';
import { ContactPage } from './pages/public/ContactPage';
import { LoginPage } from './pages/public/LoginPage';
import { SignupPage } from './pages/public/SignupPage';
import { PrivacyPolicyPage } from './pages/public/PrivacyPolicyPage';
import { CitizenDashboardPage } from './pages/app/CitizenDashboardPage';
import { ResponderDashboardPage } from './pages/app/ResponderDashboardPage';
import { AuthorityDashboardPage } from './pages/app/AuthorityDashboardPage';
import { AdminDashboardPage } from './pages/app/AdminDashboardPage';
import { IncidentDetailsPage } from './pages/app/IncidentDetailsPage';
import { MapViewPage } from './pages/app/MapViewPage';
import { FacilitiesPage } from './pages/app/FacilitiesPage';
import { MissingPersonsPage } from './pages/app/MissingPersonsPage';
import { VolunteersPage } from './pages/app/VolunteersPage';
import { NotificationsPage } from './pages/app/NotificationsPage';
import { ProfileSettingsPage } from './pages/app/ProfileSettingsPage';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, children }) => {
  const { authReady, firebaseUser, userProfile, effectiveRole } = useResQ();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 text-xs font-semibold text-[#0A223C]">
          Verifying ResQAI security session...
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <Navigate to="/login" replace />;
  }

  if (!userProfile.active) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-6 text-center space-y-2 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-red-700">Account Suspended</p>
          <p className="text-sm font-semibold text-[#0A223C]">
            Access for {userProfile.email} has been suspended by an administrator.
          </p>
          <p className="text-xs text-slate-600">
            Contact your emergency operations administrator if you require access restoration.
          </p>
        </div>
      </div>
    );
  }

  if (
    allowedRoles &&
    userProfile.role !== UserRole.ADMIN &&
    !allowedRoles.includes(effectiveRole)
  ) {
    return <Navigate to={getRoleDashboardPath(effectiveRole)} replace />;
  }

  return <>{children}</>;
};

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Website */}
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/preparedness" element={<PreparednessPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />

        {/* Authenticated Role Workspaces */}
        <Route
          path="/citizen"
          element={
            <ProtectedRoute
              allowedRoles={[UserRole.CITIZEN, UserRole.RESPONDER, UserRole.AUTHORITY, UserRole.ADMIN]}
            >
              <CitizenDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/responder"
          element={
            <ProtectedRoute allowedRoles={[UserRole.RESPONDER, UserRole.ADMIN]}>
              <ResponderDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/authority"
          element={
            <ProtectedRoute allowedRoles={[UserRole.AUTHORITY, UserRole.ADMIN]}>
              <AuthorityDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Shared Authenticated Operations Views */}
        <Route
          path="/incidents/:id"
          element={
            <ProtectedRoute>
              <IncidentDetailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/map"
          element={
            <ProtectedRoute>
              <MapViewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/facilities"
          element={
            <ProtectedRoute>
              <FacilitiesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/missing"
          element={
            <ProtectedRoute>
              <MissingPersonsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/volunteers"
          element={
            <ProtectedRoute>
              <VolunteersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfileSettingsPage />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
