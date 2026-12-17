// @vitest-environment jsdom
import React from 'react';
import { Timestamp } from 'firebase/firestore';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { IncidentCard } from '../src/components/IncidentCard';
import {
  IncidentStatusLabel,
  PriorityLabel,
  TeamAvailabilityLabel,
} from '../src/components/StatusChips';
import {
  DisasterCategory,
  type Incident,
  IncidentStatus,
  PriorityLevel,
  TeamAvailability,
  UserRole,
} from '../src/types/domain';

const mockUseResQ = vi.fn();

vi.mock('../src/context/ResQContext', () => ({
  useResQ: () => mockUseResQ(),
  getRoleDashboardPath: (role: UserRole) => {
    switch (role) {
      case UserRole.RESPONDER:
        return '/responder';
      case UserRole.AUTHORITY:
        return '/authority';
      case UserRole.ADMIN:
        return '/admin';
      default:
        return '/citizen';
    }
  },
}));

import { ProtectedRoute } from '../src/App';

function renderWithRouter(initialPath: string, ui: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/login" element={<div>Login Page Screen</div>} />
        <Route path="/citizen" element={<div>Citizen Workspace Screen</div>} />
        <Route path="/admin" element={ui} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ResQAI RBAC Route Guards & Core UI Components', () => {
  beforeEach(() => {
    mockUseResQ.mockReset();
  });

  it('redirects unauthenticated users to /login', () => {
    mockUseResQ.mockReturnValue({
      authReady: true,
      firebaseUser: null,
      userProfile: null,
      effectiveRole: UserRole.CITIZEN,
    });

    renderWithRouter(
      '/admin',
      <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
        <div>Admin Console</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Login Page Screen')).toBeInTheDocument();
  });

  it('blocks suspended accounts from entering protected workspaces', () => {
    mockUseResQ.mockReturnValue({
      authReady: true,
      firebaseUser: { uid: 'u1' },
      userProfile: {
        userId: 'u1',
        email: 'suspended@example.com',
        role: UserRole.CITIZEN,
        active: false,
      },
      effectiveRole: UserRole.CITIZEN,
    });

    renderWithRouter(
      '/admin',
      <ProtectedRoute allowedRoles={[UserRole.CITIZEN]}>
        <div>Citizen Content</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Account Suspended')).toBeInTheDocument();
    expect(screen.queryByText('Citizen Content')).not.toBeInTheDocument();
  });

  it('redirects non-admin Citizen away from Admin route to Citizen Workspace', () => {
    mockUseResQ.mockReturnValue({
      authReady: true,
      firebaseUser: { uid: 'u2' },
      userProfile: {
        userId: 'u2',
        email: 'citizen@example.com',
        role: UserRole.CITIZEN,
        active: true,
      },
      effectiveRole: UserRole.CITIZEN,
    });

    renderWithRouter(
      '/admin',
      <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
        <div>Admin Secret Panel</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Citizen Workspace Screen')).toBeInTheDocument();
    expect(screen.queryByText('Admin Secret Panel')).not.toBeInTheDocument();
  });

  it('renders Admin route when user role is ADMIN and active', () => {
    mockUseResQ.mockReturnValue({
      authReady: true,
      firebaseUser: { uid: 'admin_1' },
      userProfile: {
        userId: 'admin_1',
        email: 'adarshverma7376@gmail.com',
        role: UserRole.ADMIN,
        active: true,
      },
      effectiveRole: UserRole.ADMIN,
    });

    renderWithRouter(
      '/admin',
      <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
        <div>Admin Secret Panel</div>
      </ProtectedRoute>
    );

    expect(screen.getByText('Admin Secret Panel')).toBeInTheDocument();
  });

  it('renders IncidentCard with duplicate warning, priority score, and status chips', () => {
    const incident: Incident = {
      id: 'inc_ui_1',
      reporterId: 'u1',
      reporterName: 'Reporter',
      contactInfo: '+1-555-0199',
      title: 'Hospital Power Outage & Flooding',
      category: DisasterCategory.FLOOD,
      description: 'Generator basement flooded',
      severityInfo: 'Critical',
      affectedPeople: 18,
      locality: 'East Harbour',
      address: '44 Dock St',
      latitude: 28.61,
      longitude: 77.21,
      priorityLevel: PriorityLevel.CRITICAL,
      priorityScore: 91,
      aiSummary: 'Flooded backup power at East Harbour clinic.',
      aiUrgencyIndicators: ['Medical risk'],
      aiConfidence: 0.9,
      aiRecommendationReason: 'Swiftwater Alpha recommended',
      aiSource: 'GEMINI',
      possibleDuplicateOfId: 'inc_prev_1',
      duplicateSimilarityNote: '320 m from similar flood alert',
      status: IncidentStatus.DISPATCHED,
      verifiedByAuthority: true,
      assignedTeamName: 'Swiftwater Alpha',
      authorizedUids: ['u1'],
      idempotencyKey: 'k1',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    render(
      <MemoryRouter>
        <IncidentCard incident={incident} distanceKm={1.4} />
        <TeamAvailabilityLabel status={TeamAvailability.AVAILABLE} />
      </MemoryRouter>
    );

    expect(screen.getByText('Hospital Power Outage & Flooding')).toBeInTheDocument();
    expect(screen.getByText(/Critical · 91/i)).toBeInTheDocument();
    expect(screen.getByText('Dispatched')).toBeInTheDocument();
    expect(screen.getByText(/Possible duplicate flagged/i)).toBeInTheDocument();
    expect(screen.getByText(/18 affected/i)).toBeInTheDocument();
    expect(screen.getByText('Team: Swiftwater Alpha')).toBeInTheDocument();
    expect(screen.getByText('Available')).toBeInTheDocument();
  });

  it('renders PriorityLabel and IncidentStatusLabel consistently', () => {
    render(
      <>
        <PriorityLabel level={PriorityLevel.HIGH} score={67} />
        <IncidentStatusLabel status={IncidentStatus.RESOLVED} />
      </>
    );

    expect(screen.getByText(/High · 67/i)).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
  });
});
