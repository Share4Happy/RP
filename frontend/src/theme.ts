import type { ThemeConfig } from 'antd';

export const theme: ThemeConfig = {
    token: {
        colorPrimary: '#6366f1', // Indigo-500
        colorSuccess: '#10b981',
        colorWarning: '#f59e0b',
        colorError: '#ef4444',
        colorInfo: '#3b82f6',

        borderRadius: 8,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",

        // Layout
        colorBgLayout: '#f0f2f5',
        colorBgContainer: '#ffffff',
    },
    components: {
        Layout: {
            siderBg: '#0f172a', // Slate-900
            triggerBg: '#1e293b',
        },
        Menu: {
            darkItemBg: '#0f172a',
            darkItemSelectedBg: '#6366f1',
        },
        Card: {
            boxShadowTertiary: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
        }
    }
};
