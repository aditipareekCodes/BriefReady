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
            to="/"
            className="text-[13px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline underline-offset-2 transition-colors"
          >
            {t('auth.exploreBriefReady')}
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#66708f]">
            {t('auth.registerSubtitle')}
          </p>
        </div>

        <Card padding="lg" className="space-y-5">
          <div>
            <h1 className="text-[20px] font-semibold text-[#171b3c]">{t('auth.createAccount')}</h1>
            <p className="text-[13px] text-[#66708f] mt-0.5">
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
              <label htmlFor="reg-name" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('auth.fullName')}
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jordan Patel" // i18n-ignore -- sample name
                className="w-full h-10 px-3 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
                required
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('auth.workEmail')}
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@northstar.studio" // i18n-ignore -- example address
                className="w-full h-10 px-3 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
                required
              />
            </div>

            <div>
              <label htmlFor="reg-studio" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('auth.studioName')} <span className="font-normal text-[#66708f]">{t('auth.optionalSuffix')}</span>
              </label>
              <input
                id="reg-studio"
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="Northstar Product Studio" // i18n-ignore -- sample studio name
                className="w-full h-10 px-3 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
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

            <div>
              <label htmlFor="reg-confirm" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('auth.confirmPassword')}
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('auth.confirmPasswordPlaceholder')}
                className="w-full h-10 px-3 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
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

          <div className="pt-3 border-t border-[#e6e9f7] text-center text-[13px] text-[#66708f]">
            {t('auth.alreadyHaveAccount')}{' '}
            <Link
              to="/login"
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline underline-offset-2 transition-colors"
            >
              {t('auth.signIn')}
            </Link>
          </div>
        </Card>

        <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#66708f]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#7769d8]" />
          <span>{t('auth.registerPrivacyNote')}</span>
        </div>
      </div>
    </div>
  );
}
