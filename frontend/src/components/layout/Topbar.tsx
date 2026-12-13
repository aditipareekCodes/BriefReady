import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Globe,
  HelpCircle,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { useBriefStore } from '../../hooks/briefContext';
import { Button } from '../ui/Button';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { useI18n } from '../../i18n';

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
  const { t } = useI18n();
  const { freelancer, profile, logout } = useAuth();
  const { activeBrief } = useBriefStore();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const displayName = profile?.fullName || freelancer?.fullName || t('nav.freelancerFallback');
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
    <header className="sticky top-0 z-30 h-16 bg-white/62 backdrop-blur-2xl border-b border-white/85 shadow-[0_6px_24px_rgba(76,91,150,0.06)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="br-glass-btn lg:hidden p-2 -ml-2 rounded-xl border border-[#d5daf0] bg-white/75 text-[#171b3c] hover:bg-white hover:border-[#8e82e9] cursor-pointer"
          aria-label={t('nav.openNavigationMenu')}
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[14px] font-semibold text-[#171b3c] truncate">{pageTitle}</span>
          {activeBrief && (
            <>
              <span className="hidden sm:inline-block text-[#9ea6c9]">/</span>
              <button
                type="button"
                onClick={() => navigate('/app/analysis')}
                className="br-glass-btn hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/75 hover:bg-white border border-[#d5daf0] hover:border-[#8e82e9] text-[12.5px] font-medium text-[#303653] hover:text-[#171b3c] truncate max-w-[240px] cursor-pointer"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#7769d8] shadow-[0_0_8px_rgba(119,105,216,0.7)] shrink-0" />
                <span className="truncate">{activeBrief.name}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Quick Search */}
        <div className="relative hidden md:block w-56 lg:w-64">
          <Search className="h-3.5 w-3.5 text-[#66708f] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('nav.searchPlaceholder')}
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-white/75 focus:bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
          />
        </div>

        {/* Global language selector (moves into the profile menu on very small screens) */}
        <div className="hidden sm:block shrink-0">
          <LanguageSwitcher />
        </div>

        {/* Replay Product Tour Quick Help */}
        {onReplayTour && (
          <button
            type="button"
            onClick={onReplayTour}
            title={t('nav.replayProductTour')}
            aria-label={t('nav.replayProductTour')}
            className="br-glass-btn hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl border border-[#d5daf0] bg-white/75 hover:bg-white hover:border-[#8e82e9] text-[12.5px] font-medium text-[#303653] hover:text-[#171b3c] cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#7769d8]" />
            <span className="hidden lg:inline">{t('nav.tour')}</span>
          </button>
        )}

        {/* Primary CTA */}
        <Button
          variant="lime"
          size="md"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => navigate('/app/new')}
        >
          <span className="hidden sm:inline">{t('nav.newProject')}</span>
          <span className="sm:hidden">{t('nav.newShort')}</span>
        </Button>

        {/* Freelancer Profile Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            title={`${displayName}${displayEmail ? ` · ${displayEmail}` : ''}`}
            className="br-glass-btn inline-flex items-center gap-1.5 h-9 pl-1 pr-2 rounded-xl bg-white/75 hover:bg-white border border-[#d5daf0] hover:border-[#8e82e9] cursor-pointer"
          >
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={displayName}
                className="h-7 w-7 rounded-lg object-cover shrink-0"
              />
            ) : (
              <span className="h-7 w-7 rounded-lg bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#d5d0ff] text-[11.5px] font-semibold flex items-center justify-center shrink-0">
                {initials}
              </span>
            )}
            <ChevronDown className="h-3.5 w-3.5 text-[#66708f]" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-64 rounded-2xl bg-white/92 backdrop-blur-2xl border border-white/95 shadow-[0_18px_42px_rgba(76,91,150,0.18),0_0_0_1px_rgba(121,128,190,0.16)] py-1.5 z-50"
            >
              <div className="px-3.5 py-2.5 border-b border-[#e6e9f7] flex items-center gap-2.5">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={displayName}
                    className="h-9 w-9 rounded-xl object-cover shrink-0 border border-[#e6e9f7]"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#d5d0ff] text-[12px] font-semibold flex items-center justify-center shrink-0">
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

              <div className="sm:hidden px-3.5 py-2.5 border-b border-[#e6e9f7]">
                <LanguageSwitcher showLabel className="w-full justify-between" />
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/app/profile')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <User className="h-4 w-4 text-[#5148a9]" />
                  <span>{t('nav.myProfile')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/app/settings')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Settings className="h-4 w-4 text-[#5148a9]" />
                  <span>{t('nav.settings')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => go('/')}
                  className="w-full px-3.5 py-2 text-left text-[13px] text-[#171b3c] hover:bg-[#eef1ff] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Globe className="h-4 w-4 text-[#5148a9]" />
                  <span>{t('nav.home')}</span>
                </button>
              </div>

              <div className="pt-1 border-t border-[#e6e9f7]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleLogout()}
                  className="w-full px-3.5 py-2 text-left text-[13px] font-medium text-[#A83834] hover:bg-[#FBEEED] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t('nav.logout')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
