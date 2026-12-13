import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n';
import { ApiError, resetPasswordApi } from '../services/api';
import {
  NewPasswordForm,
  PasswordResetLayout,
  PasswordResetStatus,
  PasswordResetSuccess,
  type PasswordResetNotice,
} from './ForgotPasswordPage';

const RESET_TOKEN_ERRORS = new Set(['reset_token_invalid', 'reset_token_expired']);

const LINK_BUTTON_CLASS =
  'br-glass-btn inline-flex w-full items-center justify-center gap-2 h-11 px-5 rounded-lg text-[14px] font-semibold text-white border border-white/25 bg-[#1A1919] hover:bg-[#1A1919] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1919] focus-visible:ring-offset-2';

/**
 * Legacy page for older emailed links: /reset-password?token=...
 * New resets use the email-code flow on /forgot-password.
 */
export function ResetPasswordPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  // Capture the token once, then keep it in memory only.
  const [token, setToken] = useState(() => (searchParams.get('token') ?? '').trim());
  const [notice, setNotice] = useState<PasswordResetNotice | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tokenFailed, setTokenFailed] = useState(false);
  const [done, setDone] = useState(false);

  // Remove the token from the address bar so it does not linger in history or referrers.
  useEffect(() => {
    if (searchParams.has('token')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const hasToken = token.length >= 10 && !tokenFailed;

  const handleSubmit = async (newPassword: string, confirmPassword: string) => {
    if (isSubmitting || !hasToken) return;
    setNotice(null);
    setIsSubmitting(true);
    try {
      await resetPasswordApi({ token, newPassword, confirmPassword });
      setToken('');
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && RESET_TOKEN_ERRORS.has(err.code)) {
        setToken('');
        setTokenFailed(true);
      }
      setNotice(
        err instanceof ApiError
          ? { tone: 'error', text: err.message }
          : { tone: 'error', key: 'common.somethingWentWrong' }
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestCodeLink = (
    <Link to="/forgot-password" className={LINK_BUTTON_CLASS}>
      <RotateCcw className="h-4 w-4" aria-hidden="true" />
      <span>{t('passwordReset.requestCode')}</span>
    </Link>
  );

  let body: ReactNode;
  if (done) {
    body = <PasswordResetSuccess />;
  } else if (tokenFailed) {
    // The server rejected the link (used or expired): explain and offer the code flow.
    body = requestCodeLink;
  } else if (!hasToken) {
    body = (
      <div className="space-y-4">
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-3 flex items-start gap-2.5 text-[13px] text-[#A83834]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h1 className="font-semibold">{t('passwordReset.linkMissingTitle')}</h1>
            <p className="mt-0.5">{t('passwordReset.linkMissingBody')}</p>
          </div>
        </div>
        {requestCodeLink}
      </div>
    );
  } else {
    body = (
      <NewPasswordForm
        isSubmitting={isSubmitting}
        onSubmit={(newPassword, confirmPassword) => void handleSubmit(newPassword, confirmPassword)}
        onInvalid={(key) => setNotice({ tone: 'error', key })}
      />
    );
  }

  const showFormHeading = !done && (hasToken || tokenFailed);

  return (
    <PasswordResetLayout subtitle={t('passwordReset.linkSubtitle')}>
      {showFormHeading && (
        <div>
          <h1 className="text-[20px] font-semibold text-[#0C0A08]">{t('passwordReset.linkTitle')}</h1>
          {hasToken && <p className="text-[13px] text-[#6D6C6B] mt-1">{t('passwordReset.linkDescription')}</p>}
        </div>
      )}
      <PasswordResetStatus notice={notice} />
      {body}
    </PasswordResetLayout>
  );
}
