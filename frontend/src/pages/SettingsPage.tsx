import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

const INPUT_CLASS =
  'w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]';

function formatSessionDevice(userAgent: string | null | undefined, fallback: string): string {
  if (!userAgent) return fallback;

  let browser = '';
  if (/Edg\//i.test(userAgent)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(userAgent)) browser = 'Opera';
  else if (/Chrome\//i.test(userAgent)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(userAgent)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(userAgent)) browser = 'Safari';

  let os = '';
  if (/Windows/i.test(userAgent)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(userAgent)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(userAgent)) os = 'macOS';
  else if (/Android/i.test(userAgent)) os = 'Android';
  else if (/Linux/i.test(userAgent)) os = 'Linux';

  if (browser && os) return `${browser} on ${os}`;
  if (browser) return browser;
  if (os) return `${fallback} (${os})`;
  return fallback;
}

export function SettingsPage() {
  const navigate = useNavigate();
  const { freelancer, profile } = useAuth();
  const { settings, updateSettings, showToast } = useBriefStore();
  const { t, formatDate } = useI18n();
  const formatShortDate = (iso: string) =>
    formatDate(iso, { month: 'short', day: 'numeric', year: 'numeric' });

  const [userName, setUserName] = useState(settings.userName);
  const [userRole, setUserRole] = useState(settings.userRole);
  const [studioName, setStudioName] = useState(settings.studioName);
  const [preferredMode, setPreferredMode] = useState(settings.preferredAnalysisMode);
  const [strictEvidence, setStrictEvidence] = useState(settings.strictEvidenceCheck);

  // Security states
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
    void loadSessions();
  }, []);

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
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-[26px] font-semibold text-[#171b3c]">{t('settings.title')}</h1>
        <p className="text-[14px] text-[#66708f] mt-1">{t('settings.subtitle')}</p>
      </div>

      <Card padding="lg" className="space-y-8">
        {/* 01. Workspace Settings */}
        <section className="space-y-6">
          <div>
            <h2 className="text-[17px] font-semibold text-[#171b3c]">
              {t('settings.tabWorkspace')}
            </h2>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              {t('settings.workspaceSectionSubtitle')}
            </p>
          </div>

          <form onSubmit={handleSaveWorkspace} className="space-y-6">
            {/* Workspace Identity */}
            <div className="space-y-3">
              <h3 className="text-[13px] font-semibold text-[#303653]">
                {t('settings.workspaceIdentity')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="settings-display-name" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    {t('settings.displayName')}
                  </label>
                  <input
                    id="settings-display-name"
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="settings-professional-title" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    {t('settings.professionalTitle')}
                  </label>
                  <input
                    id="settings-professional-title"
                    type="text"
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="settings-studio-name" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    {t('settings.studioName')}
                  </label>
                  <input
                    id="settings-studio-name"
                    type="text"
                    value={studioName}
                    onChange={(e) => setStudioName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {/* Interface Language */}
            <div className="space-y-2 pt-2 border-t border-[#eef0fa]">
              <h3 className="text-[13px] font-semibold text-[#303653]">
                {t('settings.languageTitle')}
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[12.5px] text-[#66708f]">
                  {t('settings.languageText')}
                </p>
                <LanguageSwitcher showLabel className="shrink-0" />
              </div>
            </div>

            {/* Analysis Preferences */}
            <div className="space-y-3 pt-2 border-t border-[#eef0fa]">
              <h3 className="text-[13px] font-semibold text-[#303653]">
                {t('settings.analysisPreferences')}
              </h3>
              <div className="space-y-3">
                <div className="sm:max-w-sm">
                  <label htmlFor="settings-default-mode" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                    {t('settings.defaultMode')}
                  </label>
                  <select
                    id="settings-default-mode"
                    value={preferredMode}
                    onChange={(e) =>
                      setPreferredMode(e.target.value as 'auto' | 'demo' | 'gemini')
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="auto">{t('settings.modeAuto')}</option>
                    <option value="gemini">{t('settings.modeGemini')}</option>
                    <option value="demo">{t('settings.modeDemo')}</option>
                  </select>
                </div>

                <label
                  htmlFor="strict-evidence"
                  className="flex items-start gap-2.5 text-[13px] text-[#171b3c] cursor-pointer"
                >
                  <input
                    id="strict-evidence"
                    type="checkbox"
                    checked={strictEvidence}
                    onChange={(e) => setStrictEvidence(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#7769d8] cursor-pointer shrink-0"
                  />
                  <span>{t('settings.strictEvidence')}</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" size="sm">
                {t('settings.saveWorkspace')}
              </Button>
            </div>
          </form>
        </section>

        {/* 02. Account Information */}
        <section className="pt-7 border-t border-[#e6e9f7] space-y-5">
          <div>
            <h2 className="text-[17px] font-semibold text-[#171b3c]">
              {t('settings.accountOverview')}
            </h2>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              {t('settings.accountSectionSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div>
              <div className="text-[12px] text-[#66708f]">{t('settings.accountHolder')}</div>
              <div className="font-semibold text-[#171b3c] mt-0.5">
                {profile?.fullName || freelancer?.fullName}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[#66708f]">{t('settings.signInEmail')}</div>
              <div className="font-semibold text-[#171b3c] mt-0.5 break-all">
                {freelancer?.email}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[#66708f]">{t('settings.accountCreated')}</div>
              <div className="font-medium text-[#171b3c] mt-0.5">
                {freelancer?.createdAt ? formatShortDate(freelancer.createdAt) : '—'}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/app/profile')}
            >
              {t('settings.editProfile')}
            </Button>
          </div>
        </section>

        {/* 03. Security */}
        <section className="pt-7 border-t border-[#e6e9f7] space-y-6">
          <div>
            <h2 className="text-[17px] font-semibold text-[#171b3c]">
              {t('settings.tabSecurity')}
            </h2>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              {t('settings.securitySectionSubtitle')}
            </p>
          </div>

          {/* Change Password */}
          <form onSubmit={handleChangePassword} className="space-y-4">
            <h3 className="text-[13px] font-semibold text-[#303653]">
              {t('settings.changePassword')}
            </h3>

            {pwError && (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 text-[13px] text-[#A83834]">
                {pwError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="settings-current-password" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('settings.currentPassword')}
                </label>
                <input
                    id="settings-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={INPUT_CLASS}
                  required
                />
              </div>
              <div>
                <label htmlFor="settings-new-password" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('settings.newPassword')}
                </label>
                <input
                    id="settings-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t('settings.newPasswordPlaceholder')}
                  className={INPUT_CLASS}
                  required
                />
              </div>
              <div>
                <label htmlFor="settings-confirm-password" className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('settings.confirmNewPassword')}
                </label>
                <input
                    id="settings-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={INPUT_CLASS}
                  required
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" disabled={isChangingPw}>
                {isChangingPw ? t('settings.updating') : t('settings.updatePassword')}
              </Button>
            </div>
          </form>

          {/* Active Sessions */}
          <div className="pt-4 border-t border-[#eef0fa] space-y-3">
            <div>
              <h3 className="text-[13px] font-semibold text-[#303653]">
                {t('settings.activeSessions')}
              </h3>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                {t('settings.activeSessionsText')}
              </p>
            </div>

            {loadingSessions ? (
              <div className="text-[13px] text-[#66708f]">{t('settings.loadingSessions')}</div>
            ) : sessions.length === 0 ? (
              <div className="text-[13px] text-[#66708f]">{t('settings.noSessions')}</div>
            ) : (
              <div className="divide-y divide-[#e6e9f7] border-t border-b border-[#e6e9f7]">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="py-3 flex items-center justify-between gap-3 text-[12.5px]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#171b3c] truncate">
                        {formatSessionDevice(s.userAgent, t('settings.browserSession'))}
                      </div>
                      <div className="text-[#66708f] text-[11.5px] mt-0.5">
                        {t('settings.sessionDetails', {
                          ip: s.ipAddress || t('settings.localAddress'),
                          date: formatShortDate(s.expiresAt),
                        })}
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

            <div className="flex justify-end pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleRevokeOthers()}
              >
                {t('settings.signOutOthers')}
              </Button>
            </div>
          </div>
        </section>
      </Card>
    </div>
  );
}
