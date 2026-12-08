import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../hooks/authContext';

export function RegisterPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isAuthLoading, register } = useAuth();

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
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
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
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen br-app-bg text-[#171b3c] flex flex-col justify-between px-4 py-8 sm:px-6 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#c9d2ff]/35 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-[#d7d0ff]/35 blur-3xl" />
      <div className="max-w-md w-full mx-auto my-auto space-y-6 relative z-10">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/85 bg-white/70 px-3 py-1.5 text-[13px] font-medium text-[#414b70] shadow-xs hover:bg-white hover:text-[#171b3c] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Home</span>
          </Link>
          <Link
            to="/"
            className="text-[13px] font-medium text-[#6258bb] hover:text-[#5148a9] hover:underline underline-offset-2"
          >
            Explore BriefReady
          </Link>
        </div>

        <div className="flex flex-col items-center text-center space-y-2">
          <Link to="/" className="hover:opacity-90 transition-opacity">
            <BrandLogo size="md" />
          </Link>
          <p className="text-[13.5px] text-[#66708f]">
            Create your private freelancer workspace on BriefReady
          </p>
        </div>

        <Card padding="lg" className="space-y-5">
          <div>
            <h1 className="text-[20px] font-semibold text-[#171b3c]">Create account</h1>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              Clients never need an account — they verify via one-time invitation links you send.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-3.5 py-2.5 flex items-start gap-2.5 text-[13px] text-[#A83834]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="reg-name" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                Full name
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jordan Patel"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
                required
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                Work email
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@northstar.studio"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
                required
              />
            </div>

            <div>
              <label htmlFor="reg-studio" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                Studio or agency name <span className="font-normal text-[#66708f]">(optional)</span>
              </label>
              <input
                id="reg-studio"
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="Northstar Product Studio"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full h-10 pl-3 pr-10 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#66708f] hover:text-[#171b3c] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                Confirm password
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] transition-colors"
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
              {isSubmitting ? 'Creating workspace...' : 'Create workspace'}
            </Button>
          </form>

          <div className="pt-3 border-t border-[#e6e9f7] text-center text-[13px] text-[#66708f]">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-semibold text-[#6258bb] hover:text-[#5148a9] hover:underline underline-offset-2"
            >
              Sign in
            </Link>
          </div>
        </Card>

        <div className="flex items-center justify-center gap-1.5 text-[12px] text-[#66708f]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#7769d8]" />
          <span>Private freelancer workspace · Your projects and client notes stay protected</span>
        </div>
      </div>
    </div>
  );
}
