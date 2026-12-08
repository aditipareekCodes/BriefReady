import { createContext, useContext } from 'react';
import type { ToastItem } from '../components/ui/Toast';
import type {
  BackendHealth,
  ClientQuestion,
  FinalBriefContent,
  ProjectBrief,
  RequirementItem,
  ScopeScenario,
  WorkspaceSettings,
} from '../types/brief';
import type { ScoreBreakdown } from '../utils/scoring';

export interface AnalyzeBriefInput {
  name: string;
  clientName: string;
  clientEmail?: string;
  clientId?: string;
  rawClientRequest: string;
  projectContext?: string;
  targetDeadline?: string;
  budgetRange?: string;
  mode?: 'auto' | 'demo' | 'gemini';
}

export interface CompareScopeInput {
  title: string;
  originalSummary: string;
  proposedChange: string;
}

export interface BriefStoreContextValue {
  briefs: ProjectBrief[];
  activeBrief: ProjectBrief | undefined;
  activeBriefId: string;
  setActiveBriefId: (id: string) => void;
  getScores: (brief: ProjectBrief) => ScoreBreakdown;

  // Status, notifications, settings
  backendHealth: BackendHealth;
  refreshBackendHealth: () => Promise<void>;
  isLoading: boolean;
  isAnalyzing: boolean;
  apiError: string | null;
  clearApiError: () => void;
  toasts: ToastItem[];
  showToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  settings: WorkspaceSettings;
  updateSettings: (patch: Partial<WorkspaceSettings>) => Promise<void>;

  // Brief CRUD & AI Analysis
  createAndAnalyzeBrief: (input: AnalyzeBriefInput) => Promise<ProjectBrief>;
  updateBriefMeta: (
    briefId: string,
    patch: Partial<
      Pick<
        ProjectBrief,
        'name' | 'clientName' | 'status' | 'projectContext' | 'targetDeadline' | 'budgetRange'
      >
    >
  ) => Promise<void>;
  deleteBrief: (briefId: string) => Promise<void>;
  refreshBriefs: () => Promise<void>;

  // Requirements & Risks
  addRequirement: (briefId: string, req: Omit<RequirementItem, 'id'>) => Promise<void>;
  updateRequirement: (
    briefId: string,
    reqId: string,
    patch: Partial<RequirementItem>
  ) => Promise<void>;
  deleteRequirement: (briefId: string, reqId: string) => Promise<void>;
  toggleRiskResolved: (briefId: string, riskId: string) => Promise<void>;

  // Decisions
  resolveDecision: (briefId: string, decisionId: string, answer?: string) => Promise<void>;
  reopenDecision: (briefId: string, decisionId: string) => Promise<void>;
  deferDecision: (briefId: string, decisionId: string) => Promise<void>;

  // Client Questions
  answerQuestion: (briefId: string, questionId: string, answer: string) => Promise<void>;
  markQuestionSent: (briefId: string, questionId: string) => Promise<void>;
  addQuestion: (briefId: string, question: Omit<ClientQuestion, 'id'>) => Promise<void>;

  // Scope Time Machine
  compareScopeScenario: (briefId: string, input: CompareScopeInput) => Promise<ScopeScenario>;
  updateScenarioStatus: (
    briefId: string,
    scenarioId: string,
    status: ScopeScenario['status']
  ) => Promise<void>;

  // Final Brief
  updateFinalBrief: (briefId: string, finalBrief: FinalBriefContent) => Promise<void>;
  regenerateFinalBrief: (briefId: string) => Promise<void>;

  // Demo reset
  resetDemoData: () => Promise<void>;
}

export const BriefStoreContext = createContext<BriefStoreContextValue | null>(null);

export function useBriefStore(): BriefStoreContextValue {
  const ctx = useContext(BriefStoreContext);
  if (!ctx) {
    throw new Error('useBriefStore must be used inside BriefStoreProvider');
  }
  return ctx;
}
