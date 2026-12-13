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
    <div className="min-h-screen br-app-bg text-[#0C0A08] flex flex-col justify-between px-4 py-8 sm:px-6 relative overflow-hidden">
      <div className="max-w-md w-full mx-auto my-auto space-y-6 relative z-10">
        <div className="flex justify-end">
          <LanguageSwitcher />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E2DF] bg-white px-3 py-1.5 text-[13px] font-medium text-[#4B4947] shadow-xs hover:bg-white hover:text-[#0C0A08] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('auth.backToHome')}</span>
          </Link>
          <Link
            to="/register"
            className="text-[13px] font-medium text-[#0C0A08] hover:text-[#0C0A08] hover:underline underline-offset-2"
          >
            {t('auth.createAccount')}
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#6D6C6B]">
            {t('auth.loginSubtitle')}
          </p>
        </div>

        <Card padding="lg" className="space-y-5">
          <div>
            <h1 className="text-[20px] font-semibold text-[#0C0A08]">{t('auth.welcomeBack')}</h1>
            <p className="text-[13px] text-[#6D6C6B] mt-0.5">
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
              <label htmlFor="login-email" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('auth.emailAddress')}
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com" // i18n-ignore -- example address
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] placeholder:text-[#8E8C8A] focus:outline-none focus:bg-white focus:border-[#1A1919] transition-colors"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="login-password" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-0">
                  {t('auth.password')}
                </label>
                <Link
                  to="/forgot-password"
                  className="text-[12px] font-medium text-[#0C0A08] hover:text-[#0C0A08] underline underline-offset-2"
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
                  className="w-full h-10 pl-3 pr-10 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] placeholder:text-[#8E8C8A] focus:outline-none focus:bg-white focus:border-[#1A1919] transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6D6C6B] hover:text-[#0C0A08] cursor-pointer"
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[13px] text-[#4B4947] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded accent-[#1A1919] cursor-pointer"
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

          <div className="pt-3 border-t border-[#E5E2DF] text-center text-[13px] text-[#6D6C6B]">
            {t('auth.newToBriefReady')}{' '}
            <Link
              to="/register"
              className="font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline underline-offset-2"
            >
              {t('auth.createFreelancerAccount')}
            </Link>
          </div>
        </Card>

        <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#6D6C6B]">
          <Lock className="h-3.5 w-3.5 text-[#0C0A08]" />
          <span>{t('auth.loginPrivacyNote')}</span>
        </div>
      </div>
    </div>
  );
}
