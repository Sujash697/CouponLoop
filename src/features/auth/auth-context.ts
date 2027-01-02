import { createContext } from 'react';
import type { Session, User } from '@supabase/supabase-js';

export interface Profile {
  id: string;
  name: string | null;
  role: 'user' | 'admin';
  coin_balance: number;
  is_blocked: boolean;
}

export interface SignOutOptions {
  redirectTo?: string;
}

export interface AuthState {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<{ error?: string }>;
  signOut: (options?: SignOutOptions) => Promise<void>;
}

export const AuthContext = createContext<AuthState | undefined>(undefined);
