import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ToastItem } from '../components/ui/Toast';
import {
  ApiError,
  addQuestionApi,
  addRequirementApi,
  analyzeBriefApi,
  answerQuestionApi,
  compareScopeApi,
  deferDecisionApi,
  deleteBriefApi,
  deleteRequirementApi,
  fetchBackendHealth,
  fetchBriefs,
  markQuestionSentApi,
  regenerateFinalBriefApi,
  reopenDecisionApi,
  resetDemoApi,
  resolveDecisionApi,
  toggleRiskApi,
  updateBriefMetaApi,
  updateFinalBriefApi,
  updateRequirementApi,
  updateScenarioStatusApi,
} from '../services/api';
import type {
  BackendHealth,
  ClientQuestion,
  FinalBriefContent,
  ProjectBrief,
  RequirementItem,
  ScopeScenario,
  UnresolvedDecision,
  WorkspaceSettings,
} from '../types/brief';
import {
  buildFinalBriefFromRequirements,
  runLocalDemoAnalysis,
  runLocalScopeComparison,
} from '../utils/localAnalyzer';
import { calculateBriefScores } from '../utils/scoring';
import { translateNow, type TranslationKey } from '../i18n';
import { useAuth } from './authContext';
import {
  BriefStoreContext,
  type AnalyzeBriefInput,
  type BriefStoreContextValue,
  type CompareScopeInput,
} from './briefContext';

const SCENARIO_STATUS_KEYS: Record<ScopeScenario['status'], TranslationKey> = {
  proposed: 'store.scenarioStatusProposed',
  accepted: 'store.scenarioStatusAccepted',
  rejected: 'store.scenarioStatusRejected',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function BriefStoreProvider({ children }: { children: React.ReactNode }) {
  const { freelancer, profile, isAuthenticated, updateProfile } = useAuth();
  const [briefs, setBriefs] = useState<ProjectBrief[]>([]);
  const [activeBriefId, setActiveBriefIdState] = useState<string>('');

  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [backendHealth, setBackendHealth] = useState<BackendHealth>(() => ({
    connected: false,
    geminiConfigured: false,
    activeMode: 'demo',
    modelName: 'demo-deterministic-v1',
    lastCheckedAt: new Date().toISOString(),
    message: translateNow('store.connectingBackend'),
  }));

  const settings: WorkspaceSettings = useMemo(
    () => ({
      userName: profile?.fullName || freelancer?.fullName || '',
      userRole: profile?.professionalTitle || 'Freelancer',
      studioName: profile?.studioName || '',
      preferredAnalysisMode: profile?.preferredAnalysisMode ?? 'auto',
      strictEvidenceCheck: profile?.strictEvidenceCheck ?? true,
    }),
    [freelancer, profile]
  );

  const setActiveBriefId = useCallback((id: string) => {
    setActiveBriefIdState(id);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  const activeBrief = useMemo(() => {
    return briefs.find((b) => b.id === activeBriefId) ?? briefs[0];
  }, [briefs, activeBriefId]);

  const refreshBackendHealth = useCallback(async () => {
    try {
      const health = await fetchBackendHealth();
      setBackendHealth(health);
      setApiError(null);
    } catch (err) {
      setBackendHealth({
        connected: false,
        geminiConfigured: false,
        activeMode: 'demo',
        modelName: 'local-offline-demo',
        lastCheckedAt: new Date().toISOString(),
        message:
          err instanceof Error
            ? translateNow('store.backendOfflineWithReason', { reason: err.message })
            : translateNow('store.backendOffline'),
      });
    }
  }, []);

  const refreshBriefs = useCallback(async () => {
    if (!isAuthenticated) {
      setBriefs([]);
      setActiveBriefIdState('');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const remote = await fetchBriefs();
      setBriefs(remote);
      setActiveBriefIdState((curr) =>
        remote.some((b) => b.id === curr) ? curr : remote[0]?.id ?? ''
      );
      setApiError(null);
    } catch (err) {
      if (err instanceof ApiError && !err.isNetworkError) {
        setApiError(err.message);
      }
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  // Clear stale workspace caches on logout, hydrate briefs per authenticated freelancer
  useEffect(() => {
    try {
      localStorage.removeItem('briefready_workspace_v1');
      localStorage.removeItem('briefready_settings_v1');
      localStorage.removeItem('briefready_active_brief_id_v1');
    } catch {
      // Ignore storage access restrictions
    }

    let active = true;
    (async () => {
      await refreshBackendHealth();
      if (active) {
        await refreshBriefs();
      }
    })();
    return () => {
      active = false;
    };
  }, [freelancer?.id, isAuthenticated, refreshBackendHealth, refreshBriefs]);

  const updateSettings = useCallback(
    async (patch: Partial<WorkspaceSettings>) => {
      if (!profile) return;
      try {
        await updateProfile({
          fullName: patch.userName ?? profile.fullName,
          photoUrl: profile.photoUrl,
          professionalTitle: patch.userRole ?? profile.professionalTitle,
          bio: profile.bio,
          skills: profile.skills,
          studioName: patch.studioName ?? profile.studioName,
          portfolioUrl: profile.portfolioUrl,
          contactInfo: profile.contactInfo,
          preferredAnalysisMode: patch.preferredAnalysisMode ?? profile.preferredAnalysisMode,
          strictEvidenceCheck: patch.strictEvidenceCheck ?? profile.strictEvidenceCheck,
        });
        showToast(translateNow('store.settingsSaved'), 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : translateNow('store.settingsSaveFailed'), 'error');
      }
    },
    [profile, showToast, updateProfile]
  );

  const replaceBriefInState = useCallback((updated: ProjectBrief) => {
    setBriefs((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  const mutateBriefLocally = useCallback(
    (briefId: string, updater: (brief: ProjectBrief) => ProjectBrief) => {
      setBriefs((prev) =>
        prev.map((brief) => {
          if (brief.id !== briefId) return brief;
          const next = updater(brief);
          const scores = calculateBriefScores(next);
          const autoStatus =
            scores.openDecisionsCount === 0 &&
            scores.unresolvedRisksCount === 0 &&
            scores.readinessScore >= 80
              ? 'ready'
              : next.status === 'ready' && scores.openDecisionsCount > 0
              ? 'needs_clarification'
              : next.status;
          return {
            ...next,
            status: autoStatus,
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    []
  );

  const syncMutation = useCallback(
    async (
      briefId: string,
      remoteCall: () => Promise<ProjectBrief>,
      localFallback: (brief: ProjectBrief) => ProjectBrief,
      successMsg: string,
      tone: ToastItem['tone'] = 'success'
    ) => {
      try {
        const updated = await remoteCall();
        replaceBriefInState(updated);
        setApiError(null);
        showToast(successMsg, tone);
      } catch (err) {
        if (err instanceof ApiError && err.isNetworkError) {
          mutateBriefLocally(briefId, localFallback);
          showToast(translateNow('store.offlineLocalSave', { message: successMsg }), 'warning');
          return;
        }
        const msg = err instanceof Error ? err.message : translateNow('store.saveFailed');
        setApiError(msg);
        showToast(msg, 'error');
        throw err;
      }
    },
    [mutateBriefLocally, replaceBriefInState, showToast]
  );

  const createAndAnalyzeBrief = useCallback(
    async (input: AnalyzeBriefInput): Promise<ProjectBrief> => {
      setIsAnalyzing(true);
      setApiError(null);
      try {
        const created = await analyzeBriefApi(input);
        setBriefs((prev) => [created, ...prev]);
        setActiveBriefId(created.id);
        showToast(
          translateNow('store.projectOrganized', {
            name: created.name,
            count: created.requirements.length,
          }),
          'success'
        );
        return created;
      } catch (err) {
        if (err instanceof ApiError && err.isNetworkError) {
          if (input.mode === 'gemini') {
            const msg = translateNow('store.enhancedAssistantUnavailable');
            setApiError(msg);
            throw new Error(msg);
          }
          const created = runLocalDemoAnalysis(input);
          setBriefs((prev) => [created, ...prev]);
          setActiveBriefId(created.id);
          showToast(
            translateNow('store.analyzedOffline', { name: created.name }),
            'warning'
          );
          return created;
        }
        const msg = err instanceof Error ? err.message : translateNow('store.analyzeFailed');
        setApiError(msg);
        showToast(msg, 'error');
        throw err;
      } finally {
        setIsAnalyzing(false);
      }
    },
    [setActiveBriefId, showToast]
  );

  const updateBriefMeta = useCallback(
    async (
      briefId: string,
      patch: Partial<
        Pick<
          ProjectBrief,
          'name' | 'clientName' | 'status' | 'projectContext' | 'targetDeadline' | 'budgetRange'
        >
      >
    ) => {
      await syncMutation(
        briefId,
        () => updateBriefMetaApi(briefId, patch),
        (brief) => ({ ...brief, ...patch }),
        translateNow('store.projectDetailsUpdated')
      );
    },
    [syncMutation]
  );

  const deleteBrief = useCallback(
    async (briefId: string) => {
      try {
        await deleteBriefApi(briefId);
      } catch (err) {
        if (!(err instanceof ApiError && err.isNetworkError)) {
          const msg = err instanceof Error ? err.message : translateNow('store.deleteBriefFailed');
          showToast(msg, 'error');
          return;
        }
      }
      setBriefs((prev) => {
        const remaining = prev.filter((b) => b.id !== briefId);
        if (activeBriefId === briefId) {
          setActiveBriefId(remaining[0]?.id ?? '');
        }
        return remaining;
      });
      showToast(translateNow('store.briefRemoved'), 'info');
    },
    [activeBriefId, setActiveBriefId, showToast]
  );

  const addRequirement = useCallback(
    async (briefId: string, req: Omit<RequirementItem, 'id'>) => {
      await syncMutation(
        briefId,
        () => addRequirementApi(briefId, req),
        (brief) => {
          const id = makeId('req');
          const nextReq: RequirementItem = {
            ...req,
            id,
            category:
              req.category === 'confirmed' && !req.sourceEvidence?.trim()
                ? 'unclear'
                : req.category,
            verificationStatus:
              req.category === 'confirmed' && req.sourceEvidence?.trim()
                ? 'confirmed'
                : req.category === 'missing'
                ? 'unverified'
                : 'needs_review',
          };
          return {
            ...brief,
            requirements: [...brief.requirements, nextReq],
            evidence: [
              ...brief.evidence,
              {
                id: makeId('ev'),
                requirementId: id,
                requirementTitle: nextReq.title,
                quote: nextReq.sourceEvidence?.trim() || 'No direct quote provided',
                startIndex: null,
                endIndex: null,
                verificationStatus: nextReq.sourceEvidence?.trim() ? 'partial' : 'unverified',
              },
            ],
          };
        },
        translateNow('store.requirementAdded')
      );
    },
    [syncMutation]
  );

  const updateRequirement = useCallback(
    async (briefId: string, reqId: string, patch: Partial<RequirementItem>) => {
      await syncMutation(
        briefId,
        () => updateRequirementApi(briefId, reqId, patch),
        (brief) => {
          const updatedReqs = brief.requirements.map((r) => {
            if (r.id !== reqId) return r;
            const merged = { ...r, ...patch };
            if (merged.category === 'confirmed' && !merged.sourceEvidence?.trim()) {
              merged.category = 'unclear';
              merged.verificationStatus = 'needs_review';
            }
            return merged;
          });
          return { ...brief, requirements: updatedReqs };
        },
        translateNow('store.requirementUpdated')
      );
    },
    [syncMutation]
  );

  const deleteRequirement = useCallback(
    async (briefId: string, reqId: string) => {
      await syncMutation(
        briefId,
        () => deleteRequirementApi(briefId, reqId),
        (brief) => ({
          ...brief,
          requirements: brief.requirements.filter((r) => r.id !== reqId),
          evidence: brief.evidence.filter((e) => e.requirementId !== reqId),
        }),
        translateNow('store.requirementRemoved'),
        'info'
      );
    },
    [syncMutation]
  );

  const toggleRiskResolved = useCallback(
    async (briefId: string, riskId: string) => {
      await syncMutation(
        briefId,
        () => toggleRiskApi(briefId, riskId),
        (brief) => ({
          ...brief,
          risks: brief.risks.map((risk) =>
            risk.id === riskId ? { ...risk, resolved: !risk.resolved } : risk
          ),
        }),
        translateNow('store.riskStatusUpdated')
      );
    },
    [syncMutation]
  );

  const resolveDecision = useCallback(
    async (briefId: string, decisionId: string, answer?: string) => {
      await syncMutation(
        briefId,
        () => resolveDecisionApi(briefId, decisionId, answer),
        (brief) => {
          const updatedDecisions: UnresolvedDecision[] = brief.decisions.map((dec) =>
            dec.id === decisionId
              ? {
                  ...dec,
                  status: 'answered',
                  resolvedAnswer: answer || dec.recommendedAction,
                }
              : dec
          );
          return { ...brief, decisions: updatedDecisions };
        },
        translateNow('store.decisionResolved')
      );
    },
    [syncMutation]
  );

  const reopenDecision = useCallback(
    async (briefId: string, decisionId: string) => {
      await syncMutation(
        briefId,
        () => reopenDecisionApi(briefId, decisionId),
        (brief) => ({
          ...brief,
          decisions: brief.decisions.map((dec) =>
            dec.id === decisionId ? { ...dec, status: 'open', resolvedAnswer: undefined } : dec
          ),
        }),
        translateNow('store.decisionReopened'),
        'info'
      );
    },
    [syncMutation]
  );

  const deferDecision = useCallback(
    async (briefId: string, decisionId: string) => {
      await syncMutation(
        briefId,
        () => deferDecisionApi(briefId, decisionId),
        (brief) => ({
          ...brief,
          decisions: brief.decisions.map((dec) =>
            dec.id === decisionId ? { ...dec, status: 'deferred' } : dec
          ),
        }),
        translateNow('store.decisionDeferred'),
        'info'
      );
    },
    [syncMutation]
  );

  const answerQuestion = useCallback(
    async (briefId: string, questionId: string, answer: string) => {
      await syncMutation(
        briefId,
        () => answerQuestionApi(briefId, questionId, answer),
        (brief) => ({
          ...brief,
          questions: brief.questions.map((q) =>
            q.id === questionId ? { ...q, status: 'answered', confirmedAnswer: answer } : q
          ),
        }),
        translateNow('store.clientResponseRecorded')
      );
    },
    [syncMutation]
  );

  const markQuestionSent = useCallback(
    async (briefId: string, questionId: string) => {
      await syncMutation(
        briefId,
        () => markQuestionSentApi(briefId, questionId),
        (brief) => ({
          ...brief,
          questions: brief.questions.map((q) =>
            q.id === questionId && q.status === 'pending' ? { ...q, status: 'sent' } : q
          ),
        }),
        translateNow('store.questionMarkedSent'),
        'info'
      );
    },
    [syncMutation]
  );

  const addQuestion = useCallback(
    async (briefId: string, question: Omit<ClientQuestion, 'id'>) => {
      await syncMutation(
        briefId,
        () => addQuestionApi(briefId, question),
        (brief) => ({
          ...brief,
          questions: [...brief.questions, { ...question, id: makeId('q') }],
        }),
        translateNow('store.clientQuestionAdded')
      );
    },
    [syncMutation]
  );

  const compareScopeScenario = useCallback(
    async (briefId: string, input: CompareScopeInput): Promise<ScopeScenario> => {
      try {
        const scenario = await compareScopeApi(briefId, {
          ...input,
          mode: settings.preferredAnalysisMode,
        });
        mutateBriefLocally(briefId, (brief) => ({
          ...brief,
          scenarios: [scenario, ...brief.scenarios],
        }));
        showToast(translateNow('store.scopeComparisonGenerated', { title: scenario.title }), 'success');
        return scenario;
      } catch (err) {
        if (err instanceof ApiError && err.isNetworkError) {
          const target = briefs.find((b) => b.id === briefId) ?? activeBrief;
          const scenario = runLocalScopeComparison(target, input);
          mutateBriefLocally(briefId, (brief) => ({
            ...brief,
            scenarios: [scenario, ...brief.scenarios],
          }));
          showToast(translateNow('store.scopeComparisonOffline', { title: scenario.title }), 'warning');
          return scenario;
        }
        const msg = err instanceof Error ? err.message : translateNow('store.scopeComparisonFailed');
        showToast(msg, 'error');
        throw err;
      }
    },
    [activeBrief, briefs, mutateBriefLocally, settings.preferredAnalysisMode, showToast]
  );

  const updateScenarioStatus = useCallback(
    async (briefId: string, scenarioId: string, status: ScopeScenario['status']) => {
      await syncMutation(
        briefId,
        () => updateScenarioStatusApi(briefId, scenarioId, status),
        (brief) => ({
          ...brief,
          scenarios: brief.scenarios.map((s) => (s.id === scenarioId ? { ...s, status } : s)),
        }),
        translateNow('store.scenarioMarked', {
          status: SCENARIO_STATUS_KEYS[status] ? translateNow(SCENARIO_STATUS_KEYS[status]) : status,
        })
      );
    },
    [syncMutation]
  );

  const updateFinalBrief = useCallback(
    async (briefId: string, finalBrief: FinalBriefContent) => {
      await syncMutation(
        briefId,
        () => updateFinalBriefApi(briefId, finalBrief),
        (brief) => ({ ...brief, finalBrief }),
        translateNow('store.finalBriefSaved')
      );
    },
    [syncMutation]
  );

  const regenerateFinalBrief = useCallback(
    async (briefId: string) => {
      await syncMutation(
        briefId,
        () => regenerateFinalBriefApi(briefId),
        (brief) => ({
          ...brief,
          finalBrief: buildFinalBriefFromRequirements(
            brief.name,
            brief.clientName,
            brief.projectContext,
            brief.requirements,
            brief.decisions
          ),
        }),
        translateNow('store.finalBriefRegenerated')
      );
    },
    [syncMutation]
  );

  const resetDemoData = useCallback(async () => {
    try {
      const restored = await resetDemoApi();
      setBriefs(restored);
      setActiveBriefId(restored[0]?.id ?? '');
      showToast(translateNow('store.sampleProjectsLoaded'), 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : translateNow('store.sampleProjectsFailed'),
        'error'
      );
    }
  }, [setActiveBriefId, showToast]);

  const value: BriefStoreContextValue = {
    briefs,
    activeBrief,
    activeBriefId,
    setActiveBriefId,
    getScores: calculateBriefScores,
    backendHealth,
    refreshBackendHealth,
    isLoading,
    isAnalyzing,
    apiError,
    clearApiError: () => setApiError(null),
    toasts,
    showToast,
    dismissToast,
    settings,
    updateSettings,
    createAndAnalyzeBrief,
    updateBriefMeta,
    deleteBrief,
    refreshBriefs,
    addRequirement,
    updateRequirement,
    deleteRequirement,
    toggleRiskResolved,
    resolveDecision,
    reopenDecision,
    deferDecision,
    answerQuestion,
    markQuestionSent,
    addQuestion,
    compareScopeScenario,
    updateScenarioStatus,
    updateFinalBrief,
    regenerateFinalBrief,
    resetDemoData,
  };

  return <BriefStoreContext.Provider value={value}>{children}</BriefStoreContext.Provider>;
}
