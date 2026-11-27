import React from 'react'
import ReactDOM from 'react-dom/client'
import { ConfigProvider, App as AntdApp, theme as antdTheme } from 'antd'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.tsx'
import { useThemeStore } from './store/themeStore'
import './index.css'

const queryClient = new QueryClient()

const RootApp = () => {
  const { isDark } = useThemeStore();

  return (
    <ConfigProvider
      theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: '#2563eb',
          colorBgBase: isDark ? '#09090b' : '#ffffff',
          colorBgContainer: isDark ? '#121215' : '#ffffff',
          colorBorder: isDark ? '#27272a' : '#e4e4e7',
          colorBorderSecondary: isDark ? '#1f1f23' : '#f4f4f5',
          colorText: isDark ? '#ffffff' : '#09090b',
          colorTextSecondary: isDark ? '#d4d4d8' : '#4b5563',
          colorTextTertiary: isDark ? '#a1a1aa' : '#6b7280',
          borderRadius: 8,
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        },
      }}
    >
      <AntdApp>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootApp />
  </React.StrictMode>,
)
