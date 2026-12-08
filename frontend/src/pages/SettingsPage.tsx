import React, { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Compass,
  FolderKanban,
  KeyRound,
  Monitor,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AppShellOutletContext } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../hooks/authContext';
import { useBriefStore } from '../hooks/briefContext';
import {
  changePasswordApi,
  listSessionsApi,
  revokeOtherSessionsApi,
} from '../services/api';
import type { SessionSummary } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

type SettingsTab = 'workspace' | 'account' | 'security';

export function SettingsPage() {
  const navigate = useNavigate();
  const { startProductTour } = useOutletContext<AppShellOutletContext>();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as SettingsTab | null) ?? 'workspace';
  const activeTab: SettingsTab = ['workspace', 'account', 'security'].includes(initialTab)
    ? initialTab
    : 'workspace';

  const { freelancer, profile, sessionExpiresAt } = useAuth();
  const {
    settings,
    updateSettings,
    backendHealth,
    refreshBackendHealth,
    refreshBriefs,
    resetDemoData,
    briefs,
    showToast,
  } = useBriefStore();

  const [userName, setUserName] = useState(settings.userName);
  const [userRole, setUserRole] = useState(settings.userRole);
  const [studioName, setStudioName] = useState(settings.studioName);
  const [preferredMode, setPreferredMode] = useState(settings.preferredAnalysisMode);
  const [strictEvidence, setStrictEvidence] = useState(settings.strictEvidenceCheck);
  const [confirmReset, setConfirmReset] = useState(false);

  // Security tab states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [isChangingPw, setIsChangingPw] = useState(false);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  useEffect(() => {
    setUserName(settings.userName);
    setUserRole(settings.userRole);
    setStudioName(settings.studioName);
    setPreferredMode(settings.preferredAnalysisMode);
    setStrictEvidence(settings.strictEvidenceCheck);
  }, [settings]);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const list = await listSessionsApi();
      setSessions(list);
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'security') {
      void loadSessions();
    }
  }, [activeTab]);

  const setTab = (tab: SettingsTab) => {
    setSearchParams({ tab }, { replace: true });
  };

  const handleSaveWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    void updateSettings({
      userName: userName.trim() || freelancer?.fullName || 'Freelancer',
      userRole: userRole.trim(),
      studioName: studioName.trim(),
      preferredAnalysisMode: preferredMode,
      strictEvidenceCheck: strictEvidence,
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setIsChangingPw(true);
    try {
      const res = await changePasswordApi({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast(res.message, 'success');
      void loadSessions();
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setIsChangingPw(false);
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const res = await revokeOtherSessionsApi();
      showToast(
        res.revokedCount > 0
          ? `Signed out ${res.revokedCount} other active session(s).`
          : 'No other active sessions to sign out.',
        'info'
      );
      void loadSessions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to revoke sessions.', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-[26px] font-semibold text-[#171b3c]">Settings</h1>
        <p className="text-[14px] text-[#66708f] mt-1">
          Configure workspace analysis defaults, account details, and security sessions.
        </p>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#e6e9f7] pb-3">
        {(
          [
            { id: 'workspace', label: 'Workspace Settings' },
            { id: 'account', label: 'Account Settings' },
            { id: 'security', label: 'Security' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTab(tab.id)}
            className={`br-glass-btn px-3.5 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer ${
              activeTab === tab.id
                ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.05)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'workspace' && (
        <>
          {/* Onboarding & Product Help */}
          <Card padding="lg" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#dcd7ff] flex items-center justify-center shadow-[0_6px_14px_rgba(81,72,169,0.22)] shrink-0">
                <Compass className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  Guidance &amp; Onboarding Tour
                </h2>
                <p className="text-[13px] text-[#66708f] mt-0.5">
                  Revisit the interactive walkthrough of your projects, open decisions, and final project brief anytime.
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Compass className="h-3.5 w-3.5 text-[#7769d8]" />}
              onClick={startProductTour}
            >
              Replay Product Tour
            </Button>
          </Card>

          {/* Workspace Defaults */}
          <Card padding="lg">
            <form onSubmit={handleSaveWorkspace} className="space-y-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#7769d8]" />
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  Workspace Defaults
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    Professional Title
                  </label>
                  <input
                    type="text"
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    Studio / Agency Name
                  </label>
                  <input
                    type="text"
                    value={studioName}
                    onChange={(e) => setStudioName(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#e6e9f7]">
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    Default Organization Mode
                  </label>
                  <select
                    value={preferredMode}
                    onChange={(e) =>
                      setPreferredMode(e.target.value as 'auto' | 'demo' | 'gemini')
                    }
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  >
                    <option value="auto">Automatic (Recommended)</option>
                    <option value="gemini">Enhanced Smart Analysis</option>
                    <option value="demo">Standard Offline Analysis</option>
                  </select>
                </div>

                <div className="flex items-center gap-3 pt-4 sm:pt-5">
                  <input
                    id="strict-evidence"
                    type="checkbox"
                    checked={strictEvidence}
                    onChange={(e) => setStrictEvidence(e.target.checked)}
                    className="h-4 w-4 accent-[#7769d8] cursor-pointer"
                  />
                  <label htmlFor="strict-evidence" className="text-[13px] text-[#171b3c] cursor-pointer">
                    Require exact client message quotes before marking requirements Confirmed
                  </label>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  leftIcon={<CheckCircle2 className="h-4 w-4 text-[#b5aeff]" />}
                >
                  Save Workspace Settings
                </Button>
              </div>
            </form>
          </Card>

          {/* Workspace Sample Projects */}
          <Card padding="lg" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#171b3c]">
                <FolderKanban className="h-4 w-4 text-[#7769d8]" />
                <span>Sample Projects ({briefs.length} in workspace)</span>
              </div>
              <p className="text-[13px] text-[#66708f]">
                Load or reset sample client projects in your workspace to explore how BriefReady works.
              </p>
            </div>

            {confirmReset ? (
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void resetDemoData();
                    setConfirmReset(false);
                  }}
                >
                  Confirm Load Samples
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RotateCcw className="h-4 w-4" />}
                onClick={() => setConfirmReset(true)}
              >
                {briefs.length === 0 ? 'Load Sample Projects' : 'Reset Sample Projects'}
              </Button>
            )}
          </Card>

          {/* Optional Collapsed Developer Diagnostics */}
          <details className="rounded-2xl border border-[#e6e9f7] bg-white/50 px-4 py-3 text-[12.5px] text-[#66708f]">
            <summary className="cursor-pointer font-medium text-[#414b70] select-none">
              Developer Diagnostics
            </summary>
            <div className="mt-3 pt-3 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <span>Connection: {backendHealth.connected ? 'Online' : 'Offline'}</span>
                <span>Smart Engine: {backendHealth.geminiConfigured ? 'Configured' : 'Standard'}</span>
                <span>Model: {backendHealth.modelName}</span>
                <span>Checked: {formatShortDate(backendHealth.lastCheckedAt)}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => {
                  void refreshBackendHealth().then(() => refreshBriefs());
                }}
              >
                Refresh Status
              </Button>
            </div>
          </details>
        </>
      )}

      {activeTab === 'account' && (
        <Card padding="lg" className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-[#7769d8]" />
              <h2 className="text-[16px] font-semibold text-[#171b3c]">Account Overview</h2>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/app/profile')}>
              Edit My Profile
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
              <div className="text-[11.5px] text-[#66708f]">Account Holder</div>
              <div className="font-semibold text-[#171b3c] mt-0.5">
                {profile?.fullName || freelancer?.fullName}
              </div>
            </div>
            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
              <div className="text-[11.5px] text-[#66708f]">Sign-in Email</div>
              <div className="font-semibold text-[#171b3c] mt-0.5">{freelancer?.email}</div>
            </div>
            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
              <div className="text-[11.5px] text-[#66708f]">Account Created</div>
              <div className="font-medium text-[#171b3c] mt-0.5">
                {freelancer?.createdAt ? formatShortDate(freelancer.createdAt) : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
              <div className="text-[11.5px] text-[#66708f]">Session Expires</div>
              <div className="font-medium text-[#171b3c] mt-0.5">
                {sessionExpiresAt ? formatShortDate(sessionExpiresAt) : '—'}
              </div>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'security' && (
        <div className="space-y-6">
          <Card padding="lg">
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#7769d8]" />
                <h2 className="text-[16px] font-semibold text-[#171b3c]">Change Password</h2>
              </div>

              {pwError && (
                <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 text-[13px] text-[#A83834]">
                  {pwError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 chars"
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={isChangingPw}>
                  {isChangingPw ? 'Updating...' : 'Update Password'}
                </Button>
              </div>
            </form>
          </Card>

          <Card padding="lg" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#7769d8]" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[#171b3c]">Active Sessions</h2>
                  <p className="text-[12.5px] text-[#66708f]">
                    Signed-in devices and active sessions for your account.
                  </p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void handleRevokeOthers()}>
                Sign Out Other Sessions
              </Button>
            </div>

            {loadingSessions ? (
              <div className="text-[13px] text-[#66708f]">Loading sessions...</div>
            ) : sessions.length === 0 ? (
              <div className="text-[13px] text-[#66708f]">No active sessions reported.</div>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Monitor className="h-4 w-4 text-[#7769d8] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-[#171b3c] truncate">
                          {s.userAgent || 'Browser session'}
                        </div>
                        <div className="text-[#66708f] text-[11.5px]">
                          IP: {s.ipAddress || 'local'} · Expires {formatShortDate(s.expiresAt)}
                        </div>
                      </div>
                    </div>
                    {s.isCurrent && (
                      <Badge tone="success" dot>
                        Current
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
