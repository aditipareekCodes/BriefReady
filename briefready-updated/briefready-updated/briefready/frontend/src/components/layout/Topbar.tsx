import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Compass,
  Globe,
  HelpCircle,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Shield,
  Sliders,
  User,
} from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { useBriefStore } from '../../hooks/briefContext';
import { Button } from '../ui/Button';

interface TopbarProps {
  pageTitle: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenMobileMenu: () => void;
  onReplayTour?: () => void;
}

export function Topbar({
  pageTitle,
  searchQuery,
  onSearchChange,
  onOpenMobileMenu,
  onReplayTour,
}: TopbarProps) {
  const navigate = useNavigate();
  const { freelancer, profile, logout } = useAuth();
  const { activeBrief } = useBriefStore();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const displayName = profile?.fullName || freelancer?.fullName || 'Freelancer';
  const displayEmail = freelancer?.email || '';
  const photoUrl = profile?.photoUrl;
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'FL';

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const go = (path: string) => {
    setMenuOpen(false);
    navigate(path);
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/58 backdrop-blur-xl border-b border-white/85 shadow-[0_4px_20px_rgba(76,91,150,0.04)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 rounded-xl border border-white/85 bg-white/60 text-[#171b3c] hover:bg-white cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[14px] font-semibold text-[#171b3c] truncate">{pageTitle}</span>
          {activeBrief && (
            <>
              <span className="hidden sm:inline-block text-[#c4cbed]">/</span>
              <button
                type="button"
                onClick={() => navigate('/app/analysis')}
                className="br-glass-btn hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/65 hover:bg-white/95 border border-white/90 text-[12.5px] font-medium text-[#515a7c] hover:text-[#171b3c] shadow-[0_2px_10px_rgba(76,91,150,0.06)] truncate max-w-[240px] cursor-pointer"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#7769d8] shrink-0" />
                <span className="truncate">{activeBrief.name}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Quick Search */}
        <div className="relative hidden md:block w-56 lg:w-64">
          <Search className="h-3.5 w-3.5 text-[#727b99] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search projects or open decisions..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-white/70 border border-[#d6dbf3] text-[13px] text-[#171b3c] placeholder:text-[#727b99] focus:outline-none focus:bg-white focus:border-[#7769d8] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] transition-colors"
          />
        </div>

        {/* Replay Product Tour Quick Help */}
        {onReplayTour && (
          <button
            type="button"
            onClick={onReplayTour}
            title="Replay Product Tour"
            aria-label="Replay Product Tour"
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl border border-white/90 bg-white/65 hover:bg-white text-[12.5px] font-medium text-[#515a7c] hover:text-[#171b3c] shadow-[0_2px_10px_rgba(76,91,150,0.06)] transition-colors cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#7769d8]" />
            <span className="hidden lg:inline">Tour</span>
          </button>
        )}

        {/* Primary CTA */}
        <Button
          variant="lime"
          size="md"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => navigate('/app/new')}
        >
          <span className="hidden sm:inline">New Project</span>
          <span className="sm:hidden">New</span>
        </Button>

        {/* Freelancer Profile Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            title={`${displayName}${displayEmail ? ` · ${displayEmail}` : ''}`}
            className="br-glass-btn inline-flex items-center gap-1.5 h-9 pl-1 pr-2 rounded-xl bg-white/65 hover:bg-white/95 border border-white/90 shadow-[0_4px_12px_rgba(76,91,150,0.08)] cursor-pointer"
          >
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={displayName}
                className="h-7 w-7 rounded-lg object-cover shrink-0"
              />
            ) : (
              <span className="h-7 w-7 rounded-lg bg-gradient-to-br from-[#26264f] to-[#5148a9] text-white text-[11.5px] font-semibold flex items-center justify-center shrink-0">
                {initials}
              </span>
            )}
            <ChevronDown className="h-3.5 w-3.5 text-[#66708f]" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-64 rounded-2xl bg-white/92 backdrop-blur-xl border border-white shadow-[0_18px_40px_rgba(66,80,139,0.16)] py-1.5 z-50"
            >
              <div className="px-3.5 py-2.5 border-b border-[#e6e9f7] flex items-center gap-2.5">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={displayName}
                    className="h-9 w-9 rounded-xl object-cover shrink-0 border border-[#d6dbf3]"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-white text-[12px] font-semibold flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#171b3c] truncate">
                    {displayName}
                  </div>
                  <div className="text-[11.5px] text-[#66708f] truncate">{displayEmail}</div>
                </div>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/app/profile')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff]/80 flex items-center gap-2.5 cursor-pointer"
                >
                  <User className="h-4 w-4 text-[#7769d8]" />
                  <span>My Profile</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/app/settings?tab=workspace')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff]/80 flex items-center gap-2.5 cursor-pointer"
                >
                  <Sliders className="h-4 w-4 text-[#7769d8]" />
                  <span>Workspace Settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/app/settings?tab=account')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff]/80 flex items-center gap-2.5 cursor-pointer"
                >
                  <Settings className="h-4 w-4 text-[#7769d8]" />
                  <span>Account Settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/app/settings?tab=security')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff]/80 flex items-center gap-2.5 cursor-pointer"
                >
                  <Shield className="h-4 w-4 text-[#7769d8]" />
                  <span>Security</span>
                </button>
                {onReplayTour && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onReplayTour();
                    }}
                    className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff]/80 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Compass className="h-4 w-4 text-[#7769d8]" />
                    <span>Replay Product Tour</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff]/80 flex items-center gap-2.5 cursor-pointer"
                >
                  <Globe className="h-4 w-4 text-[#7769d8]" />
                  <span>Home</span>
                </button>
              </div>

              <div className="pt-1 border-t border-[#e6e9f7]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleLogout()}
                  className="w-full px-3.5 py-2 text-left text-[13px] font-medium text-[#A83834] hover:bg-[#FBEEED] flex items-center gap-2.5 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
