import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ThemeProvider } from "xedonium/theme";
import { checkConnection, setUnauthorizedHandler } from "@/api/client";
import { useConnectionProblem } from "@/api/connection";
import { Layout } from "@/components/Layout";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ToastProvider } from "@/components/toast";
import { pageTitle } from "@/lib/pageTitle";
import AuditPage from "@/pages/Audit";
import BackupsPage from "@/pages/Backups";
import RestoreBackupPage from "@/pages/RestoreBackup";
import DashboardPage from "@/pages/Dashboard";
import DestinationEditorPage from "@/pages/DestinationEditor";
import DestinationsPage from "@/pages/Destinations";
import DocsPage from "@/pages/Docs";
import GdriveConnectDonePage from "@/pages/GdriveConnectDone";
import JobEditorPage from "@/pages/JobEditor";
import JobsPage from "@/pages/Jobs";
import LoginPage from "@/pages/Login";
import ChannelEditorPage from "@/pages/ChannelEditor";
import NotificationsPage from "@/pages/Notifications";
import RunDetailPage from "@/pages/RunDetail";
import RunsPage from "@/pages/Runs";
import SettingsPage from "@/pages/Settings";
import SetupPage from "@/pages/Setup";
import SourceEditorPage from "@/pages/SourceEditor";
import SourcesPage from "@/pages/Sources";

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

// Screen readers announce the document title on navigation, so each page gets its own.
function RouteTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = `${pageTitle(pathname)} - DBBM`;
  }, [pathname]);
  return null;
}

function UnauthorizedRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.clear();
      navigate("/login", { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate]);
  return null;
}

const CONNECTION_CHECK_MS = 5000;

// Reconnects on its own when the server is back, then reloads what failed meanwhile. An expired
// session needs the user, so it is not checked again.
function ConnectionMonitor() {
  const problem = useConnectionProblem();
  const wasDisconnected = useRef(false);

  useEffect(() => {
    if (wasDisconnected.current && !problem) {
      void queryClient.refetchQueries({ type: "active", predicate: (query) => query.state.status === "error" });
    }
    wasDisconnected.current = problem !== null;
    if (!problem || problem === "session") return;
    const timer = window.setInterval(() => void checkConnection(), CONNECTION_CHECK_MS);
    return () => window.clearInterval(timer);
  }, [problem]);
  return null;
}

export default function App() {
  return (
    <ThemeProvider storageKey="dbbm-theme">
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <UnauthorizedRedirect />
            <ConnectionMonitor />
            <RouteTitle />
            <Routes>
              <Route path="/docs" element={<DocsPage />} />
              <Route path="/docs/:section" element={<DocsPage />} />
              <Route path="/about" element={<Navigate to="/docs" replace />} />
              <Route path="/setup" element={<SetupPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/oauth/google/done" element={<GdriveConnectDonePage />} />
              <Route element={<ProtectedRoute />}>
                <Route element={<Layout />}>
                  <Route index element={<DashboardPage />} />
                  <Route path="sources" element={<SourcesPage />} />
                  <Route path="sources/new" element={<SourceEditorPage />} />
                  <Route path="sources/:id" element={<SourceEditorPage />} />
                  <Route path="destinations" element={<DestinationsPage />} />
                  <Route path="destinations/new" element={<DestinationEditorPage />} />
                  <Route path="destinations/:id" element={<DestinationEditorPage />} />
                  <Route path="jobs" element={<JobsPage />} />
                  <Route path="jobs/new" element={<JobEditorPage />} />
                  <Route path="jobs/:id" element={<JobEditorPage />} />
                  <Route path="runs" element={<RunsPage />} />
                  <Route path="runs/:id" element={<RunDetailPage />} />
                  <Route path="backups" element={<BackupsPage />} />
                  <Route path="backups/:id/restore" element={<RestoreBackupPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="notifications/new" element={<ChannelEditorPage />} />
                  <Route path="notifications/:id" element={<ChannelEditorPage />} />
                  <Route path="audit" element={<AuditPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
              </Route>
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
