import React from 'react';
import { Loader2 } from 'lucide-react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { BrandLogo } from './components/ui/BrandLogo';
import { useAuth } from './hooks/authContext';
import { useI18n } from './i18n';
import { AuthProvider } from './hooks/useAuth';
import { BriefStoreProvider } from './hooks/useBriefStore';
import { AiAnalysisPage } from './pages/AiAnalysisPage';
import { AgreementsTestsPage } from './pages/AgreementsTestsPage';
import { AmbiguityCostPage } from './pages/AmbiguityCostPage';
import { AssumptionDebtPage } from './pages/AssumptionDebtPage';
import { ClarityLoopPage } from './pages/ClarityLoopPage';
import { ClientMemoryPage } from './pages/ClientMemoryPage';
import { ClientPortalAdminPage } from './pages/ClientPortalAdminPage';
import { ClientPortalPage } from './pages/ClientPortalPage';
import { ClientQuestionsPage } from './pages/ClientQuestionsPage';
import { ClientResponsesPage } from './pages/ClientResponsesPage';
import { CreateBriefPage } from './pages/CreateBriefPage';
import { EvidenceLedgerPage } from './pages/EvidenceLedgerPage';
import { FeasibilityCheckerPage } from './pages/FeasibilityCheckerPage';
import { FinalBriefPage } from './pages/FinalBriefPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { GitHubCoveragePage } from './pages/GitHubCoveragePage';
import { HealthCheckPage } from './pages/HealthCheckPage';
import { JiraBacklogPage } from './pages/JiraBacklogPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { MyBriefsPage } from './pages/MyBriefsPage';
import { MyProfilePage } from './pages/MyProfilePage';
import { OverviewPage } from './pages/OverviewPage';
import { RegisterPage } from './pages/RegisterPage';
import { ScopeCreepRadarPage } from './pages/ScopeCreepRadarPage';
import { ScopeNegotiatorPage } from './pages/ScopeNegotiatorPage';
import { SettingsPage } from './pages/SettingsPage';
import { VagueWordDecoderPage } from './pages/VagueWordDecoderPage';
import { ENABLE_AGREEMENTS } from './config/features';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isAuthLoading } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (isAuthLoading) {
    return (
      <div className="min-h-screen br-app-bg flex flex-col items-center justify-center gap-3 text-[#171b3c]">
        <BrandLogo />
        <div className="flex items-center gap-2 text-[13px] text-[#66708f]">
          <Loader2 className="h-4 w-4 animate-spin text-[#7769d8]" />
          <span>{t('app.verifyingSession')}</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BriefStoreProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Protected Freelancer Workspace Routes */}
            <Route
              path="/app"
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route index element={<OverviewPage />} />
              <Route path="briefs" element={<MyBriefsPage />} />
              <Route path="new" element={<CreateBriefPage />} />
              <Route path="analysis" element={<AiAnalysisPage />} />
              <Route path="evidence" element={<EvidenceLedgerPage />} />
              <Route path="feasibility" element={<FeasibilityCheckerPage />} />
              <Route path="ambiguity-cost" element={<AmbiguityCostPage />} />
              <Route path="vague-decoder" element={<VagueWordDecoderPage />} />
              <Route path="assumption-debt" element={<AssumptionDebtPage />} />
              <Route path="questions" element={<ClientQuestionsPage />} />
              <Route path="clarity-loop" element={<ClarityLoopPage />} />
              <Route path="client-portal" element={<ClientPortalAdminPage />} />
              <Route path="client-responses" element={<ClientResponsesPage />} />
              <Route path="client-memory" element={<ClientMemoryPage />} />
              <Route path="meetings" element={<MeetingsPage />} />
              <Route path="scope-negotiator" element={<ScopeNegotiatorPage />} />
              <Route path="health-check" element={<HealthCheckPage />} />
              {/* Hidden while ENABLE_AGREEMENTS is false (see src/config/features.ts); direct URLs go to the overview. */}
              <Route
                path="agreements"
                element={ENABLE_AGREEMENTS ? <AgreementsTestsPage /> : <Navigate to="/app" replace />}
              />
              <Route path="scope-creep" element={<ScopeCreepRadarPage />} />
              <Route path="github" element={<GitHubCoveragePage />} />
              <Route path="jira" element={<JiraBacklogPage />} />
              <Route path="final-brief" element={<FinalBriefPage />} />
              <Route path="profile" element={<MyProfilePage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            {/* Public Client One-Time Invitation Portal Routes */}
            <Route path="/client/invite/:token" element={<ClientPortalPage />} />
            <Route path="/client-portal/:token" element={<ClientPortalPage />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </BrowserRouter>
      </BriefStoreProvider>
    </AuthProvider>
  );
}

export default App;
