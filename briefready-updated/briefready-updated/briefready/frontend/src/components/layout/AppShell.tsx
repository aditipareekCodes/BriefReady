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

const ROUTE_TITLES: Record<string, string> = {
  '/app': 'Dashboard',
  '/app/briefs': 'My Projects',
  '/app/new': 'New Project',
  '/app/analysis': 'Project Insights',
  '/app/evidence': 'Requirement Sources',
  '/app/time-machine': 'Change Tracker',
  '/app/assumption-debt': 'Open Decisions',
  '/app/questions': 'Questions for Client',
  '/app/clarity-loop': 'Clarification Tracker',
  '/app/expectation-match': 'Design Alignment',
  '/app/client-portal': 'Client Invitations',
  '/app/client-responses': 'Client Responses',
  '/app/client-memory': 'Client Memory',
  '/app/meetings': 'Meetings',
  '/app/scope-negotiator': 'Scope Priorities',
  '/app/health-check': 'Project Readiness',
  '/app/final-brief': 'Final Project Brief',
  '/app/settings': 'Settings',
  '/app/profile': 'My Profile',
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
      setTourSaveError('Could not save your tour status right now, but you can continue.');
    } finally {
      setManualTourOpen(false);
    }
  }, [profile, updateOnboardingStatus]);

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

  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'Dashboard';
  const needsActiveBrief = BRIEF_DEPENDENT_ROUTES.has(location.pathname) && !activeBrief;

  return (
    <div className="min-h-screen flex br-app-bg text-[#171b3c] relative">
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
            <div className="mb-4 rounded-2xl bg-[#FBEEED]/90 backdrop-blur-md border border-[#F2C6C4] px-4 py-3 flex items-center justify-between gap-3 text-[13px] text-[#A83834] no-print">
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
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {isLoading ? (
            <div className="mb-4 rounded-2xl br-glass-card px-4 py-3 flex items-center gap-2.5 text-[13px] text-[#66708f] no-print">
              <Loader2 className="h-4 w-4 animate-spin text-[#7769d8]" />
              <span>Loading your projects and workspace...</span>
            </div>
          ) : null}
          {!isLoading && needsActiveBrief ? (
            <Card padding="lg" className="max-w-xl mx-auto mt-8 text-center space-y-4">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-white to-[#e6e9ff] border border-[#d6dbf5] flex items-center justify-center mx-auto shadow-[0_6px_16px_rgba(91,103,161,0.1)]">
                <FolderKanban className="h-5 w-5 text-[#6d65c2]" />
              </div>
              <div>
                <h2 className="text-[18px] font-semibold text-[#171b3c]">
                  Your workspace has no projects yet
                </h2>
                <p className="text-[13.5px] text-[#66708f] mt-1">
                  Start your first project by pasting client notes, emails, or chat messages, or load sample projects to explore.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <Button
                  variant="lime"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={() => navigate('/app/new')}
                >
                  New Project
                </Button>
                <Button variant="secondary" onClick={() => void resetDemoData()}>
                  Load Sample Projects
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
