import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  Info,
  KeyRound,
  Loader2,
  Mail,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { useI18n, type TranslationKey } from '../i18n';
import { ApiError, forgotPasswordApi, resetPasswordApi, verifyResetOtpApi } from '../services/api';

/* ------------------------------------------------------------------------------------------------
 * Shared building blocks (also used by ResetPasswordPage for legacy emailed links).
 * ---------------------------------------------------------------------------------------------- */

/** A status/error line. Either a translation key (re-rendered on language change) or ready text. */
export type PasswordResetNotice =
  | { tone: 'error' | 'info'; key: TranslationKey; values?: Record<string, string | number> }
  | { tone: 'error' | 'info'; text: string };

const INPUT_CLASS =
  'w-full h-10 px-3 rounded-xl bg-white/80 focus:bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus-visible:ring-2 focus-visible:ring-[#7769d8]/30 transition-all aria-[invalid=true]:border-[#D9534F]';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8] focus-visible:ring-offset-2';

const TEXT_BUTTON_CLASS = `rounded-md text-[12.5px] font-medium text-[#5148a9] hover:text-[#7769d8] hover:underline underline-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:text-[#8a91aa] disabled:no-underline ${FOCUS_RING}`;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_LENGTH = 6;
const REDIRECT_DELAY_MS = 3000;
/** OTP errors after which the current code is dead and the user must request a new one. */
const CODE_DEAD_ERRORS = new Set(['otp_attempts_exceeded', 'otp_expired', 'otp_not_found']);
const RESET_TOKEN_ERRORS = new Set(['reset_token_invalid', 'reset_token_expired']);

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface PasswordResetLayoutProps {
  subtitle: string;
  children: React.ReactNode;
}

/** Page chrome matching LoginPage / RegisterPage: language switcher, top links, logo, card. */
export function PasswordResetLayout({ subtitle, children }: PasswordResetLayoutProps) {
  const { t } = useI18n();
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
            className={`br-glass-btn inline-flex items-center gap-1.5 rounded-xl border border-[#d5daf0] bg-white/75 px-3 py-1.5 text-[13px] font-medium text-[#303653] shadow-xs hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c] ${FOCUS_RING}`}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('auth.backToHome')}</span>
          </Link>
          <Link
            to="/login"
            className={`rounded-md text-[13px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline underline-offset-2 ${FOCUS_RING}`}
          >
            {t('auth.signIn')}
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className={`rounded-lg hover:opacity-90 transition-opacity ${FOCUS_RING}`}>
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#66708f]">{subtitle}</p>
        </div>

        <Card padding="lg" className="space-y-5">
          {children}
          <div className="pt-3 border-t border-[#e6e9f7] text-[13px]">
            <Link
              to="/login"
              className={`inline-flex items-center gap-1.5 rounded-md text-[#5148a9] hover:text-[#7769d8] font-medium ${FOCUS_RING}`}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t('passwordReset.backToSignIn')}
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}

/** Always-mounted polite live region so screen readers announce status and error changes. */
export function PasswordResetStatus({ notice }: { notice: PasswordResetNotice | null }) {
  const { t } = useI18n();
  const text = notice ? ('key' in notice ? t(notice.key, notice.values) : notice.text) : '';
  return (
    <div aria-live="polite" aria-atomic="true">
      {notice &&
        (notice.tone === 'error' ? (
          <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-[#A83834]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{text}</span>
          </div>
        ) : (
          <div className="rounded-lg bg-[#EEF0FF] border border-[#D6D9F7] px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-[#3f468a]">
            <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{text}</span>
          </div>
        ))}
    </div>
  );
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  invalid: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  describedBy?: string;
}

function PasswordField({ id, label, value, onChange, placeholder, invalid, inputRef, describedBy }: PasswordFieldProps) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          minLength={8}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={`${INPUT_CLASS} pr-10`}
          required
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#66708f] hover:text-[#171b3c] cursor-pointer ${FOCUS_RING}`}
          aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
          aria-pressed={visible}
          aria-controls={id}
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

interface NewPasswordFormProps {
  isSubmitting: boolean;
  /** Called only after client-side checks pass (min 8 chars, both fields match). */
  onSubmit: (newPassword: string, confirmPassword: string) => void;
  /** Called with the translation key of a client-side validation problem. */
  onInvalid: (key: TranslationKey) => void;
}

/** New + confirm password fields. Values live only in this component's memory. */
export function NewPasswordForm({ isSubmitting, onSubmit, onInvalid }: NewPasswordFormProps) {
  const { t } = useI18n();
  const baseId = useId();
  const newId = `${baseId}-new`;
  const confirmId = `${baseId}-confirm`;
  const noteId = `${baseId}-note`;
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [invalidField, setInvalidField] = useState<'new' | 'confirm' | null>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    newRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (newPassword.length < 8) {
      setInvalidField('new');
      onInvalid('auth.passwordTooShort');
      newRef.current?.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      setInvalidField('confirm');
      onInvalid('auth.passwordMismatch');
      confirmRef.current?.focus();
      return;
    }
    setInvalidField(null);
    onSubmit(newPassword, confirmPassword);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <PasswordField
        id={newId}
        label={t('passwordReset.newPassword')}
        value={newPassword}
        onChange={(v) => {
          setNewPassword(v);
          if (invalidField === 'new') setInvalidField(null);
        }}
        placeholder={t('auth.passwordMinPlaceholder')}
        invalid={invalidField === 'new'}
        inputRef={newRef}
        describedBy={noteId}
      />
      <PasswordField
        id={confirmId}
        label={t('passwordReset.confirmNewPassword')}
        value={confirmPassword}
        onChange={(v) => {
          setConfirmPassword(v);
          if (invalidField === 'confirm') setInvalidField(null);
        }}
        placeholder={t('passwordReset.confirmNewPasswordPlaceholder')}
        invalid={invalidField === 'confirm'}
        inputRef={confirmRef}
      />

      <p id={noteId} className="flex items-start gap-2 text-[12px] text-[#66708f]">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#7769d8]" aria-hidden="true" />
        <span>{t('passwordReset.signOutEverywhereNote')}</span>
      </p>

      <Button
        type="submit"
        variant="lime"
        size="lg"
        className={`w-full justify-center ${FOCUS_RING}`}
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        leftIcon={
          isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          )
        }
      >
        {isSubmitting ? t('passwordReset.updatingPassword') : t('passwordReset.updatePassword')}
      </Button>
    </form>
  );
}

/** Final screen: success message, "Go to sign in" button and an automatic redirect after ~3 s. */
export function PasswordResetSuccess() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // LoginPage already renders `resetSuccess` as a green notice; `passwordReset` is a plain flag.
  const loginNotice = t('passwordReset.loginNotice');

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      navigate('/login', { replace: true, state: { passwordReset: true, resetSuccess: loginNotice } });
    }, REDIRECT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [navigate, loginNotice]);

  return (
    <div className="space-y-4 text-center py-2">
      <div className="h-11 w-11 rounded-full bg-[#EAF7EE] text-[#18A957] flex items-center justify-center mx-auto">
        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
      </div>
      <div>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-[20px] font-semibold text-[#171b3c] rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]"
        >
          {t('passwordReset.successTitle')}
        </h1>
        <p className="text-[13.5px] text-[#303653] mt-1.5">{t('passwordReset.successBody')}</p>
        <p className="text-[12.5px] text-[#66708f] mt-2 inline-flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>{t('passwordReset.redirecting')}</span>
        </p>
      </div>
      <Button
        type="button"
        variant="lime"
        size="lg"
        className={`w-full justify-center ${FOCUS_RING}`}
        onClick={() =>
          navigate('/login', { replace: true, state: { passwordReset: true, resetSuccess: loginNotice } })
        }
      >
        {t('passwordReset.goToLogin')}
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Forgot password: email -> 6-digit code -> new password -> success
 * ---------------------------------------------------------------------------------------------- */

type Step = 'email' | 'code' | 'password' | 'success';
type BusyAction = 'send' | 'resend' | 'verify' | 'reset';

const STEP_NUMBER: Record<Exclude<Step, 'success'>, number> = { email: 1, code: 2, password: 3 };

function errorNotice(err: unknown): PasswordResetNotice {
  // ApiError messages are already translated into the active language from the error code.
  return err instanceof ApiError
    ? { tone: 'error', text: err.message }
    : { tone: 'error', key: 'common.somethingWentWrong' };
}

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const ids = useId();
  const emailId = `${ids}-email`;
  const codeId = `${ids}-code`;
  const codeHintId = `${ids}-code-hint`;

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [sentToEmail, setSentToEmail] = useState('');
  const [otp, setOtp] = useState('');
  // The reset token is kept in memory only (never in the URL or storage).
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resendDeadline, setResendDeadline] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [otpExpiresInSeconds, setOtpExpiresInSeconds] = useState(600);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [codeDead, setCodeDead] = useState(false);
  const [tokenFailed, setTokenFailed] = useState(false);
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [notice, setNotice] = useState<PasswordResetNotice | null>(null);
  const [busy, setBusy] = useState<BusyAction | null>(null);

  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const resendRef = useRef<HTMLButtonElement>(null);
  // Focus requests are applied after the next render, once inputs are mounted / re-enabled.
  const pendingFocus = useRef<'email' | 'code' | 'resend' | null>(null);

  const resendRemaining = Math.max(0, Math.ceil((resendDeadline - now) / 1000));
  const expiresInMinutes = Math.max(1, Math.round(otpExpiresInSeconds / 60));

  // Tick once per second while the resend cooldown is running.
  useEffect(() => {
    if (resendDeadline <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendDeadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendDeadline]);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    const el = target === 'email' ? emailRef.current : target === 'code' ? codeRef.current : resendRef.current;
    pendingFocus.current = null;
    if (el && !el.disabled) el.focus();
  });

  const requestCode = async (mode: 'send' | 'resend') => {
    if (busy) return;
    const target = mode === 'send' ? email.trim() : sentToEmail;
    if (mode === 'send' && !EMAIL_PATTERN.test(target)) {
      setEmailInvalid(true);
      setNotice({ tone: 'error', key: 'auth.emailInvalid' });
      pendingFocus.current = 'email';
      emailRef.current?.focus();
      return;
    }

    setEmailInvalid(false);
    setNotice(null);
    setBusy(mode);
    try {
      const res = await forgotPasswordApi(target);
      const current = Date.now();
      setNow(current);
      setResendDeadline(current + Math.max(0, res.resendAvailableInSeconds || 0) * 1000);
      setOtpExpiresInSeconds(res.otpExpiresInSeconds > 0 ? res.otpExpiresInSeconds : 600);
      setDevOtpPreview(res.devOtpPreview ? res.devOtpPreview : null);
      setSentToEmail(target);
      setOtp('');
      setCodeDead(false);
      setCodeInvalid(false);
      if (mode === 'resend') {
        setNotice({ tone: 'info', key: 'passwordReset.codeResent', values: { email: target } });
      }
      pendingFocus.current = 'code';
      setStep('code');
    } catch (err) {
      setNotice(errorNotice(err));
      pendingFocus.current = mode === 'send' ? 'email' : 'resend';
    } finally {
      setBusy(null);
    }
  };

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void requestCode('send');
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || codeDead) return;
    if (otp.length !== OTP_LENGTH) {
      setCodeInvalid(true);
      setNotice({ tone: 'error', key: 'passwordReset.codeIncomplete' });
      pendingFocus.current = 'code';
      codeRef.current?.focus();
      return;
    }

    setNotice(null);
    setBusy('verify');
    try {
      const res = await verifyResetOtpApi(sentToEmail, otp);
      setOtp('');
      setDevOtpPreview(null);
      setCodeInvalid(false);
      setTokenFailed(false);
      setResetToken(res.resetToken);
      setStep('password');
    } catch (err) {
      setNotice(errorNotice(err));
      setCodeInvalid(true);
      if (err instanceof ApiError && CODE_DEAD_ERRORS.has(err.code)) {
        // The server will not accept this code any more: unlock "Resend" immediately.
        setCodeDead(true);
        setOtp('');
        setResendDeadline(0);
        pendingFocus.current = 'resend';
      } else {
        pendingFocus.current = 'code';
        codeRef.current?.select();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleResetPassword = async (newPassword: string, confirmPassword: string) => {
    if (busy) return;
    if (!resetToken) {
      setTokenFailed(true);
      setNotice({ tone: 'error', key: 'errors.reset_token_invalid' });
      return;
    }
    setNotice(null);
    setBusy('reset');
    try {
      await resetPasswordApi({ token: resetToken, newPassword, confirmPassword });
      setResetToken(null);
      setStep('success');
    } catch (err) {
      if (err instanceof ApiError && RESET_TOKEN_ERRORS.has(err.code)) {
        setResetToken(null);
        setTokenFailed(true);
      }
      setNotice(errorNotice(err));
    } finally {
      setBusy(null);
    }
  };

  const backToEmailStep = () => {
    pendingFocus.current = 'email';
    setStep('email');
    setNotice(null);
    setOtp('');
    setDevOtpPreview(null);
    setCodeDead(false);
    setCodeInvalid(false);
    setResetToken(null);
    setTokenFailed(false);
  };

  const handleOtpChange = (value: string) => {
    setOtp(value.replace(/\D/g, '').slice(0, OTP_LENGTH));
    if (codeInvalid) setCodeInvalid(false);
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    // Accept codes pasted with spaces or dashes ("123 456") despite maxLength.
    e.preventDefault();
    handleOtpChange(e.clipboardData.getData('text'));
  };

  const stepLabel =
    step === 'success'
      ? null
      : t('passwordReset.stepProgress', { current: STEP_NUMBER[step], total: 3 });

  return (
    <PasswordResetLayout subtitle={t('passwordReset.pageSubtitle')}>
      {stepLabel && (
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#66708f] mb-2">{stepLabel}</p>
      )}

      {step === 'email' && (
        <div>
          <h1 className="text-[20px] font-semibold text-[#171b3c]">{t('passwordReset.emailTitle')}</h1>
          <p className="text-[13px] text-[#66708f] mt-1">{t('passwordReset.emailDescription')}</p>
        </div>
      )}

      {step === 'code' && (
        <div>
          <h1 className="text-[20px] font-semibold text-[#171b3c]">{t('passwordReset.codeTitle')}</h1>
          <p className="text-[13px] text-[#303653] mt-1 break-words">
            {t('passwordReset.codeSentTo', { email: sentToEmail })}
          </p>
          <p className="text-[12.5px] text-[#66708f] mt-1.5">{t('passwordReset.codeDeliveryHint')}</p>
        </div>
      )}

      {step === 'password' && (
        <div>
          <h1 className="text-[20px] font-semibold text-[#171b3c]">{t('passwordReset.passwordTitle')}</h1>
          <p className="text-[13px] text-[#66708f] mt-1">{t('passwordReset.passwordDescription')}</p>
        </div>
      )}

      <PasswordResetStatus notice={notice} />

      {step === 'email' && (
        <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor={emailId} className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
              {t('auth.emailAddress')}
            </label>
            <input
              ref={emailRef}
              id={emailId}
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailInvalid) setEmailInvalid(false);
              }}
              placeholder="you@studio.com" // i18n-ignore -- example address
              aria-invalid={emailInvalid}
              className={INPUT_CLASS}
              required
            />
          </div>

          <Button
            type="submit"
            variant="lime"
            size="lg"
            className={`w-full justify-center ${FOCUS_RING}`}
            disabled={busy !== null}
            aria-busy={busy === 'send'}
            leftIcon={
              busy === 'send' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Mail className="h-4 w-4" aria-hidden="true" />
              )
            }
          >
            {busy === 'send' ? t('passwordReset.sendingCode') : t('passwordReset.sendCode')}
          </Button>
        </form>
      )}

      {step === 'code' && (
        <>
          {devOtpPreview && (
            <div
              role="note"
              className="rounded-lg bg-[#FFF6E5] border border-[#F3D08A] px-3.5 py-2.5 text-[12.5px] text-[#8A5A00]"
            >
              <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wide text-[11.5px]">
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('passwordReset.devOtpTitle')}</span>
              </div>
              <p className="mt-1">{t('passwordReset.devOtpBody')}</p>
              <p className="mt-1 font-mono text-[18px] font-semibold tracking-[0.3em] text-[#5c3d00]">{devOtpPreview}</p>
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-4" noValidate>
            <div>
              <label htmlFor={codeId} className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('passwordReset.codeLabel')}
              </label>
              <input
                ref={codeRef}
                id={codeId}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={OTP_LENGTH}
                value={otp}
                onChange={(e) => handleOtpChange(e.target.value)}
                onPaste={handleOtpPaste}
                disabled={codeDead}
                aria-invalid={codeInvalid}
                aria-describedby={codeHintId}
                spellCheck={false}
                className={`${INPUT_CLASS} h-12 text-center font-mono text-[22px] tracking-[0.5em] disabled:opacity-60`}
                required
              />
              <p id={codeHintId} className="mt-1.5 text-[12px] text-[#66708f]">
                {t('passwordReset.codeInputHint')} {t('passwordReset.codeExpiresIn', { minutes: expiresInMinutes })}
              </p>
            </div>

            {codeDead && (
              <p className="flex items-start gap-2 rounded-lg bg-[#FFF6E5] border border-[#F3D08A] px-3.5 py-2.5 text-[12.5px] text-[#8A5A00]">
                <RotateCcw className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t('passwordReset.requestNewCode')}</span>
              </p>
            )}

            <Button
              type="submit"
              variant="lime"
              size="lg"
              className={`w-full justify-center ${FOCUS_RING}`}
              disabled={busy !== null || codeDead}
              aria-busy={busy === 'verify'}
              leftIcon={
                busy === 'verify' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )
              }
            >
              {busy === 'verify' ? t('passwordReset.verifyingCode') : t('passwordReset.verifyCode')}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              ref={resendRef}
              type="button"
              onClick={() => void requestCode('resend')}
              disabled={busy !== null || resendRemaining > 0}
              aria-busy={busy === 'resend'}
              className={`inline-flex items-center gap-1.5 ${TEXT_BUTTON_CLASS}`}
            >
              {busy === 'resend' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {busy === 'resend'
                  ? t('passwordReset.resendingCode')
                  : resendRemaining > 0
                    ? t('passwordReset.resendIn', { time: formatCountdown(resendRemaining) })
                    : t('passwordReset.resendCode')}
              </span>
            </button>
            <button type="button" onClick={backToEmailStep} disabled={busy !== null} className={TEXT_BUTTON_CLASS}>
              {t('passwordReset.useDifferentEmail')}
            </button>
          </div>
        </>
      )}

      {step === 'password' &&
        (tokenFailed ? (
          <Button
            type="button"
            variant="lime"
            size="lg"
            className={`w-full justify-center ${FOCUS_RING}`}
            onClick={backToEmailStep}
            leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
          >
            {t('passwordReset.startOver')}
          </Button>
        ) : (
          <NewPasswordForm
            isSubmitting={busy === 'reset'}
            onSubmit={(newPassword, confirmPassword) => void handleResetPassword(newPassword, confirmPassword)}
            onInvalid={(key) => setNotice({ tone: 'error', key })}
          />
        ))}

      {step === 'success' && <PasswordResetSuccess />}
    </PasswordResetLayout>
  );
}
