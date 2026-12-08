import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { resetPasswordApi } from '../services/api';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') ?? '').trim();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasToken = token.length >= 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!hasToken) {
      setError('This password reset link is invalid or incomplete. Please request a new reset email.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await resetPasswordApi({
        token,
        newPassword,
        confirmPassword,
      });
      navigate('/login', {
        replace: true,
        state: {
          resetSuccess:
            res.message || 'Your password has been updated. Sign in with your new password.',
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This password reset link is invalid or has expired.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen br-app-bg text-[#171b3c] flex flex-col justify-center px-4 py-8 sm:px-6 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#c9d2ff]/35 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-[#d7d0ff]/35 blur-3xl" />
      <div className="max-w-md w-full mx-auto space-y-6 relative z-10">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/85 bg-white/70 px-3 py-1.5 text-[13px] font-medium text-[#414b70] shadow-xs hover:bg-white hover:text-[#171b3c] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
          <Link
            to="/login"
            className="text-[13px] font-medium text-[#6258bb] hover:text-[#5148a9] hover:underline underline-offset-2"
          >
            Sign in
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#66708f]">Set a new password for your account</p>
        </div>

        <Card padding="lg" className="space-y-5">
          {!hasToken ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-3 flex items-start gap-2.5 text-[13px] text-[#A83834]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Invalid or missing reset link</div>
                  <p className="mt-0.5">
                    Please open the Reset Password link from your email, or request a new reset email below.
                  </p>
                </div>
              </div>
              <Link to="/forgot-password" className="block">
                <Button variant="lime" size="lg" className="w-full justify-center">
                  Request a New Reset Link
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-[#171b3c]">Reset your password</h1>
                <p className="text-[13px] text-[#66708f] mt-1">
                  Enter and confirm your new password below.
                </p>
              </div>

              {error && (
                <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[#A83834]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span>{error}</span>
                    <div>
                      <Link
                        to="/forgot-password"
                        className="text-[12px] font-semibold underline underline-offset-2 text-[#8C2B28]"
                      >
                        Request a new reset link
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reset-new-pw" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-new-pw"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full h-10 pl-3 pr-10 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#66708f] hover:text-[#171b3c] cursor-pointer"
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reset-confirm-pw" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      id="reset-confirm-pw"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat new password"
                      className="w-full h-10 pl-3 pr-10 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#66708f] hover:text-[#171b3c] cursor-pointer"
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="lime"
                  size="lg"
                  className="w-full justify-center"
                  disabled={isSubmitting}
                  leftIcon={isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                >
                  {isSubmitting ? 'Updating Password...' : 'Update Password'}
                </Button>
              </form>
            </>
          )}

          <div className="pt-3 border-t border-[#e6e9f7] text-[13px]">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-[#515a7c] hover:text-[#171b3c] font-medium"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign in
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
