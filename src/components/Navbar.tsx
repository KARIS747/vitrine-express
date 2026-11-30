import React from 'react';
import { ViewMode } from '../types';
import { Store as StoreIcon, Search, ShieldCheck, UserRound, Home, Plus } from 'lucide-react';
import { useLanguage } from '../utils/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { PWAInstallButton } from './PWAInstallButton';

interface NavbarProps {
  currentView: ViewMode;
  onNavigate: (view: ViewMode) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  searchQuery,
  onSearchChange,
}) => {
  const { t } = useLanguage();

  return (
    <header className="sticky top-0 z-30 w-full bg-white/90 dark:bg-ink-950/90 backdrop-blur-md border-b border-ink-100 dark:border-ink-800 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <button
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2 text-left cursor-pointer group shrink-0"
        >
          <div className="w-8 h-8 rounded-lg bg-brand-700 text-white flex items-center justify-center font-bold text-sm shadow-xs group-hover:bg-brand-800 transition-colors">
            <StoreIcon className="w-4 h-4" />
          </div>
          <div className="hidden sm:block">
            <span className="font-display font-bold text-ink-950 dark:text-white text-sm tracking-tight leading-none block">
              VitrineExpress
            </span>
            <span className="text-[10px] text-ink-500 dark:text-ink-400 font-medium leading-none">
              {t.nav.subTitle}
            </span>
          </div>
        </button>

        {currentView === 'storefront' && (
          <div className="flex-1 max-w-xs relative hidden sm:block">
            <Search className="w-3.5 h-3.5 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder={t.nav.searchPlaceholder}
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-ink-400 bg-warm-50/70 dark:bg-ink-900"
            />
          </div>
        )}

        <nav className="flex items-center gap-2">
          {/* Theme Toggle */}
          <ThemeToggle />

          {/* Language Switcher */}
          <LanguageSwitcher variant="navbar" />

          {(currentView === 'admin' || currentView === 'referrals') && (
            <>
              <button
                onClick={() => onNavigate(currentView === 'referrals' ? 'admin' : 'referrals')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-ink-200 text-ink-700 text-[11px] font-semibold hover:bg-warm-100 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {currentView === 'referrals' ? t.nav.admin : 'Codes partenaires'}
              </button>
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {t.nav.admin}
              </span>
            </>
          )}

          <button
            onClick={() => onNavigate('landing')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
              currentView === 'landing'
                ? 'bg-ink-900 dark:bg-white text-white dark:text-ink-950'
                : 'text-ink-600 dark:text-ink-300 hover:text-ink-950 dark:hover:text-white hover:bg-warm-100 dark:hover:bg-ink-800'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>{t.nav.home}</span>
          </button>

          <PWAInstallButton />

          {currentView !== 'storefront' && (
            <>
              <button
                onClick={() => onNavigate('register')}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  currentView === 'register'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Créer ma boutique</span>
              </button>

              <button
                onClick={() => onNavigate('merchant')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'merchant'
                    ? 'bg-ink-900 dark:bg-white text-white dark:text-ink-950'
                    : 'text-ink-600 dark:text-ink-300 hover:text-ink-950 dark:hover:text-white hover:bg-warm-100 dark:hover:bg-ink-800'
                }`}
              >
                <UserRound className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {currentView === 'landing' ? t.nav.login : t.nav.merchantSpace}
                </span>
                <span className="sm:hidden">
                  {currentView === 'landing' ? t.nav.login : t.nav.merchantSpace}
                </span>
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};
