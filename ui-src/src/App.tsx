import React, { useMemo } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/AdminLayout';
import { WorkbenchProvider, useWorkbench } from './context/WorkbenchContext';
import { BugsPage } from './pages/BugsPage';
import { ConnectionMcpPage } from './pages/ConnectionMcpPage';
import { MessagesPage } from './pages/MessagesPage';
import { MyDashboardPage } from './pages/MyDashboardPage';
import { MyDynamicsPage } from './pages/MyDynamicsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { StoriesPage } from './pages/StoriesPage';
import { TasksPage } from './pages/TasksPage';
import { buildAdminTheme } from './theme/theme';

const ThemedShell: React.FC = () => {
  const { locale, isDark, themeMode, themeTokens } = useWorkbench();
  const antdTheme = useMemo(
    () => buildAdminTheme(isDark, themeMode === 'auto' ? themeTokens : undefined),
    [isDark, themeMode, themeTokens],
  );
  useMemo(() => {
    dayjs.locale(locale === 'en' ? 'en' : 'zh-cn');
  }, [locale]);

  return (
    <ConfigProvider locale={locale === 'en' ? enUS : zhCN} theme={antdTheme}>
      <AntdApp>
        <MemoryRouter>
          <Routes>
            <Route element={<AdminLayout />}>
              <Route path="/" element={<MyDashboardPage />} />
              <Route path="/dynamics" element={<MyDynamicsPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/stories" element={<StoriesPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/bugs" element={<BugsPage />} />
              <Route path="/mcp" element={<ConnectionMcpPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </ConfigProvider>
  );
};

export const App: React.FC = () => (
  <WorkbenchProvider>
    <ThemedShell />
  </WorkbenchProvider>
);

export default App;
