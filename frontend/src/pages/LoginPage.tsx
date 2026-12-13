import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { useAuth } from '../hooks/authContext';
import { useI18n } from '../i18n';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, isAuthLoading, login } = useAuth();
  const { t } = useI18n();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAuthLoading && isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  const fromPath =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/app';
  const resetSuccessMessage =
    (location.state as { resetSuccess?: string } | null)?.resetSuccess || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError(t('auth.loginMissingFields'));
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: email.trim(),
        password,
        rememberMe,
      });
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.loginFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen br-app-bg text-[#171b3c] flex flex-col justify-between px-4 py-8 sm:px-6 relative overflow-hidden">
      <div className="br-hero-orb br-orb-one opacity-70" />
      <div className="br-hero-orb br-orb-two opacity-70" />
      <div className="max-w-md w-full mx-auto my-auto space-y-6 relative z-10">
        <div className="flex justify-end">
          <LanguageSwitcher />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/"
            className="br-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d5daf0] bg-white/75 px-3 py-1.5 text-[13px] font-medium text-[#303653] shadow-xs hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('auth.backToHome')}</span>
          </Link>
          <Link
            to="/register"
            className="text-[13px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline underline-offset-2 transition-colors"
          >
            {t('auth.createAccount')}
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#66708f]">
            {t('auth.loginSubtitle')}
          </p>
        </div>

        <Card padding="lg" className="space-y-5">
          <div>
            <h1 className="text-[20px] font-semibold text-[#171b3c]">{t('auth.welcomeBack')}</h1>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              {t('auth.loginDescription')}
            </p>
          </div>

          {resetSuccessMessage && (
            <div className="rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-[#117A40]">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{resetSuccessMessage}</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-[#A83834]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('auth.emailAddress')}
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com" // i18n-ignore -- example address
                className="w-full h-10 px-3 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="login-password" className="block text-[12.5px] font-semibold text-[#171b3c] mb-0">
                  {t('auth.password')}
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[12px] font-medium text-[#5148a9] hover:text-[#7769d8] underline underline-offset-2 transition-colors"
                >
                  {t('auth.forgotPassword')}
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('auth.passwordPlaceholder')}
                  className="w-full h-10 pl-3 pr-10 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#66708f] hover:text-[#171b3c] cursor-pointer transition-colors"
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[13px] text-[#303653] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded accent-[#7769d8] cursor-pointer"
              />
              <span>{t('auth.rememberMe')}</span>
            </label>

            <Button
              type="submit"
              variant="lime"
              size="lg"
              className="w-full justify-center"
              disabled={isSubmitting}
              rightIcon={
                isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )
              }
            >
              {isSubmitting ? t('auth.signingIn') : t('auth.signIn')}
            </Button>
          </form>

          <div className="pt-3 border-t border-[#e6e9f7] text-center text-[13px] text-[#66708f]">
            {t('auth.newToBriefReady')}{' '}
            <Link
              to="/register"
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline underline-offset-2 transition-colors"
            >
              {t('auth.createFreelancerAccount')}
            </Link>
          </div>
        </Card>

        <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#66708f]">
          <Lock className="h-3.5 w-3.5 text-[#7769d8]" />
          <span>{t('auth.loginPrivacyNote')}</span>
        </div>
      </div>
    </div>
  );
}
