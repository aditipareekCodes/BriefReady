import React, { useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Compass,
  FolderKanban,
  KeyRound,
  Languages,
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
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { useAuth } from '../hooks/authContext';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';
import {
  changePasswordApi,
  listSessionsApi,
  revokeOtherSessionsApi,
} from '../services/api';
import type { SessionSummary } from '../types/brief';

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
  const { t, formatDate } = useI18n();
  const formatShortDate = (iso: string) =>
    formatDate(iso, { month: 'short', day: 'numeric', year: 'numeric' });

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
      setPwError(t('settings.passwordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t('settings.passwordMismatch'));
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
      setPwError(err instanceof Error ? err.message : t('settings.changePasswordFailed'));
    } finally {
      setIsChangingPw(false);
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const res = await revokeOtherSessionsApi();
      showToast(
        res.revokedCount > 0
          ? t('settings.sessionsRevoked', { count: res.revokedCount })
          : t('settings.noOtherSessions'),
        'info'
      );
      void loadSessions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('settings.revokeFailed'), 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-[26px] font-semibold text-[#0C0A08]">{t('settings.title')}</h1>
        <p className="text-[14px] text-[#6D6C6B] mt-1">
          {t('settings.subtitle')}
        </p>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E2DF] pb-3">
        {(
          [
            { id: 'workspace', label: t('settings.tabWorkspace') },
            { id: 'account', label: t('settings.tabAccount') },
            { id: 'security', label: t('settings.tabSecurity') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTab(tab.id)}
            className={`br-glass-btn px-3.5 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#1A1919] text-white'
                : 'bg-white border border-[#E5E2DF] text-[#4B4947] hover:bg-white hover:text-[#0C0A08]'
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
              <div className="h-9 w-9 rounded-lg bg-[#1A1919] text-[#EEECE8] flex items-center justify-center shrink-0">
                <Compass className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-[#0C0A08]">
                  {t('settings.guidanceTitle')}
                </h2>
                <p className="text-[13px] text-[#6D6C6B] mt-0.5">
                  {t('settings.guidanceText')}
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Compass className="h-3.5 w-3.5 text-[#0C0A08]" />}
              onClick={startProductTour}
            >
              {t('settings.replayTour')}
            </Button>
          </Card>

          {/* Interface Language */}
          <Card padding="lg" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-[#EEECE8] border border-[#D2CECB] text-[#0C0A08] flex items-center justify-center shrink-0">
                <Languages className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-[16px] font-semibold text-[#0C0A08]">
                  {t('settings.languageTitle')}
                </h2>
                <p className="text-[13px] text-[#6D6C6B] mt-0.5">{t('settings.languageText')}</p>
                <p className="text-[12px] text-[#8E8C8A] mt-1">{t('settings.languageContentNote')}</p>
              </div>
            </div>

            <LanguageSwitcher showLabel className="shrink-0" />
          </Card>

          {/* Workspace Defaults */}
          <Card padding="lg">
            <form onSubmit={handleSaveWorkspace} className="space-y-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#0C0A08]" />
                <h2 className="text-[16px] font-semibold text-[#0C0A08]">
                  {t('settings.workspaceDefaults')}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.displayName')}
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.professionalTitle')}
                  </label>
                  <input
                    type="text"
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.studioName')}
                  </label>
                  <input
                    type="text"
                    value={studioName}
                    onChange={(e) => setStudioName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5E2DF]">
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.defaultMode')}
                  </label>
                  <select
                    value={preferredMode}
                    onChange={(e) =>
                      setPreferredMode(e.target.value as 'auto' | 'demo' | 'gemini')
                    }
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  >
                    <option value="auto">{t('settings.modeAuto')}</option>
                    <option value="gemini">{t('settings.modeGemini')}</option>
                    <option value="demo">{t('settings.modeDemo')}</option>
                  </select>
                </div>

                <div className="flex items-center gap-3 pt-4 sm:pt-5">
                  <input
                    id="strict-evidence"
                    type="checkbox"
                    checked={strictEvidence}
                    onChange={(e) => setStrictEvidence(e.target.checked)}
                    className="h-4 w-4 accent-[#1A1919] cursor-pointer"
                  />
                  <label htmlFor="strict-evidence" className="text-[13px] text-[#0C0A08] cursor-pointer">
                    {t('settings.strictEvidence')}
                  </label>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  leftIcon={<CheckCircle2 className="h-4 w-4 text-[#E4F222]" />}
                >
                  {t('settings.saveWorkspace')}
                </Button>
              </div>
            </form>
          </Card>

          {/* Workspace Sample Projects */}
          <Card padding="lg" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#0C0A08]">
                <FolderKanban className="h-4 w-4 text-[#0C0A08]" />
                <span>{t('settings.sampleProjects', { count: briefs.length })}</span>
              </div>
              <p className="text-[13px] text-[#6D6C6B]">
                {t('settings.sampleProjectsText')}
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
                  {t('settings.confirmLoadSamples')}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                  {t('common.cancel')}
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RotateCcw className="h-4 w-4" />}
                onClick={() => setConfirmReset(true)}
              >
                {briefs.length === 0 ? t('settings.loadSamples') : t('settings.resetSamples')}
              </Button>
            )}
          </Card>

          {/* Optional Collapsed Developer Diagnostics */}
          <details className="rounded-xl border border-[#E5E2DF] bg-white px-4 py-3 text-[12.5px] text-[#6D6C6B]">
            <summary className="cursor-pointer font-medium text-[#4B4947] select-none">
              {t('settings.devDiagnostics')}
            </summary>
            <div className="mt-3 pt-3 border-t border-[#E5E2DF] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <span>{t('settings.connectionStatus', { status: backendHealth.connected ? t('settings.online') : t('settings.offline') })}</span>
                <span>{t('settings.smartEngineStatus', { status: backendHealth.geminiConfigured ? t('settings.configured') : t('settings.standard') })}</span>
                <span>{t('settings.modelName', { model: backendHealth.modelName })}</span>
                <span>{t('settings.lastChecked', { date: formatShortDate(backendHealth.lastCheckedAt) })}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => {
                  void refreshBackendHealth().then(() => refreshBriefs());
                }}
              >
                {t('settings.refreshStatus')}
              </Button>
            </div>
          </details>
        </>
      )}

      {activeTab === 'account' && (
        <Card padding="lg" className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-[#0C0A08]" />
              <h2 className="text-[16px] font-semibold text-[#0C0A08]">{t('settings.accountOverview')}</h2>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/app/profile')}>
              {t('settings.editProfile')}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5">
              <div className="text-[11.5px] text-[#6D6C6B]">{t('settings.accountHolder')}</div>
              <div className="font-semibold text-[#0C0A08] mt-0.5">
                {profile?.fullName || freelancer?.fullName}
              </div>
            </div>
            <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5">
              <div className="text-[11.5px] text-[#6D6C6B]">{t('settings.signInEmail')}</div>
              <div className="font-semibold text-[#0C0A08] mt-0.5">{freelancer?.email}</div>
            </div>
            <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5">
              <div className="text-[11.5px] text-[#6D6C6B]">{t('settings.accountCreated')}</div>
              <div className="font-medium text-[#0C0A08] mt-0.5">
                {freelancer?.createdAt ? formatShortDate(freelancer.createdAt) : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5">
              <div className="text-[11.5px] text-[#6D6C6B]">{t('settings.sessionExpires')}</div>
              <div className="font-medium text-[#0C0A08] mt-0.5">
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
                <KeyRound className="h-4 w-4 text-[#0C0A08]" />
                <h2 className="text-[16px] font-semibold text-[#0C0A08]">{t('settings.changePassword')}</h2>
              </div>

              {pwError && (
                <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 text-[13px] text-[#A83834]">
                  {pwError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.currentPassword')}
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.newPassword')}
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('settings.newPasswordPlaceholder')}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#0C0A08] mb-1">
                    {t('settings.confirmNewPassword')}
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={isChangingPw}>
                  {isChangingPw ? t('settings.updating') : t('settings.updatePassword')}
                </Button>
              </div>
            </form>
          </Card>

          <Card padding="lg" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#0C0A08]" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[#0C0A08]">{t('settings.activeSessions')}</h2>
                  <p className="text-[12.5px] text-[#6D6C6B]">
                    {t('settings.activeSessionsText')}
                  </p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void handleRevokeOthers()}>
                {t('settings.signOutOthers')}
              </Button>
            </div>

            {loadingSessions ? (
              <div className="text-[13px] text-[#6D6C6B]">{t('settings.loadingSessions')}</div>
            ) : sessions.length === 0 ? (
              <div className="text-[13px] text-[#6D6C6B]">{t('settings.noSessions')}</div>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Monitor className="h-4 w-4 text-[#0C0A08] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-[#0C0A08] truncate">
                          {s.userAgent || t('settings.browserSession')}
                        </div>
                        <div className="text-[#6D6C6B] text-[11.5px]">
                          {t('settings.sessionDetails', { ip: s.ipAddress || t('settings.localAddress'), date: formatShortDate(s.expiresAt) })}
                        </div>
                      </div>
                    </div>
                    {s.isCurrent && (
                      <Badge tone="success" dot>
                        {t('settings.currentSession')}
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
