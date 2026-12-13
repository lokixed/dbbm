import Alert from "xedonium/Alert";
import Button from "xedonium/Button";
import { checkConnection } from "@/api/client";
import { CONNECTION_MESSAGES, useConnectionProblem } from "@/api/connection";

/** Says why DBBM can't be reached; renders nothing while it can. */
export function ConnectionBanner({ className }: { className?: string }) {
  const problem = useConnectionProblem();
  if (!problem) return null;

  return (
    <div className={className}>
      {/* The tone's background is translucent: keep the page from showing through. */}
      <div className="bg-app-card">
        <Alert tone="warning" title="Disconnected">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span>{CONNECTION_MESSAGES[problem]}</span>
            {problem === "session" ? (
              <Button variant="secondary" onClick={() => window.location.reload()}>
                Reload
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => void checkConnection()}>
                Try again
              </Button>
            )}
          </div>
        </Alert>
      </div>
    </div>
  );
}
