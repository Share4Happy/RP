import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'dark' | 'light';

interface ThemeState {
    theme: ThemeMode;
    isDark: boolean;
    toggleTheme: () => void;
    setTheme: (theme: ThemeMode) => void;
}

const applyThemeClass = (isDark: boolean) => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isDark) {
        root.classList.add('dark');
    } else {
        root.classList.remove('dark');
    }
};

export const useThemeStore = create<ThemeState>()(
    persist(
        (set, get) => ({
            theme: 'dark',
            isDark: true,
            setTheme: (theme) => {
                const isDark = theme === 'dark';
                applyThemeClass(isDark);
                set({ theme, isDark });
            },
            toggleTheme: () => {
                const newTheme = get().theme === 'dark' ? 'light' : 'dark';
                const isDark = newTheme === 'dark';
                applyThemeClass(isDark);
                set({ theme: newTheme, isDark });
            },
        }),
        {
            name: 'dms-theme-storage',
            onRehydrateStorage: () => (state) => {
                if (state) {
                    applyThemeClass(state.isDark);
                } else {
                    applyThemeClass(true);
                }
            },
        }
    )
);

