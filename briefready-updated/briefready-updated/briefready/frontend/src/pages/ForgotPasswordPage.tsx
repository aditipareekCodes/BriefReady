import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { forgotPasswordApi } from '../services/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await forgotPasswordApi(trimmedEmail);
      setSubmittedMessage(
        res.message ||
          'If an account exists with this email, password reset instructions have been sent.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process password reset request.');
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
          <p className="text-[13.5px] text-[#66708f]">Account recovery for freelancers</p>
        </div>

        <Card padding="lg" className="space-y-5">
          {submittedMessage ? (
            <div className="space-y-4 text-center py-2">
              <div className="h-11 w-11 rounded-full bg-[#EAF7EE] text-[#18A957] flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-[20px] font-semibold text-[#171b3c]">Check your email</h1>
                <p className="text-[13.5px] text-[#414b70] mt-1.5">{submittedMessage}</p>
                <p className="text-[12.5px] text-[#66708f] mt-2">
                  Open the Reset Password button in your email within 20 minutes. Check your spam or promotions folder if you do not see it.
                </p>
              </div>
              <div className="flex flex-col gap-2.5 pt-1">
                <Link to="/login" className="block">
                  <Button variant="lime" size="lg" className="w-full justify-center">
                    Back to Sign in
                  </Button>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedMessage(null);
                    setError(null);
                  }}
                  className="text-[12.5px] font-medium text-[#66708f] hover:text-[#171b3c] cursor-pointer py-1"
                >
                  Send to a different email address
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-[20px] font-semibold text-[#171b3c]">Forgot your password?</h1>
                <p className="text-[13px] text-[#66708f] mt-1">
                  Enter your registered email address and we will send you a secure, single-use link to reset your password.
                </p>
              </div>

              {error && (
                <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[#A83834]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label htmlFor="forgot-email" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                    Email address
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.com"
                    className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="lime"
                  size="lg"
                  className="w-full justify-center"
                  disabled={isSubmitting}
                  leftIcon={isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                >
                  {isSubmitting ? 'Sending reset email...' : 'Send Reset Link'}
                </Button>
              </form>

              <div className="pt-3 border-t border-[#e6e9f7] text-[13px]">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-[#515a7c] hover:text-[#171b3c] font-medium"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Sign in
                </Link>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
