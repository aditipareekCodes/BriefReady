import { useCallback, useState } from 'react';
import { AlertTriangle, FolderKanban, Loader2, Plus, X } from 'lucide-react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/authContext';
import { useBriefStore } from '../../hooks/briefContext';
import { ProductTour } from '../onboarding/ProductTour';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ToastContainer } from '../ui/Toast';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useI18n, type TranslationKey } from '../../i18n';

const ROUTE_TITLES: Record<string, TranslationKey> = {
  '/app': 'nav.dashboard',
  '/app/briefs': 'nav.myProjects',
  '/app/new': 'nav.newProject',
  '/app/analysis': 'nav.projectInsights',
  '/app/evidence': 'nav.requirementSources',
  '/app/feasibility': 'nav.feasibilityChecker',
  '/app/ambiguity-cost': 'nav.ambiguityCostMeter',
  '/app/vague-decoder': 'nav.vagueWordDecoder',
  '/app/time-machine': 'nav.changeTracker',
  '/app/assumption-debt': 'nav.openDecisions',
  '/app/questions': 'nav.questionsForClient',
  '/app/clarity-loop': 'nav.clarificationTracker',
  '/app/expectation-match': 'nav.designAlignment',
  '/app/client-portal': 'nav.clientInvitations',
  '/app/client-responses': 'nav.clientResponses',
  '/app/client-memory': 'nav.clientMemory',
  '/app/meetings': 'nav.meetings',
  '/app/scope-negotiator': 'nav.scopePriorities',
  '/app/health-check': 'nav.projectReadiness',
  '/app/agreements': 'nav.agreementTests',
  '/app/scope-creep': 'nav.scopeCreepRadar',
  '/app/github': 'nav.githubCoverage',
  '/app/jira': 'nav.jiraBacklog',
  '/app/final-brief': 'nav.finalProjectBrief',
  '/app/settings': 'nav.settings',
  '/app/profile': 'nav.myProfile',
};

const BRIEF_DEPENDENT_ROUTES = new Set([
  '/app/analysis',
  '/app/evidence',
  '/app/time-machine',
  '/app/assumption-debt',
  '/app/questions',
  '/app/clarity-loop',
  '/app/expectation-match',
  '/app/scope-negotiator',
  '/app/health-check',
  '/app/final-brief',
  '/app/meetings',
]);

export interface AppShellOutletContext {
  searchQuery: string;
  startProductTour: () => void;
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [manualTourOpen, setManualTourOpen] = useState(false);
  const [tourSaveError, setTourSaveError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { isAuthenticated, isAuthLoading, profile, updateOnboardingStatus } = useAuth();
  const { toasts, dismissToast, isLoading, apiError, clearApiError, activeBrief, resetDemoData } =
    useBriefStore();

  const shouldAutoStartTour = Boolean(
    isAuthenticated && !isAuthLoading && profile && !profile.onboardingCompleted
  );
  const isTourOpen = manualTourOpen || shouldAutoStartTour;

  const startProductTour = useCallback(() => {
    setTourSaveError(null);
    setManualTourOpen(true);
  }, []);

  const persistOnboardingComplete = useCallback(async () => {
    setTourSaveError(null);
    try {
      if (profile && !profile.onboardingCompleted) {
        await updateOnboardingStatus(true);
      }
    } catch {
      setTourSaveError(t('nav.tourSaveError'));
    } finally {
      setManualTourOpen(false);
    }
  }, [profile, updateOnboardingStatus, t]);

  const handleTourComplete = useCallback(
    async (action: 'create_project' | 'explore') => {
      await persistOnboardingComplete();
      if (action === 'create_project') {
        navigate('/app/new');
      } else if (location.pathname !== '/app') {
        navigate('/app');
      }
    },
    [persistOnboardingComplete, navigate, location.pathname]
  );

  const pageTitle = t(ROUTE_TITLES[location.pathname] ?? 'nav.dashboard');
  const needsActiveBrief = BRIEF_DEPENDENT_ROUTES.has(location.pathname) && !activeBrief;

  return (
    <div className="min-h-screen flex br-app-bg text-[#0C0A08] relative">
      <Sidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onReplayTour={startProductTour}
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <Topbar
          pageTitle={pageTitle}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onReplayTour={startProductTour}
        />
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {(apiError || tourSaveError) && (
            <div className="mb-4 rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 flex items-center justify-between gap-3 text-[13px] text-[#A83834] no-print">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{apiError || tourSaveError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearApiError();
                  setTourSaveError(null);
                }}
                className="p-1 rounded hover:bg-[#F2C6C4]/40 cursor-pointer"
                aria-label={t('ui.dismissNotification')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {isLoading ? (
            <div className="mb-4 rounded-xl br-glass-card px-4 py-3 flex items-center gap-2.5 text-[13px] text-[#6D6C6B] no-print">
              <Loader2 className="h-4 w-4 animate-spin text-[#0C0A08]" />
              <span>{t('nav.loadingWorkspace')}</span>
            </div>
          ) : null}
          {!isLoading && needsActiveBrief ? (
            <Card padding="lg" className="max-w-xl mx-auto mt-8 text-center space-y-4">
              <div className="h-11 w-11 rounded-xl bg-[#F4F2F0] border border-[#D2CECB] flex items-center justify-center mx-auto">
                <FolderKanban className="h-5 w-5 text-[#0C0A08]" />
              </div>
              <div>
                <h2 className="text-[18px] font-semibold text-[#0C0A08]">
                  {t('nav.noProjectsTitle')}
                </h2>
                <p className="text-[13.5px] text-[#6D6C6B] mt-1">
                  {t('nav.noProjectsDescription')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <Button
                  variant="lime"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={() => navigate('/app/new')}
                >
                  {t('nav.newProject')}
                </Button>
                <Button variant="secondary" onClick={() => void resetDemoData()}>
                  {t('nav.loadSampleProjects')}
                </Button>
              </div>
            </Card>
          ) : (
            <Outlet context={{ searchQuery, startProductTour } satisfies AppShellOutletContext} />
          )}
        </main>
      </div>
      <ProductTour
        open={isTourOpen}
        onComplete={handleTourComplete}
        onDismiss={persistOnboardingComplete}
        onRequireMobileSidebar={setMobileOpen}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
