import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BookmarkCheck,
  ChevronDown,
  Compass,
  DollarSign,
  FileCheck2,
  FolderKanban,
  GitBranch,
  GitCompareArrows,
  Globe,
  HelpCircle,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Layers,
  Plus,
  Radar,
  RefreshCw,
  ScanSearch,
  SearchCheck,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { useBriefStore } from '../../hooks/briefContext';
import { BrandLogo } from '../ui/BrandLogo';
import { useI18n } from '../../i18n';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
  badge?: string | number;
  tourId?: string;
}

interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
  onReplayTour?: () => void;
}

export function Sidebar({ mobileOpen, onClose, onReplayTour }: SidebarProps) {
  const { briefs, activeBrief, setActiveBriefId, getScores } = useBriefStore();
  const navigate = useNavigate();
  const { t } = useI18n();
  const activeScores = activeBrief ? getScores(activeBrief) : null;

  const workspaceItems: NavItem[] = [
    {
      to: '/app',
      label: t('nav.dashboard'),
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
      tourId: 'dashboard',
    },
    {
      to: '/app/briefs',
      label: t('nav.myProjects'),
      icon: <FolderKanban className="h-4 w-4" />,
      badge: briefs.length,
      tourId: 'my-projects',
    },
    {
      to: '/app/new',
      label: t('nav.newProject'),
      icon: <Plus className="h-4 w-4" />,
      tourId: 'new-project',
    },
  ];

  const intelligenceItems: NavItem[] = [
    {
      to: '/app/analysis',
      label: t('nav.projectInsights'),
      icon: <Sparkles className="h-4 w-4" />,
      badge: activeScores
        ? activeScores.unclearCount + activeScores.missingCount || undefined
        : undefined,
      tourId: 'project-insights',
    },
    {
      to: '/app/evidence',
      label: t('nav.requirementSources'),
      icon: <SearchCheck className="h-4 w-4" />,
      tourId: 'requirement-sources',
    },
    {
      to: '/app/feasibility',
      label: t('nav.feasibilityChecker'),
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      to: '/app/ambiguity-cost',
      label: t('nav.ambiguityCostMeter'),
      icon: <DollarSign className="h-4 w-4" />,
    },
    {
      to: '/app/vague-decoder',
      label: t('nav.vagueWordDecoder'),
      icon: <ScanSearch className="h-4 w-4" />,
    },
    {
      to: '/app/time-machine',
      label: t('nav.changeTracker'),
      icon: <GitCompareArrows className="h-4 w-4" />,
      tourId: 'change-tracker',
    },
    {
      to: '/app/assumption-debt',
      label: t('nav.openDecisions'),
      icon: <ShieldAlert className="h-4 w-4" />,
      badge: activeScores?.openDecisionsCount || undefined,
      tourId: 'open-decisions',
    },
    {
      to: '/app/questions',
      label: t('nav.questionsForClient'),
      icon: <HelpCircle className="h-4 w-4" />,
      tourId: 'questions-for-client',
    },
    {
      to: '/app/clarity-loop',
      label: t('nav.clarificationTracker'),
      icon: <RefreshCw className="h-4 w-4" />,
      tourId: 'clarification-tracker',
    },
    {
      to: '/app/expectation-match',
      label: t('nav.designAlignment'),
      icon: <Layers className="h-4 w-4" />,
      tourId: 'design-alignment',
    },
    {
      to: '/app/scope-negotiator',
      label: t('nav.scopePriorities'),
      icon: <Layers className="h-4 w-4" />,
      tourId: 'scope-priorities',
    },
    {
      to: '/app/health-check',
      label: t('nav.projectReadiness'),
      icon: <Activity className="h-4 w-4" />,
      tourId: 'project-readiness',
    },
    {
      to: '/app/agreements',
      label: t('nav.agreementTests'),
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/app/scope-creep',
      label: t('nav.scopeCreepRadar'),
      icon: <Radar className="h-4 w-4" />,
    },
    {
      to: '/app/final-brief',
      label: t('nav.finalProjectBrief'),
      icon: <FileCheck2 className="h-4 w-4" />,
      tourId: 'final-project-brief',
    },
  ];

  const collaborationItems: NavItem[] = [
    {
      to: '/app/github',
      label: t('nav.githubCoverage'),
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      to: '/app/jira',
      label: t('nav.jiraBacklog'),
      icon: <KanbanSquare className="h-4 w-4" />,
    },
    {
      to: '/app/client-portal',
      label: t('nav.clientInvitations'),
      icon: <Send className="h-4 w-4" />,
      tourId: 'client-invitations',
    },
    {
      to: '/app/client-responses',
      label: t('nav.clientResponses'),
      icon: <Inbox className="h-4 w-4" />,
      tourId: 'client-responses',
    },
    {
      to: '/app/client-memory',
      label: t('nav.clientMemory'),
      icon: <BookmarkCheck className="h-4 w-4" />,
      tourId: 'client-memory',
    },
    {
      to: '/app/meetings',
      label: t('nav.meetings'),
      icon: <Video className="h-4 w-4" />,
      tourId: 'meetings',
    },
  ];

  const renderNavLink = (item: NavItem) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      data-tour={item.tourId}
      onClick={onClose}
      className={({ isActive }) =>
        `group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
          isActive
            ? 'bg-[#1A1919] text-white'
            : 'text-[#4B4947] hover:bg-[#F4F2F0] hover:text-[#0C0A08]'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className="flex items-center gap-2.5 min-w-0">
            <span className={isActive ? 'text-[#E4F222]' : 'text-[#6D6C6B] group-hover:text-[#0C0A08]'}>
              {item.icon}
            </span>
            <span className="truncate" title={item.label}>
              {item.label}
            </span>
          </span>
          {item.badge !== undefined && (
            <span
              className={`px-1.5 py-0.5 text-[11px] font-medium rounded-md tabular-nums ${
                isActive ? 'bg-white/15 text-[#EEECE8]' : 'text-[#6D6C6B]'
              }`}
            >
              {item.badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E5E2DF] w-[248px]">
      {/* Brand Header */}
      <div
        data-tour="workspace-brand"
        className="h-14 px-4 flex items-center justify-between border-b border-[#E5E2DF] shrink-0"
      >
        <button
          type="button"
          onClick={() => {
            navigate('/app');
            onClose();
          }}
          className="text-left cursor-pointer focus:outline-none"
        >
          <BrandLogo />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-[#6D6C6B] hover:bg-[#F4F2F0]"
          aria-label={t('nav.closeNavigation')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active Project Switcher */}
      <div className="px-3 pt-3.5 pb-2">
        <label
          htmlFor="active-brief-select"
          className="block px-1 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6D6C6B]"
        >
          {t('nav.activeProject')}
        </label>
        <div className="relative">
          <select
            id="active-brief-select"
            value={activeBrief?.id ?? ''}
            onChange={(e) => setActiveBriefId(e.target.value)}
            disabled={briefs.length === 0}
            className="w-full appearance-none bg-white hover:bg-white border border-[#D2CECB] rounded-lg pl-2.5 pr-7 py-1.5 text-[12.5px] font-medium text-[#0C0A08] focus:outline-none focus:border-[#1A1919] cursor-pointer truncate disabled:opacity-60 transition-colors"
          >
            {briefs.length === 0 ? (
              <option value="">{t('nav.noProjectsYet')}</option>
            ) : (
              briefs.map((brief) => (
                <option key={brief.id} value={brief.id}>
                  {brief.name}
                </option>
              ))
            )}
          </select>
          <ChevronDown className="h-3.5 w-3.5 text-[#6D6C6B] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
        <div className="flex items-center justify-between px-1 mt-1 text-[11px] text-[#6D6C6B]">
          <span className="truncate">{activeBrief?.clientName ?? t('nav.createProjectToStart')}</span>
          <span className="shrink-0 tabular-nums font-medium text-[#0C0A08]">
            {activeScores ? t('nav.percentReady', { value: activeScores.readinessScore }) : '—'}
          </span>
        </div>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4" aria-label={t('nav.primaryNavigation')}>
        <div>
          <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6D6C6B]">
            {t('nav.sectionWorkspace')}
          </div>
          <div className="space-y-0.5">{workspaceItems.map(renderNavLink)}</div>
        </div>

        <div>
          <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6D6C6B]">
            {t('nav.sectionProjectClarity')}
          </div>
          <div className="space-y-0.5">{intelligenceItems.map(renderNavLink)}</div>
        </div>

        <div>
          <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6D6C6B]">
            {t('nav.sectionClientSharing')}
          </div>
          <div className="space-y-0.5">{collaborationItems.map(renderNavLink)}</div>
        </div>

        <div className="pt-1 border-t border-[#E5E2DF] space-y-0.5">
          {renderNavLink({
            to: '/app/settings',
            label: t('nav.settings'),
            icon: <Settings className="h-4 w-4" />,
            tourId: 'settings',
          })}
        </div>
      </nav>

      {/* Helpful Navigation & Tour Footer */}
      <div className="px-3 py-2.5 border-t border-[#E5E2DF] shrink-0 flex items-center justify-between gap-2 text-[11.5px] text-[#6D6C6B]">
        <button
          type="button"
          onClick={() => {
            onClose();
            onReplayTour?.();
          }}
          className="inline-flex items-center gap-1.5 font-medium text-[#0C0A08] hover:text-[#0C0A08] transition-colors cursor-pointer"
        >
          <Compass className="h-3.5 w-3.5" />
          <span>{t('nav.productTour')}</span>
        </button>
        <Link
          to="/"
          onClick={onClose}
          className="inline-flex items-center gap-1 font-medium text-[#6D6C6B] hover:text-[#0C0A08] transition-colors"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>{t('nav.landingPage')}</span>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1A1919]/35 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
