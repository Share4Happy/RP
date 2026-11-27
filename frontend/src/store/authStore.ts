import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '../services/auth.service';

export type AuthProviderType = 's4h' | 'local';

interface AuthState {
    user: User | null;
    token: string | null;
    refreshToken: string | null;
    authProvider: AuthProviderType | null;
    isAuthenticated: boolean;
    login: (token: string, refreshToken?: string, provider?: AuthProviderType) => void;
    logout: () => void;
    setUser: (user: User) => void;
    setAuthProvider: (provider: AuthProviderType) => void;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            user: null,
            token: null,
            refreshToken: null,
            authProvider: null,
            isAuthenticated: false,
            login: (token: string, refreshToken?: string, provider: AuthProviderType = 's4h') =>
                set({ token, refreshToken: refreshToken ?? null, authProvider: provider, isAuthenticated: true }),
            logout: () => set({ token: null, refreshToken: null, user: null, authProvider: null, isAuthenticated: false }),
            setUser: (user: User) => set({ user }),
            setAuthProvider: (authProvider: AuthProviderType) => set({ authProvider }),
        }),
        {
            name: 'auth-storage',
        }
    )
);
