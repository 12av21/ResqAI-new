import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  enqueueOfflineSos,
  getOfflineSosQueue,
  getReadNotificationIds,
  loadCacheSnapshot,
  markNotificationIdsRead,
  removeOfflineSosRecord,
  saveCacheSnapshot,
  updateOfflineSosSyncState,
} from '../lib/offlineDb';
import { analyzeIncidentWithAi, compareMissingPersonWithAi, type AiFaceComparisonResult } from '../lib/resqAiClient';
import {
  addSafetyContact,
  createHazardReport,
  createMissingPerson,
  createSupplyRequest,
  deleteSafetyContact,
  ensureUserProfile,
  initializeRegionalInfrastructure,
  observeAllIncidents,
  observeAllUsers,
  observeAssignedIncidents,
  observeAuditLogs,
  observeCurrentUserProfile,
  observeEmergencyBroadcasts,
  observeFacilities,
  observeHazardReports,
  observeMissingPersons,
  observeMyIncidents,
  observeRescueTeams,
  observeSafetyContacts,
  observeSupplyRequests,
  observeSystemSettings,
  observeVolunteers,
  publishEmergencyBroadcast,
  recordMissingPersonAiCandidate,
  saveFacility,
  saveRescueTeam,
  submitIncidentOnline,
  toggleHazardVerification,
  updateOwnProfile,
  updateOwnSubmittedIncident,
  updateResponderMissionStatus,
  updateSupplyRequestStatus,
  updateSystemSettings,
  updateTeamTelemetry,
  updateUserRoleAndStatus,
  upsertOwnVolunteerProfile,
  verifyAndAssignVolunteer,
  verifyAndDispatchIncident,
  verifyMissingPersonMatch,
} from '../lib/resqRepository';
import {
  type AppNotification,
  type AuditLog,
  DEFAULT_SYSTEM_SETTINGS,
  DisasterCategory,
  type EmergencyBroadcast,
  type Facility,
  type HazardReport,
  type HazardType,
  type Incident,
  INCIDENT_STATUS_LABELS,
  IncidentStatus,
  type MissingPerson,
  MissingStatus,
  type OfflineSosRecord,
  PriorityLevel,
  type RescueTeam,
  type SafetyContact,
  type SupplyRequest,
  type SupplyRequestStatus,
  type SupplyResourceType,
  type SystemSettings,
  TeamAvailability,
  type UserProfile,
  UserRole,
  type VolunteerAvailability,
  type VolunteerProfile,
} from '../types/domain';

export interface SosFormSubmission {
  title: string;
  category: DisasterCategory;
  description: string;
  severityInfo: string;
  affectedPeople: number;
  locality: string;
  address: string;
  contactInfo: string;
  latitude: number;
  longitude: number;
  evidenceBase64?: string | null;
  evidenceLabel?: string | null;
  language?: string;
  forceOfflineOnly?: boolean;
}

export interface SosSubmissionOutcome {
  mode: 'ONLINE' | 'OFFLINE_QUEUED';
  incidentId?: string;
  priorityLevel?: PriorityLevel;
  priorityScore?: number;
  aiSource?: 'GEMINI' | 'FALLBACK_RULES';
  message: string;
}

interface ToastBanner {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface ResQContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  effectiveRole: UserRole;
  adminPreviewRole: UserRole | null;
  setAdminPreviewRole: (role: UserRole | null) => void;
  isOnline: boolean;
  syncingQueue: boolean;
  userLat: number;
  userLon: number;
  gpsDetected: boolean;
  gpsBusy: boolean;
  gpsStatusNote: string | null;
  detectCurrentLocation: () => Promise<void>;
  setManualCoordinates: (lat: number, lon: number) => void;
  myIncidents: Incident[];
  assignedIncidents: Incident[];
  allIncidents: Incident[];
  rescueTeams: RescueTeam[];
  facilities: Facility[];
  missingPersons: MissingPerson[];
  allUsers: UserProfile[];
  auditLogs: AuditLog[];
  hazardReports: HazardReport[];
  broadcasts: EmergencyBroadcast[];
  volunteers: VolunteerProfile[];
  supplyRequests: SupplyRequest[];
  safetyContacts: SafetyContact[];
  systemSettings: SystemSettings;
  offlineQueue: OfflineSosRecord[];
  notifications: AppNotification[];
  unreadNotificationCount: number;
  browserAlertsEnabled: boolean;
  requestBrowserAlerts: () => Promise<void>;
  markNotificationsRead: (ids?: string[]) => Promise<void>;
  toast: ToastBanner | null;
  showToast: (text: string, tone?: ToastBanner['tone']) => void;
  clearToast: () => void;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<UserProfile | null>;
  signUpWithEmail: (params: {
    displayName: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<UserProfile | null>;
  signInWithEmail: (email: string, password: string) => Promise<UserProfile | null>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  adminCreateUser: (params: {
    displayName: string;
    email: string;
    role: UserRole;
    department?: string;
    region?: string;
    phone?: string;
    password?: string;
  }) => Promise<{ user: UserProfile; passwordSetupLink?: string }>;
  signOutUser: () => Promise<void>;
  submitSosReport: (input: SosFormSubmission) => Promise<SosSubmissionOutcome>;
  syncOfflineQueueNow: () => Promise<number>;
  removeQueuedReport: (idempotencyKey: string) => Promise<void>;
  updateCitizenIncident: (params: {
    incidentId: string;
    description: string;
    affectedPeople: number;
    severityInfo: string;
    cancel?: boolean;
  }) => Promise<void>;
  verifyAndDispatch: (params: {
    incident: Incident;
    newStatus: IncidentStatus;
    overridePriority?: PriorityLevel | null;
    overrideScore?: number | null;
    overrideReason?: string | null;
    team?: RescueTeam | null;
    hospitalId?: string | null;
    shelterId?: string | null;
    mergeDuplicateIntoId?: string | null;
  }) => Promise<void>;
  updateMissionStatus: (params: {
    incident: Incident;
    newStatus: IncidentStatus;
    rescueReport: string;
  }) => Promise<void>;
  updateTeamStatus: (
    teamId: string,
    availability: TeamAvailability,
    lat: number,
    lon: number
  ) => Promise<void>;
  upsertRescueTeam: (team: Omit<RescueTeam, 'createdAt' | 'updatedAt'>) => Promise<void>;
  upsertFacility: (facility: Omit<Facility, 'createdAt' | 'updatedAt'>) => Promise<void>;
  reportMissingPerson: (
    person: Omit<MissingPerson, 'id' | 'reporterId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  runMissingPersonMatch: (params: {
    person: MissingPerson;
    candidateBase64?: string | null;
    candidateNotes: string;
  }) => Promise<AiFaceComparisonResult>;
  verifyMissingPerson: (
    personId: string,
    confirmFound: boolean,
    note: string
  ) => Promise<void>;
  updateUserProfileDetails: (displayName: string, phone: string | null) => Promise<void>;
  updateAdminUserRbac: (targetUid: string, role: UserRole, active: boolean) => Promise<void>;
  saveSystemSettingsConfig: (settings: SystemSettings) => Promise<void>;
  seedRegionalInfrastructure: () => Promise<void>;
  reportHazard: (params: {
    hazardType: HazardType;
    title: string;
    description: string;
    locality: string;
    latitude: number;
    longitude: number;
    severity: PriorityLevel;
  }) => Promise<string>;
  setHazardStatus: (hazardId: string, verified: boolean, active: boolean) => Promise<void>;
  sendBroadcast: (params: {
    title: string;
    message: string;
    targetLocality: string;
    severity: 'CRITICAL' | 'WARNING' | 'ADVISORY';
    language: string;
  }) => Promise<string>;
  saveVolunteer: (params: {
    displayName: string;
    contactPhone: string;
    locality: string;
    latitude: number;
    longitude: number;
    skills: string[];
    availability: VolunteerAvailability;
    lastCheckInNote?: string;
  }) => Promise<void>;
  assignVolunteerTask: (params: {
    volunteerId: string;
    verified: boolean;
    assignedTask: string;
  }) => Promise<void>;
  requestSupplies: (params: {
    resourceType: SupplyResourceType;
    itemName: string;
    quantity: number;
    unit: string;
    locality: string;
    urgency: PriorityLevel;
    notes?: string;
  }) => Promise<string>;
  setSupplyStatus: (requestId: string, status: SupplyRequestStatus) => Promise<void>;
  createSafetyContact: (params: {
    name: string;
    relation: string;
    phone: string;
    email?: string;
  }) => Promise<void>;
  removeSafetyContact: (contactId: string) => Promise<void>;
}

const ResQContext = createContext<ResQContextValue | null>(null);

export function getRoleDashboardPath(role: UserRole): string {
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
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `sos_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const ResQProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [adminPreviewRole, setAdminPreviewRole] = useState<UserRole | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncingQueue, setSyncingQueue] = useState(false);

  const [userLat, setUserLat] = useState(37.7749);
  const [userLon, setUserLon] = useState(-122.4194);
  const [gpsDetected, setGpsDetected] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsStatusNote, setGpsStatusNote] = useState<string | null>(null);

  const [myIncidents, setMyIncidents] = useState<Incident[]>([]);
  const [assignedIncidents, setAssignedIncidents] = useState<Incident[]>([]);
  const [allIncidents, setAllIncidents] = useState<Incident[]>([]);
  const [rescueTeams, setRescueTeams] = useState<RescueTeam[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [missingPersons, setMissingPersons] = useState<MissingPerson[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [hazardReports, setHazardReports] = useState<HazardReport[]>([]);
  const [broadcasts, setBroadcasts] = useState<EmergencyBroadcast[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerProfile[]>([]);
  const [supplyRequests, setSupplyRequests] = useState<SupplyRequest[]>([]);
  const [safetyContacts, setSafetyContacts] = useState<SafetyContact[]>([]);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [offlineQueue, setOfflineQueue] = useState<OfflineSosRecord[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState<boolean>(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastBanner | null>(null);

  const syncLockRef = useRef(false);
  const lastNotifiedIdsRef = useRef<Set<string>>(new Set());
  const pendingSignupMetaRef = useRef<{ displayName: string; phone: string | null } | null>(null);

  const showToast = useCallback((text: string, tone: ToastBanner['tone'] = 'info') => {
    setToast({ id: String(Date.now()), text, tone });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Network connectivity listener
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Load persisted notification read IDs & cached offline data
  useEffect(() => {
    void getReadNotificationIds().then(setReadIds);
    void loadCacheSnapshot<Facility[]>('facilities').then((cached) => {
      if (cached && cached.length > 0) setFacilities(cached);
    });
    void loadCacheSnapshot<RescueTeam[]>('rescue_teams').then((cached) => {
      if (cached && cached.length > 0) setRescueTeams(cached);
    });
  }, []);

  // Auth listener with offline cached profile fallback so offline reload keeps Citizen SOS access
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setAdminPreviewRole(null);
        setMyIncidents([]);
        setAssignedIncidents([]);
        setAllIncidents([]);
        setAllUsers([]);
        setAuditLogs([]);
        setHazardReports([]);
        setBroadcasts([]);
        setVolunteers([]);
        setSupplyRequests([]);
        setSafetyContacts([]);
        setOfflineQueue([]);
        setAuthReady(true);
        return;
      }

      void ensureUserProfile(pendingSignupMetaRef.current ?? undefined)
        .then((prof) => {
          setUserProfile(prof);
          void saveCacheSnapshot(`user_profile_${prof.userId}`, prof);
          setAuthReady(true);
        })
        .catch(async (err) => {
          const cached = await loadCacheSnapshot<UserProfile>(`user_profile_${user.uid}`);
          if (cached) {
            setUserProfile(cached);
          } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setUserProfile({
              id: user.uid,
              userId: user.uid,
              displayName: (user.displayName || user.email?.split('@')[0] || 'ResQAI Citizen').slice(0, 80),
              email: (user.email || 'offline@resqai.app').slice(0, 120),
              role: UserRole.CITIZEN,
              active: true,
            });
          } else {
            console.error('Failed to ensure user profile:', err);
          }
          setAuthReady(true);
        });

      void getOfflineSosQueue(user.uid).then(setOfflineQueue);
    });
    return () => unsub();
  }, []);

  // Revalidate user profile from server whenever browser reconnects
  useEffect(() => {
    if (!isOnline || !firebaseUser) return;
    void ensureUserProfile()
      .then((prof) => {
        setUserProfile(prof);
        void saveCacheSnapshot(`user_profile_${prof.userId}`, prof);
      })
      .catch(() => {
        // Keep current state if transient reconnect error occurs
      });
  }, [isOnline, firebaseUser]);

  // Observe user profile in real time
  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = observeCurrentUserProfile(firebaseUser.uid, (prof) => {
      if (prof) {
        setUserProfile(prof);
        void saveCacheSnapshot(`user_profile_${prof.userId}`, prof);
      }
    });
    return () => unsub();
  }, [firebaseUser]);

  const effectiveRole: UserRole = useMemo(() => {
    if (!userProfile) return UserRole.CITIZEN;
    if (userProfile.role === UserRole.ADMIN && adminPreviewRole) {
      return adminPreviewRole;
    }
    return userProfile.role;
  }, [userProfile, adminPreviewRole]);

  // Role-scoped Firestore real-time subscriptions
  useEffect(() => {
    if (!firebaseUser || !userProfile) return;

    const unsubs: Array<() => void> = [];

    unsubs.push(observeSystemSettings(setSystemSettings));
    unsubs.push(
      observeRescueTeams((teams) => {
        setRescueTeams(teams);
        void saveCacheSnapshot('rescue_teams', teams);
      })
    );
    unsubs.push(
      observeFacilities((facs) => {
        setFacilities(facs);
        void saveCacheSnapshot('facilities', facs);
      })
    );
    unsubs.push(observeMissingPersons(setMissingPersons));
    unsubs.push(observeMyIncidents(firebaseUser.uid, setMyIncidents));
    unsubs.push(observeHazardReports(setHazardReports));
    unsubs.push(observeEmergencyBroadcasts(setBroadcasts));
    unsubs.push(observeVolunteers(setVolunteers));
    unsubs.push(observeSupplyRequests(setSupplyRequests));
    unsubs.push(observeSafetyContacts(firebaseUser.uid, setSafetyContacts));

    if (
      userProfile.role === UserRole.RESPONDER ||
      userProfile.role === UserRole.AUTHORITY ||
      userProfile.role === UserRole.ADMIN
    ) {
      unsubs.push(observeAssignedIncidents(firebaseUser.uid, setAssignedIncidents));
    } else {
      setAssignedIncidents([]);
    }

    if (userProfile.role === UserRole.AUTHORITY || userProfile.role === UserRole.ADMIN) {
      unsubs.push(observeAllIncidents(setAllIncidents));
      unsubs.push(observeAllUsers(setAllUsers));
    } else {
      setAllIncidents([]);
      setAllUsers([]);
    }

    if (userProfile.role === UserRole.ADMIN) {
      unsubs.push(observeAuditLogs(setAuditLogs));
    } else {
      setAuditLogs([]);
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [firebaseUser, userProfile]);

  const detectCurrentLocation = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatusNote('Browser geolocation unavailable; enter coordinates manually.');
      return;
    }
    setGpsBusy(true);
    setGpsStatusNote(null);
    await new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserLat(Number(pos.coords.latitude.toFixed(6)));
          setUserLon(Number(pos.coords.longitude.toFixed(6)));
          setGpsDetected(true);
          setGpsStatusNote('Live GPS coordinates locked.');
          setGpsBusy(false);
          resolve();
        },
        (err) => {
          setGpsStatusNote(err.message || 'Location permission declined; edit coordinates manually.');
          setGpsBusy(false);
          resolve();
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
      );
    });
  }, []);

  const setManualCoordinates = useCallback((lat: number, lon: number) => {
    if (Number.isFinite(lat)) setUserLat(Math.max(-90, Math.min(90, lat)));
    if (Number.isFinite(lon)) setUserLon(Math.max(-180, Math.min(180, lon)));
  }, []);

  const formatAuthError = (err: unknown, fallback: string): string => {
    const code = (err as { code?: string })?.code ?? '';
    switch (code) {
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Please sign in or reset your password.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password. Please verify your credentials.';
      case 'auth/weak-password':
        return 'Password must be at least 6 characters long.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/network-request-failed':
        return 'Network error reaching authentication service. Check your connection and retry.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait briefly before trying again.';
      case 'auth/user-disabled':
        return 'This account has been disabled by an administrator.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled on this Firebase project yet. Enable it in Firebase Console → Authentication → Sign-in method, or use Google Sign-In.';
      default:
        return err instanceof Error ? err.message : fallback;
    }
  };

  const signInWithGoogle = useCallback(async (): Promise<UserProfile | null> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      const profile = await ensureUserProfile();
      setUserProfile(profile);
      showToast(`Signed in as ${profile.displayName} (${profile.role})`, 'success');
      return profile;
    } catch (err) {
      const msg = formatAuthError(err, 'Google Sign-In failed.');
      setAuthError(msg);
      showToast(msg, 'error');
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const signUpWithEmail = useCallback(
    async (params: {
      displayName: string;
      email: string;
      password: string;
      phone?: string;
    }): Promise<UserProfile | null> => {
      const cleanName = params.displayName.trim().slice(0, 80);
      const cleanEmail = params.email.trim();
      const cleanPhone = params.phone?.trim() ? params.phone.trim().slice(0, 30) : null;
      if (cleanName.length < 2) {
        const msg = 'Full name must be at least 2 characters.';
        setAuthError(msg);
        return null;
      }
      if (!cleanEmail.includes('@')) {
        const msg = 'Please enter a valid email address.';
        setAuthError(msg);
        return null;
      }
      if (params.password.length < 6) {
        const msg = 'Password must be at least 6 characters.';
        setAuthError(msg);
        return null;
      }

      setAuthBusy(true);
      setAuthError(null);
      pendingSignupMetaRef.current = { displayName: cleanName, phone: cleanPhone };
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        await updateProfile(cred.user, { displayName: cleanName });
        const profile = await ensureUserProfile({
          displayName: cleanName,
          phone: cleanPhone,
        });
        setUserProfile(profile);
        void saveCacheSnapshot(`user_profile_${profile.userId}`, profile);
        showToast(`Account created as ${profile.displayName} (${profile.role})`, 'success');
        return profile;
      } catch (err) {
        const msg = formatAuthError(err, 'Registration failed.');
        setAuthError(msg);
        showToast(msg, 'error');
        return null;
      } finally {
        pendingSignupMetaRef.current = null;
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<UserProfile | null> => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        const profile = await ensureUserProfile();
        setUserProfile(profile);
        void saveCacheSnapshot(`user_profile_${profile.userId}`, profile);
        if (!profile.active) {
          const msg = `Account ${profile.email} is suspended by an administrator.`;
          setAuthError(msg);
          showToast(msg, 'error');
        } else {
          showToast(`Signed in as ${profile.displayName} (${profile.role})`, 'success');
        }
        return profile;
      } catch (err) {
        const msg = formatAuthError(err, 'Email sign-in failed.');
        setAuthError(msg);
        showToast(msg, 'error');
        return null;
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<boolean> => {
      const cleanEmail = email.trim();
      if (!cleanEmail.includes('@')) {
        const msg = 'Enter a valid email address to receive a password reset link.';
        setAuthError(msg);
        return false;
      }
      setAuthBusy(true);
      setAuthError(null);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        showToast(`Password reset instructions sent to ${cleanEmail}.`, 'success');
        return true;
      } catch (err) {
        const msg = formatAuthError(err, 'Failed to send password reset email.');
        setAuthError(msg);
        showToast(msg, 'error');
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const adminCreateUser = useCallback(
    async (params: {
      displayName: string;
      email: string;
      role: UserRole;
      department?: string;
      region?: string;
      phone?: string;
      password?: string;
    }): Promise<{ user: UserProfile; passwordSetupLink?: string }> => {
      const user = auth.currentUser;
      if (!user) throw new Error('Admin authentication required.');
      const token = await user.getIdToken();
      const resp = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(params),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        user?: UserProfile;
        passwordSetupLink?: string;
      };
      if (!resp.ok || !data.user) {
        throw new Error(data.error || `Failed to create user (HTTP ${resp.status})`);
      }
      showToast(`Created ${data.user.role} account for ${data.user.email}.`, 'success');
      return { user: data.user, passwordSetupLink: data.passwordSetupLink };
    },
    [showToast]
  );

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setUserProfile(null);
    setAdminPreviewRole(null);
    setMyIncidents([]);
    setAssignedIncidents([]);
    setAllIncidents([]);
    setAllUsers([]);
    setAuditLogs([]);
    setSafetyContacts([]);
    setOfflineQueue([]);
    setAuthError(null);
    showToast('Signed out of ResQAI.', 'info');
  }, [showToast]);

  const refreshQueue = useCallback(async (uid: string) => {
    const items = await getOfflineSosQueue(uid);
    setOfflineQueue(items);
  }, []);

  const syncOfflineQueueNow = useCallback(async (): Promise<number> => {
    const user = auth.currentUser;
    if (!user || !navigator.onLine || syncLockRef.current) return 0;

    const pending = await getOfflineSosQueue(user.uid);
    if (pending.length === 0) return 0;

    syncLockRef.current = true;
    setSyncingQueue(true);
    let syncedCount = 0;

    try {
      const candidateIncidents =
        allIncidents.length > 0 ? allIncidents : myIncidents;
      for (const item of pending) {
        try {
          await updateOfflineSosSyncState(
            item.idempotencyKey,
            'SYNCING',
            item.retryCount,
            null
          );
          await refreshQueue(user.uid);

          const analysis = await analyzeIncidentWithAi({
            title: item.title,
            selectedCategory: item.category,
            description: item.description,
            severityInfo: item.severityInfo,
            affectedPeople: item.affectedPeople,
            locality: item.locality,
            latitude: item.latitude,
            longitude: item.longitude,
            evidenceBase64: item.evidenceBase64,
            activeIncidents: candidateIncidents,
            teams: rescueTeams,
            facilities,
            settings: systemSettings,
            isOnline: true,
          });

          await submitIncidentOnline(
            {
              reporterId: user.uid,
              reporterName: item.reporterName,
              contactInfo: item.contactInfo,
              title: item.title,
              category: analysis.suggestedCategory,
              description: item.description,
              severityInfo: item.severityInfo,
              affectedPeople: item.affectedPeople,
              locality: item.locality,
              address: item.address,
              latitude: item.latitude,
              longitude: item.longitude,
              evidenceBase64: item.evidenceBase64 ?? null,
              evidenceLabel: item.evidenceLabel ?? null,
              priorityLevel: analysis.priorityLevel,
              priorityScore: analysis.priorityScore,
              aiSummary: analysis.summary,
              aiUrgencyIndicators: analysis.urgencyIndicators,
              aiConfidence: analysis.confidence,
              aiRecommendedHospitalId: analysis.recommendedHospitalId ?? null,
              aiRecommendedShelterId: analysis.recommendedShelterId ?? null,
              aiRecommendedTeamId: analysis.recommendedTeamId ?? null,
              aiRecommendationReason: analysis.recommendationReason,
              aiSource: analysis.aiSource,
              possibleDuplicateOfId: analysis.possibleDuplicateOfId ?? null,
              duplicateSimilarityNote: analysis.duplicateNote ?? null,
              status: IncidentStatus.SUBMITTED,
              verifiedByAuthority: false,
              recommendedHospitalId: analysis.recommendedHospitalId ?? null,
              recommendedShelterId: analysis.recommendedShelterId ?? null,
              authorizedUids: [user.uid],
              idempotencyKey: item.idempotencyKey,
            },
            userProfile?.role ?? UserRole.CITIZEN
          );

          await removeOfflineSosRecord(item.idempotencyKey);
          syncedCount++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Sync failed';
          await updateOfflineSosSyncState(
            item.idempotencyKey,
            'SYNC_FAILED',
            item.retryCount + 1,
            msg
          );
        }
      }
      await refreshQueue(user.uid);
      if (syncedCount > 0) {
        showToast(
          `Synchronized ${syncedCount} offline SOS report${syncedCount > 1 ? 's' : ''} to command.`,
          'success'
        );
      }
    } finally {
      syncLockRef.current = false;
      setSyncingQueue(false);
    }

    return syncedCount;
  }, [
    allIncidents,
    facilities,
    myIncidents,
    refreshQueue,
    rescueTeams,
    showToast,
    systemSettings,
    userProfile?.role,
  ]);

  // Automatic synchronization whenever connection restores
  useEffect(() => {
    if (isOnline && firebaseUser && offlineQueue.length > 0 && !syncLockRef.current) {
      void syncOfflineQueueNow();
    }
  }, [isOnline, firebaseUser, offlineQueue.length, syncOfflineQueueNow]);

  const submitSosReport = useCallback(
    async (input: SosFormSubmission): Promise<SosSubmissionOutcome> => {
      const user = auth.currentUser;
      const profile = userProfile;
      if (!user || !profile) {
        throw new Error('Sign in with Google before submitting an SOS report.');
      }

      const idempotencyKey = generateIdempotencyKey();
      const shouldQueueOffline = input.forceOfflineOnly || !isOnline;

      if (shouldQueueOffline) {
        const record: OfflineSosRecord = {
          idempotencyKey,
          reporterId: user.uid,
          reporterName: profile.displayName,
          contactInfo: input.contactInfo.trim() || profile.phone || profile.email,
          title: input.title.trim(),
          category: input.category,
          description: input.description.trim(),
          severityInfo: input.severityInfo.trim() || 'Standard',
          affectedPeople: Math.max(0, input.affectedPeople),
          locality: input.locality.trim(),
          address: input.address.trim(),
          latitude: input.latitude,
          longitude: input.longitude,
          evidenceBase64: input.evidenceBase64 ?? null,
          evidenceLabel: input.evidenceLabel ?? null,
          syncStatus: 'PENDING_LOCAL',
          retryCount: 0,
          lastError: null,
          createdAtMillis: Date.now(),
        };
        await enqueueOfflineSos(record);
        await refreshQueue(user.uid);
        const msg = input.forceOfflineOnly
          ? 'Saved locally to IndexedDB offline queue. Sync anytime when ready.'
          : 'Offline detected: SOS saved in IndexedDB and will auto-sync on reconnect.';
        showToast(msg, 'warning');
        return { mode: 'OFFLINE_QUEUED', message: msg };
      }

      const candidateIncidents = allIncidents.length > 0 ? allIncidents : myIncidents;
      const analysis = await analyzeIncidentWithAi({
        title: input.title.trim(),
        selectedCategory: input.category,
        description: input.description.trim(),
        severityInfo: input.severityInfo.trim() || 'Standard',
        affectedPeople: Math.max(0, input.affectedPeople),
        locality: input.locality.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        evidenceBase64: input.evidenceBase64,
        language: input.language,
        activeIncidents: candidateIncidents,
        teams: rescueTeams,
        facilities,
        settings: systemSettings,
        isOnline,
      });

      try {
        const incidentId = await submitIncidentOnline(
          {
            reporterId: user.uid,
            reporterName: profile.displayName,
            contactInfo: input.contactInfo.trim() || profile.phone || profile.email,
            title: input.title.trim(),
            category: analysis.suggestedCategory,
            description: input.description.trim(),
            severityInfo: input.severityInfo.trim() || 'Standard',
            affectedPeople: Math.max(0, input.affectedPeople),
            locality: input.locality.trim(),
            address: input.address.trim(),
            latitude: input.latitude,
            longitude: input.longitude,
            evidenceBase64: input.evidenceBase64 ?? null,
            evidenceLabel: input.evidenceLabel ?? null,
            priorityLevel: analysis.priorityLevel,
            priorityScore: analysis.priorityScore,
            aiSummary: analysis.summary,
            aiUrgencyIndicators: analysis.urgencyIndicators,
            aiConfidence: analysis.confidence,
            aiRecommendedHospitalId: analysis.recommendedHospitalId ?? null,
            aiRecommendedShelterId: analysis.recommendedShelterId ?? null,
            aiRecommendedTeamId: analysis.recommendedTeamId ?? null,
            aiRecommendationReason: analysis.recommendationReason,
            aiSource: analysis.aiSource,
            possibleDuplicateOfId: analysis.possibleDuplicateOfId ?? null,
            duplicateSimilarityNote: analysis.duplicateNote ?? null,
            status: IncidentStatus.SUBMITTED,
            verifiedByAuthority: false,
            recommendedHospitalId: analysis.recommendedHospitalId ?? null,
            recommendedShelterId: analysis.recommendedShelterId ?? null,
            authorizedUids: [user.uid],
            idempotencyKey,
          },
          profile.role
        );

        const msg = `SOS dispatched (${analysis.priorityLevel} · ${analysis.priorityScore}/100 via ${analysis.aiSource}).`;
        showToast(msg, 'success');
        return {
          mode: 'ONLINE',
          incidentId,
          priorityLevel: analysis.priorityLevel,
          priorityScore: analysis.priorityScore,
          aiSource: analysis.aiSource,
          message: msg,
        };
      } catch (err) {
        // Resilient fallback: save to IndexedDB if network failed mid-submit
        const msg = err instanceof Error ? err.message : 'Network error';
        await enqueueOfflineSos({
          idempotencyKey,
          reporterId: user.uid,
          reporterName: profile.displayName,
          contactInfo: input.contactInfo.trim() || profile.phone || profile.email,
          title: input.title.trim(),
          category: input.category,
          description: input.description.trim(),
          severityInfo: input.severityInfo.trim() || 'Standard',
          affectedPeople: Math.max(0, input.affectedPeople),
          locality: input.locality.trim(),
          address: input.address.trim(),
          latitude: input.latitude,
          longitude: input.longitude,
          evidenceBase64: input.evidenceBase64 ?? null,
          evidenceLabel: input.evidenceLabel ?? null,
          syncStatus: 'SYNC_FAILED',
          retryCount: 1,
          lastError: msg,
          createdAtMillis: Date.now(),
        });
        await refreshQueue(user.uid);
        showToast('Upload interrupted; saved safely to IndexedDB offline queue.', 'warning');
        return {
          mode: 'OFFLINE_QUEUED',
          message: 'Upload interrupted; saved safely to IndexedDB offline queue for auto-sync.',
        };
      }
    },
    [
      allIncidents,
      facilities,
      isOnline,
      myIncidents,
      refreshQueue,
      rescueTeams,
      showToast,
      systemSettings,
      userProfile,
    ]
  );

  const removeQueuedReport = useCallback(
    async (idempotencyKey: string) => {
      await removeOfflineSosRecord(idempotencyKey);
      if (firebaseUser) await refreshQueue(firebaseUser.uid);
    },
    [firebaseUser, refreshQueue]
  );

  // Derive real-time notifications from live Firestore records
  const notifications: AppNotification[] = useMemo(() => {
    const list: AppNotification[] = [];
    const seen = new Set<string>();

    const relevantIncidents =
      effectiveRole === UserRole.AUTHORITY || effectiveRole === UserRole.ADMIN
        ? allIncidents
        : effectiveRole === UserRole.RESPONDER
          ? assignedIncidents
          : myIncidents;

    for (const inc of relevantIncidents.slice(0, 20)) {
      const notifId = `inc_${inc.id}_${inc.status}`;
      if (seen.has(notifId)) continue;
      seen.add(notifId);

      const severity: AppNotification['severity'] =
        inc.priorityLevel === PriorityLevel.CRITICAL
          ? 'CRITICAL'
          : inc.status === IncidentStatus.RESOLVED
            ? 'SUCCESS'
            : inc.status === IncidentStatus.DISPATCHED || inc.status === IncidentStatus.EN_ROUTE
              ? 'WARNING'
              : 'INFO';

      list.push({
        id: notifId,
        title: `${inc.priorityLevel}: ${inc.title}`,
        message: `${INCIDENT_STATUS_LABELS[inc.status]} · ${inc.locality}${inc.assignedTeamName ? ` · Unit: ${inc.assignedTeamName}` : ''}`,
        severity,
        timestampMillis: inc.updatedAt?.toMillis?.() ?? inc.createdAt?.toMillis?.() ?? Date.now(),
        linkTo: `/incidents/${inc.id}`,
        read: readIds.has(notifId),
      });
    }

    for (const mp of missingPersons.slice(0, 10)) {
      if (
        mp.status === MissingStatus.CANDIDATE_FOUND ||
        mp.status === MissingStatus.VERIFIED_FOUND
      ) {
        const notifId = `mp_${mp.id}_${mp.status}`;
        list.push({
          id: notifId,
          title:
            mp.status === MissingStatus.VERIFIED_FOUND
              ? `Verified Match: ${mp.fullName}`
              : `AI Candidate Match: ${mp.fullName}`,
          message:
            mp.verificationNote ||
            mp.aiCandidateSummary ||
            `Last seen: ${mp.lastKnownLocation}`,
          severity: mp.status === MissingStatus.VERIFIED_FOUND ? 'SUCCESS' : 'WARNING',
          timestampMillis: mp.updatedAt?.toMillis?.() ?? Date.now(),
          linkTo: '/missing',
          read: readIds.has(notifId),
        });
      }
    }

    for (const bc of broadcasts.slice(0, 10)) {
      if (!bc.active) continue;
      const notifId = `bc_${bc.id}`;
      list.push({
        id: notifId,
        title: `Broadcast (${bc.targetLocality}): ${bc.title}`,
        message: bc.message,
        severity:
          bc.severity === 'CRITICAL'
            ? 'CRITICAL'
            : bc.severity === 'WARNING'
              ? 'WARNING'
              : 'INFO',
        timestampMillis: bc.createdAt?.toMillis?.() ?? Date.now(),
        linkTo: '/notifications',
        read: readIds.has(notifId),
      });
    }

    return list.sort((a, b) => b.timestampMillis - a.timestampMillis);
  }, [
    allIncidents,
    assignedIncidents,
    broadcasts,
    effectiveRole,
    missingPersons,
    myIncidents,
    readIds,
  ]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Trigger optional Web Notification for newly arrived critical alerts
  useEffect(() => {
    if (!browserAlertsEnabled || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    for (const notif of notifications) {
      if (!notif.read && notif.severity === 'CRITICAL' && !lastNotifiedIdsRef.current.has(notif.id)) {
        lastNotifiedIdsRef.current.add(notif.id);
        try {
          new Notification(notif.title, {
            body: notif.message,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // Ignore browser restrictions inside iframes
        }
      }
    }
  }, [browserAlertsEnabled, notifications]);

  const requestBrowserAlerts = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser notifications are not supported on this device.', 'warning');
      return;
    }
    const permission = await Notification.requestPermission();
    const granted = permission === 'granted';
    setBrowserAlertsEnabled(granted);
    showToast(
      granted ? 'Real-time desktop alerts enabled.' : 'Notification permission declined.',
      granted ? 'success' : 'warning'
    );
  }, [showToast]);

  const markNotificationsRead = useCallback(
    async (ids?: string[]) => {
      const targetIds = ids ?? notifications.map((n) => n.id);
      if (targetIds.length === 0) return;
      await markNotificationIdsRead(targetIds);
      setReadIds((prev) => {
        const next = new Set(prev);
        for (const id of targetIds) next.add(id);
        return next;
      });
    },
    [notifications]
  );

  const updateCitizenIncident = useCallback(
    async (params: {
      incidentId: string;
      description: string;
      affectedPeople: number;
      severityInfo: string;
      cancel?: boolean;
    }) => {
      await updateOwnSubmittedIncident(params);
      showToast(
        params.cancel ? 'SOS report cancelled.' : 'SOS report details updated.',
        params.cancel ? 'warning' : 'success'
      );
    },
    [showToast]
  );

  const verifyAndDispatch = useCallback(
    async (params: {
      incident: Incident;
      newStatus: IncidentStatus;
      overridePriority?: PriorityLevel | null;
      overrideScore?: number | null;
      overrideReason?: string | null;
      team?: RescueTeam | null;
      hospitalId?: string | null;
      shelterId?: string | null;
      mergeDuplicateIntoId?: string | null;
    }) => {
      if (!userProfile) return;
      await verifyAndDispatchIncident({ ...params, actorProfile: userProfile });
      showToast(`Incident updated to ${INCIDENT_STATUS_LABELS[params.newStatus]}.`, 'success');
    },
    [showToast, userProfile]
  );

  const updateMissionStatus = useCallback(
    async (params: {
      incident: Incident;
      newStatus: IncidentStatus;
      rescueReport: string;
    }) => {
      if (!userProfile) return;
      await updateResponderMissionStatus({ ...params, actorProfile: userProfile });
      showToast(`Mission marked ${INCIDENT_STATUS_LABELS[params.newStatus]}.`, 'success');
    },
    [showToast, userProfile]
  );

  const updateTeamStatus = useCallback(
    async (teamId: string, availability: TeamAvailability, lat: number, lon: number) => {
      await updateTeamTelemetry(teamId, availability, lat, lon);
      showToast(`Unit telemetry updated (${availability}).`, 'success');
    },
    [showToast]
  );

  const upsertRescueTeam = useCallback(
    async (team: Omit<RescueTeam, 'createdAt' | 'updatedAt'>) => {
      if (!userProfile) return;
      await saveRescueTeam(team, userProfile);
      showToast(`Saved rescue team ${team.teamName}.`, 'success');
    },
    [showToast, userProfile]
  );

  const upsertFacility = useCallback(
    async (facility: Omit<Facility, 'createdAt' | 'updatedAt'>) => {
      if (!userProfile) return;
      await saveFacility(facility, userProfile);
      showToast(`Saved facility ${facility.name}.`, 'success');
    },
    [showToast, userProfile]
  );

  const reportMissingPerson = useCallback(
    async (
      person: Omit<MissingPerson, 'id' | 'reporterId' | 'status' | 'createdAt' | 'updatedAt'>
    ) => {
      const id = await createMissingPerson(person);
      showToast(`Missing person report registered for ${person.fullName}.`, 'success');
      return id;
    },
    [showToast]
  );

  const runMissingPersonMatch = useCallback(
    async (params: {
      person: MissingPerson;
      candidateBase64?: string | null;
      candidateNotes: string;
    }): Promise<AiFaceComparisonResult> => {
      const res = await compareMissingPersonWithAi({
        personName: params.person.fullName,
        physicalDescription: params.person.physicalDescription,
        referenceBase64: params.person.photoBase64,
        candidateBase64: params.candidateBase64,
        candidateNotes: params.candidateNotes,
        isOnline,
      });

      await recordMissingPersonAiCandidate(
        params.person.id,
        res.similarityScore,
        res.candidateSummary
      );
      showToast(
        `Candidate evaluated (${Math.round(res.similarityScore * 100)}% similarity).`,
        'info'
      );
      return res;
    },
    [isOnline, showToast]
  );

  const verifyMissingPerson = useCallback(
    async (personId: string, confirmFound: boolean, note: string) => {
      if (!userProfile) return;
      await verifyMissingPersonMatch(personId, confirmFound, note, userProfile);
      showToast(
        confirmFound
          ? 'Missing person match verified as found.'
          : 'Candidate dismissed; status returned to Missing.',
        'success'
      );
    },
    [showToast, userProfile]
  );

  const updateUserProfileDetails = useCallback(
    async (displayName: string, phone: string | null) => {
      await updateOwnProfile(displayName, phone);
      showToast('Profile settings saved.', 'success');
    },
    [showToast]
  );

  const updateAdminUserRbac = useCallback(
    async (targetUid: string, role: UserRole, active: boolean) => {
      if (!userProfile) return;
      if (targetUid === userProfile.userId && (role !== UserRole.ADMIN || !active)) {
        showToast('Cannot demote or suspend your own active Admin account.', 'error');
        return;
      }
      const activeAdmins = allUsers.filter((u) => u.role === UserRole.ADMIN && u.active);
      const targetIsLastActiveAdmin =
        activeAdmins.length <= 1 && activeAdmins.some((u) => u.userId === targetUid);
      if (targetIsLastActiveAdmin && (role !== UserRole.ADMIN || !active)) {
        showToast(
          'Protected: Cannot remove or suspend the last active platform Administrator.',
          'error'
        );
        return;
      }
      await updateUserRoleAndStatus(targetUid, role, active, userProfile);
      showToast(`Updated account role to ${role} (${active ? 'Active' : 'Suspended'}).`, 'success');
    },
    [allUsers, showToast, userProfile]
  );

  const saveSystemSettingsConfig = useCallback(
    async (settings: SystemSettings) => {
      if (!userProfile) return;
      await updateSystemSettings(settings, userProfile);
      showToast('System thresholds and AI controls updated.', 'success');
    },
    [showToast, userProfile]
  );

  const seedRegionalInfrastructure = useCallback(async () => {
    if (!userProfile) return;
    await initializeRegionalInfrastructure(userLat, userLon, userProfile);
    showToast('Regional hospitals, shelters, and rescue units initialized.', 'success');
  }, [showToast, userLat, userLon, userProfile]);

  const reportHazard = useCallback(
    async (params: {
      hazardType: HazardType;
      title: string;
      description: string;
      locality: string;
      latitude: number;
      longitude: number;
      severity: PriorityLevel;
    }) => {
      if (!userProfile) throw new Error('Sign in required');
      const id = await createHazardReport({ ...params, actorProfile: userProfile });
      showToast(`Hazard report logged: ${params.title}`, 'success');
      return id;
    },
    [showToast, userProfile]
  );

  const setHazardStatus = useCallback(
    async (hazardId: string, verified: boolean, active: boolean) => {
      if (!userProfile) return;
      await toggleHazardVerification(hazardId, verified, active, userProfile);
      showToast('Hazard status updated.', 'success');
    },
    [showToast, userProfile]
  );

  const sendBroadcast = useCallback(
    async (params: {
      title: string;
      message: string;
      targetLocality: string;
      severity: 'CRITICAL' | 'WARNING' | 'ADVISORY';
      language: string;
    }) => {
      if (!userProfile) throw new Error('Sign in required');
      const id = await publishEmergencyBroadcast({ ...params, actorProfile: userProfile });
      showToast(`Emergency broadcast transmitted to ${params.targetLocality}.`, 'success');
      return id;
    },
    [showToast, userProfile]
  );

  const saveVolunteer = useCallback(
    async (params: {
      displayName: string;
      contactPhone: string;
      locality: string;
      latitude: number;
      longitude: number;
      skills: string[];
      availability: VolunteerAvailability;
      lastCheckInNote?: string;
    }) => {
      await upsertOwnVolunteerProfile(params);
      showToast('Volunteer profile & availability updated.', 'success');
    },
    [showToast]
  );

  const assignVolunteerTask = useCallback(
    async (params: { volunteerId: string; verified: boolean; assignedTask: string }) => {
      if (!userProfile) return;
      await verifyAndAssignVolunteer({ ...params, actorProfile: userProfile });
      showToast('Volunteer verification and task assignment saved.', 'success');
    },
    [showToast, userProfile]
  );

  const requestSupplies = useCallback(
    async (params: {
      resourceType: SupplyResourceType;
      itemName: string;
      quantity: number;
      unit: string;
      locality: string;
      urgency: PriorityLevel;
      notes?: string;
    }) => {
      if (!userProfile) throw new Error('Sign in required');
      const id = await createSupplyRequest({ ...params, actorProfile: userProfile });
      showToast(`Supply request submitted: ${params.itemName}`, 'success');
      return id;
    },
    [showToast, userProfile]
  );

  const setSupplyStatus = useCallback(
    async (requestId: string, status: SupplyRequestStatus) => {
      if (!userProfile) return;
      await updateSupplyRequestStatus(requestId, status, userProfile);
      showToast(`Supply request marked ${status}.`, 'success');
    },
    [showToast, userProfile]
  );

  const createSafetyContact = useCallback(
    async (params: { name: string; relation: string; phone: string; email?: string }) => {
      await addSafetyContact(params);
      showToast(`Added family safety contact: ${params.name}.`, 'success');
    },
    [showToast]
  );

  const removeSafetyContact = useCallback(
    async (contactId: string) => {
      await deleteSafetyContact(contactId);
      showToast('Safety contact removed.', 'info');
    },
    [showToast]
  );

  const value: ResQContextValue = {
    authReady,
    firebaseUser,
    userProfile,
    effectiveRole,
    adminPreviewRole,
    setAdminPreviewRole,
    isOnline,
    syncingQueue,
    userLat,
    userLon,
    gpsDetected,
    gpsBusy,
    gpsStatusNote,
    detectCurrentLocation,
    setManualCoordinates,
    myIncidents,
    assignedIncidents,
    allIncidents,
    rescueTeams,
    facilities,
    missingPersons,
    allUsers,
    auditLogs,
    hazardReports,
    broadcasts,
    volunteers,
    supplyRequests,
    safetyContacts,
    systemSettings,
    offlineQueue,
    notifications,
    unreadNotificationCount,
    browserAlertsEnabled,
    requestBrowserAlerts,
    markNotificationsRead,
    toast,
    showToast,
    clearToast,
    authBusy,
    authError,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    sendPasswordReset,
    adminCreateUser,
    signOutUser,
    submitSosReport,
    syncOfflineQueueNow,
    removeQueuedReport,
    updateCitizenIncident,
    verifyAndDispatch,
    updateMissionStatus,
    updateTeamStatus,
    upsertRescueTeam,
    upsertFacility,
    reportMissingPerson,
    runMissingPersonMatch,
    verifyMissingPerson,
    updateUserProfileDetails,
    updateAdminUserRbac,
    saveSystemSettingsConfig,
    seedRegionalInfrastructure,
    reportHazard,
    setHazardStatus,
    sendBroadcast,
    saveVolunteer,
    assignVolunteerTask,
    requestSupplies,
    setSupplyStatus,
    createSafetyContact,
    removeSafetyContact,
  };

  return <ResQContext.Provider value={value}>{children}</ResQContext.Provider>;
};

export function useResQ(): ResQContextValue {
  const ctx = useContext(ResQContext);
  if (!ctx) {
    throw new Error('useResQ must be used within a ResQProvider');
  }
  return ctx;
}
