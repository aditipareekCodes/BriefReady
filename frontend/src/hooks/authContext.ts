import { createContext, useContext } from 'react';
import type {
  AuthStateResponse,
  FreelancerAccount,
  FreelancerProfile,
} from '../types/brief';

export interface ProfileUpdateInput {
  fullName: string;
  photoUrl?: string | null;
  professionalTitle: string;
  bio: string;
  skills: string[];
  studioName: string;
  portfolioUrl?: string | null;
  contactInfo?: string | null;
  preferredAnalysisMode: 'auto' | 'demo' | 'gemini';
  strictEvidenceCheck: boolean;
}

export interface AuthContextValue {
  freelancer: FreelancerAccount | null;
  profile: FreelancerProfile | null;
  sessionExpiresAt: string | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  login: (input: { email: string; password: string; rememberMe: boolean }) => Promise<AuthStateResponse>;
  register: (input: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    studioName?: string;
  }) => Promise<AuthStateResponse>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
  updateProfile: (input: ProfileUpdateInput) => Promise<AuthStateResponse>;
  updateOnboardingStatus: (completed: boolean) => Promise<AuthStateResponse>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
