import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useThemeStore } from '../../store/themeStore';

export const ThemeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
    const { isDark, toggleTheme } = useThemeStore();

    return (
        <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className={`p-2 rounded-lg transition-all duration-150 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shadow-xs active:scale-95 ${className}`}
        >
            {isDark ? (
                <Sun className="w-4 h-4 text-zinc-200 transition-transform duration-200" />
            ) : (
                <Moon className="w-4 h-4 text-zinc-800 transition-transform duration-200" />
            )}
        </button>
    );
};

