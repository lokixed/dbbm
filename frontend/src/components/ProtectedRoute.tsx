import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthStatus, useMe } from "@/api/auth";
import { ConnectionError } from "@/api/connection";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import { FullPageSpinner } from "@/components/Spinner";

export function ProtectedRoute() {
  const location = useLocation();
  const status = useAuthStatus();
  const me = useMe();

  if (status.isPending || me.isPending) return <FullPageSpinner />;
  if (status.data?.setup_required) return <Navigate to="/setup" replace />;
  // Not knowing who is signed in is not the same as being signed out: stay on this page.
  if (me.data === undefined && me.error instanceof ConnectionError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-app-bg p-4 text-app-text">
        <ConnectionBanner className="w-full max-w-lg" />
      </main>
    );
  }
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
