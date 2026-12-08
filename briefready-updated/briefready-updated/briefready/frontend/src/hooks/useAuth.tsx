import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchAuthMeApi,
  loginApi,
  logoutApi,
  registerApi,
  setInMemoryCsrfToken,
  setOnUnauthorizedHandler,
  updateOnboardingStatusApi,
  updateProfileApi,
} from '../services/api';
import type {
  AuthStateResponse,
  FreelancerAccount,
  FreelancerProfile,
} from '../types/brief';
import { AuthContext, type ProfileUpdateInput } from './authContext';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [freelancer, setFreelancer] = useState<FreelancerAccount | null>(null);
  const [profile, setProfile] = useState<FreelancerProfile | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const applyAuthState = useCallback((state: AuthStateResponse) => {
    setFreelancer(state.freelancer);
    setProfile(state.profile);
    setSessionExpiresAt(state.sessionExpiresAt);
    setInMemoryCsrfToken(state.csrfToken);
  }, []);

  const clearAuthState = useCallback(() => {
    setFreelancer(null);
    setProfile(null);
    setSessionExpiresAt(null);
    setInMemoryCsrfToken(null);
  }, []);

  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      clearAuthState();
    });
    return () => setOnUnauthorizedHandler(null);
  }, [clearAuthState]);

  const refreshAuth = useCallback(async () => {
    try {
      const state = await fetchAuthMeApi();
      applyAuthState(state);
    } catch {
      clearAuthState();
    } finally {
      setIsAuthLoading(false);
    }
  }, [applyAuthState, clearAuthState]);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(
    async (input: { email: string; password: string; rememberMe: boolean }) => {
      const state = await loginApi(input);
      applyAuthState(state);
      return state;
    },
    [applyAuthState]
  );

  const register = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      confirmPassword: string;
      studioName?: string;
    }) => {
      const state = await registerApi(input);
      applyAuthState(state);
      return state;
    },
    [applyAuthState]
  );

  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } catch {
      // Clear local state regardless of network hiccup
    } finally {
      clearAuthState();
    }
  }, [clearAuthState]);

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput) => {
      const state = await updateProfileApi(input);
      applyAuthState(state);
      return state;
    },
    [applyAuthState]
  );

  const updateOnboardingStatus = useCallback(
    async (completed: boolean) => {
      const state = await updateOnboardingStatusApi(completed);
      applyAuthState(state);
      return state;
    },
    [applyAuthState]
  );

  return (
    <AuthContext.Provider
      value={{
        freelancer,
        profile,
        sessionExpiresAt,
        isAuthenticated: Boolean(freelancer),
        isAuthLoading,
        login,
        register,
        logout,
        refreshAuth,
        updateProfile,
        updateOnboardingStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
