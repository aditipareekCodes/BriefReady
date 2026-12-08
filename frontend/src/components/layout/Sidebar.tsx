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
  const activeScores = activeBrief ? getScores(activeBrief) : null;

  const workspaceItems: NavItem[] = [
    {
      to: '/app',
      label: 'Dashboard',
      icon: <LayoutDashboard className="h-4 w-4" />,
      end: true,
      tourId: 'dashboard',
    },
    {
      to: '/app/briefs',
      label: 'My Projects',
      icon: <FolderKanban className="h-4 w-4" />,
      badge: briefs.length,
      tourId: 'my-projects',
    },
    {
      to: '/app/new',
      label: 'New Project',
      icon: <Plus className="h-4 w-4" />,
      tourId: 'new-project',
    },
  ];

  const intelligenceItems: NavItem[] = [
    {
      to: '/app/analysis',
      label: 'Project Insights',
      icon: <Sparkles className="h-4 w-4" />,
      badge: activeScores
        ? activeScores.unclearCount + activeScores.missingCount || undefined
        : undefined,
      tourId: 'project-insights',
    },
    {
      to: '/app/evidence',
      label: 'Requirement Sources',
      icon: <SearchCheck className="h-4 w-4" />,
      tourId: 'requirement-sources',
    },
    {
      to: '/app/feasibility',
      label: 'Feasibility Checker',
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      to: '/app/ambiguity-cost',
      label: 'Ambiguity Cost Meter',
      icon: <DollarSign className="h-4 w-4" />,
    },
    {
      to: '/app/vague-decoder',
      label: 'Vague-Word Decoder',
      icon: <ScanSearch className="h-4 w-4" />,
    },
    {
      to: '/app/time-machine',
      label: 'Change Tracker',
      icon: <GitCompareArrows className="h-4 w-4" />,
      tourId: 'change-tracker',
    },
    {
      to: '/app/assumption-debt',
      label: 'Open Decisions',
      icon: <ShieldAlert className="h-4 w-4" />,
      badge: activeScores?.openDecisionsCount || undefined,
      tourId: 'open-decisions',
    },
    {
      to: '/app/questions',
      label: 'Questions for Client',
      icon: <HelpCircle className="h-4 w-4" />,
      tourId: 'questions-for-client',
    },
    {
      to: '/app/clarity-loop',
      label: 'Clarification Tracker',
      icon: <RefreshCw className="h-4 w-4" />,
      tourId: 'clarification-tracker',
    },
    {
      to: '/app/expectation-match',
      label: 'Design Alignment',
      icon: <Layers className="h-4 w-4" />,
      tourId: 'design-alignment',
    },
    {
      to: '/app/scope-negotiator',
      label: 'Scope Priorities',
      icon: <Layers className="h-4 w-4" />,
      tourId: 'scope-priorities',
    },
    {
      to: '/app/health-check',
      label: 'Project Readiness',
      icon: <Activity className="h-4 w-4" />,
      tourId: 'project-readiness',
    },
    {
      to: '/app/agreements',
      label: 'Agreement & Tests',
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      to: '/app/scope-creep',
      label: 'Scope Creep Radar',
      icon: <Radar className="h-4 w-4" />,
    },
    {
      to: '/app/final-brief',
      label: 'Final Project Brief',
      icon: <FileCheck2 className="h-4 w-4" />,
      tourId: 'final-project-brief',
    },
  ];

  const collaborationItems: NavItem[] = [
    {
      to: '/app/github',
      label: 'GitHub Coverage',
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      to: '/app/jira',
      label: 'Jira Backlog',
      icon: <KanbanSquare className="h-4 w-4" />,
    },
    {
      to: '/app/client-portal',
      label: 'Client Invitations',
      icon: <Send className="h-4 w-4" />,
      tourId: 'client-invitations',
    },
    {
      to: '/app/client-responses',
      label: 'Client Responses',
      icon: <Inbox className="h-4 w-4" />,
      tourId: 'client-responses',
    },
    {
      to: '/app/client-memory',
      label: 'Client Memory',
      icon: <BookmarkCheck className="h-4 w-4" />,
      tourId: 'client-memory',
    },
    {
      to: '/app/meetings',
      label: 'Meetings',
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
        `group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[13px] font-medium transition-all duration-150 ${
          isActive
            ? 'bg-gradient-to-r from-[#26264f] to-[#191e42] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22),inset_0_1px_0_rgba(255,255,255,0.18)]'
            : 'text-[#414b70] hover:bg-white/75 hover:text-[#171b3c] hover:shadow-[0_2px_10px_rgba(76,91,150,0.06)]'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className="flex items-center gap-2.5 min-w-0">
            <span className={isActive ? 'text-[#b5aeff]' : 'text-[#727b99] group-hover:text-[#7769d8]'}>
              {item.icon}
            </span>
            <span className="truncate">{item.label}</span>
          </span>
          {item.badge !== undefined && (
            <span
              className={`px-1.5 py-0.5 text-[11px] font-medium rounded-md tabular-nums ${
                isActive ? 'bg-white/15 text-[#dcd7ff]' : 'text-[#66708f]'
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
    <div className="flex flex-col h-full bg-white/62 backdrop-blur-xl border-r border-white/85 shadow-[4px_0_24px_rgba(76,91,150,0.05)] w-[248px]">
      {/* Brand Header */}
      <div
        data-tour="workspace-brand"
        className="h-16 px-4 flex items-center justify-between border-b border-[#e6e9f7]/80 shrink-0"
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
          className="lg:hidden p-1.5 rounded-lg text-[#66708f] hover:bg-white/80"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Active Project Switcher */}
      <div className="px-3 pt-3.5 pb-2">
        <label
          htmlFor="active-brief-select"
          className="block px-1 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#66708f]"
        >
          Active Project
        </label>
        <div className="relative">
          <select
            id="active-brief-select"
            value={activeBrief?.id ?? ''}
            onChange={(e) => setActiveBriefId(e.target.value)}
            disabled={briefs.length === 0}
            className="w-full appearance-none bg-white/75 hover:bg-white border border-[#d6dbf3] rounded-xl pl-2.5 pr-7 py-1.5 text-[12.5px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8] shadow-[0_2px_8px_rgba(76,91,150,0.04)] cursor-pointer truncate disabled:opacity-60 transition-colors"
          >
            {briefs.length === 0 ? (
              <option value="">No projects yet</option>
            ) : (
              briefs.map((brief) => (
                <option key={brief.id} value={brief.id}>
                  {brief.name}
                </option>
              ))
            )}
          </select>
          <ChevronDown className="h-3.5 w-3.5 text-[#66708f] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
        <div className="flex items-center justify-between px-1 mt-1.5 text-[11px] text-[#66708f]">
          <span className="truncate">{activeBrief?.clientName ?? 'Create a project to start'}</span>
          <span className="tabular-nums font-medium text-[#5148a9]">
            {activeScores ? `${activeScores.readinessScore}% ready` : '—'}
          </span>
        </div>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-4" aria-label="Primary">
        <div>
          <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#727b99]">
            Workspace
          </div>
          <div className="space-y-0.5">{workspaceItems.map(renderNavLink)}</div>
        </div>

        <div>
          <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#727b99]">
            Project Clarity
          </div>
          <div className="space-y-0.5">{intelligenceItems.map(renderNavLink)}</div>
        </div>

        <div>
          <div className="px-2.5 mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#727b99]">
            Client Sharing
          </div>
          <div className="space-y-0.5">{collaborationItems.map(renderNavLink)}</div>
        </div>

        <div className="pt-1 border-t border-[#e6e9f7]/80 space-y-0.5">
          {renderNavLink({
            to: '/app/settings',
            label: 'Settings',
            icon: <Settings className="h-4 w-4" />,
            tourId: 'settings',
          })}
        </div>
      </nav>

      {/* Helpful Navigation & Tour Footer */}
      <div className="px-3 py-2.5 border-t border-[#e6e9f7]/80 shrink-0 flex items-center justify-between gap-2 text-[11.5px] text-[#66708f]">
        <button
          type="button"
          onClick={() => {
            onClose();
            onReplayTour?.();
          }}
          className="inline-flex items-center gap-1.5 font-medium text-[#5148a9] hover:text-[#171b3c] transition-colors cursor-pointer"
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Product Tour</span>
        </button>
        <Link
          to="/"
          onClick={onClose}
          className="inline-flex items-center gap-1 font-medium text-[#66708f] hover:text-[#171b3c] transition-colors"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>Landing Page</span>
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
            className="fixed inset-0 bg-[#171b3c]/35 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
