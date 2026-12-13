import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { useAuth } from '../hooks/authContext';
import { useI18n } from '../i18n';

export function RegisterPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isAuthLoading, register } = useAuth();
  const { t } = useI18n();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [studioName, setStudioName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAuthLoading && isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError(t('auth.nameRequired'));
      return;
    }
    if (!email.trim().includes('@')) {
      setError(t('auth.emailInvalid'));
      return;
    }
    if (password.length < 8) {
      setError(t('auth.passwordTooShort'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('auth.passwordMismatch'));
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        studioName: studioName.trim(),
      });
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.registerFailed'));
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
            to="/"
            className="text-[13px] font-medium text-[#0C0A08] hover:text-[#0C0A08] hover:underline underline-offset-2"
          >
            {t('auth.exploreBriefReady')}
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#6D6C6B]">
            {t('auth.registerSubtitle')}
          </p>
        </div>

        <Card padding="lg" className="space-y-5">
          <div>
            <h1 className="text-[20px] font-semibold text-[#0C0A08]">{t('auth.createAccount')}</h1>
            <p className="text-[13px] text-[#6D6C6B] mt-0.5">
              {t('auth.registerDescription')}
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-[#A83834]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="reg-name" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('auth.fullName')}
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jordan Patel" // i18n-ignore -- sample name
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] placeholder:text-[#8E8C8A] focus:outline-none focus:bg-white focus:border-[#1A1919] transition-colors"
                required
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('auth.workEmail')}
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@northstar.studio" // i18n-ignore -- example address
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] placeholder:text-[#8E8C8A] focus:outline-none focus:bg-white focus:border-[#1A1919] transition-colors"
                required
              />
            </div>

            <div>
              <label htmlFor="reg-studio" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('auth.studioName')} <span className="font-normal text-[#6D6C6B]">{t('auth.optionalSuffix')}</span>
              </label>
              <input
                id="reg-studio"
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="Northstar Product Studio" // i18n-ignore -- sample studio name
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] placeholder:text-[#8E8C8A] focus:outline-none focus:bg-white focus:border-[#1A1919] transition-colors"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('auth.password')}
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('auth.passwordMinPlaceholder')}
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

            <div>
              <label htmlFor="reg-confirm" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('auth.confirmPassword')}
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('auth.confirmPasswordPlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] placeholder:text-[#8E8C8A] focus:outline-none focus:bg-white focus:border-[#1A1919] transition-colors"
                required
              />
            </div>

            <Button
              type="submit"
              variant="lime"
              size="lg"
              className="w-full justify-center mt-1"
              disabled={isSubmitting}
              rightIcon={
                isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )
              }
            >
              {isSubmitting ? t('auth.creatingWorkspace') : t('auth.createWorkspace')}
            </Button>
          </form>

          <div className="pt-3 border-t border-[#E5E2DF] text-center text-[13px] text-[#6D6C6B]">
            {t('auth.alreadyHaveAccount')}{' '}
            <Link
              to="/login"
              className="font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline underline-offset-2"
            >
              {t('auth.signIn')}
            </Link>
          </div>
        </Card>

        <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#6D6C6B]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#0C0A08]" />
          <span>{t('auth.registerPrivacyNote')}</span>
        </div>
      </div>
    </div>
  );
}
