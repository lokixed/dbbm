import { useSyncExternalStore } from "react";

/** Why an API call did not reach DBBM. */
export type ConnectionProblem = "session" | "unreachable" | "unavailable";

export const CONNECTION_MESSAGES: Record<ConnectionProblem, string> = {
  session: "Your session may have expired. Reload the page to sign in.",
  unreachable: "Can't reach DBBM. Check your connection, or whether the server is running.",
  unavailable: "DBBM isn't responding. It may be restarting.",
};

/** The call never reached DBBM, unlike ApiError, which is DBBM's own answer. */
export class ConnectionError extends Error {
  readonly problem: ConnectionProblem;

  constructor(problem: ConnectionProblem) {
    super(CONNECTION_MESSAGES[problem]);
    this.name = "ConnectionError";
    this.problem = problem;
  }
}

/**
 * Finds responses that came from something in front of DBBM (a reverse proxy or its login page).
 * The API never redirects a fetch, never answers with HTML, and its own 401, 403 and 502+ are JSON.
 */
export function findProblem(response: Response): ConnectionProblem | null {
  if (response.type === "opaqueredirect") return "session";
  const type = response.headers.get("Content-Type") ?? "";
  if (response.ok) return type.includes("text/html") ? "session" : null;
  if (type.includes("json")) return null;
  if (response.status === 401 || response.status === 403) return "session";
  return response.status >= 502 ? "unavailable" : null;
}

let current: ConnectionProblem | null = null;
const listeners = new Set<() => void>();

/** Records the outcome of the latest call; null means DBBM answered. */
export function reportConnection(problem: ConnectionProblem | null): void {
  if (problem === current) return;
  current = problem;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useConnectionProblem(): ConnectionProblem | null {
  return useSyncExternalStore(subscribe, () => current);
}
