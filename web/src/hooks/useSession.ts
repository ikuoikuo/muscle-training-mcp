import { useCallback, useEffect, useState } from "react";
import { getSession } from "../api";
import type { SessionUser } from "../types";

export type SessionState = {
  loading: boolean;
  authenticated: boolean;
  user?: SessionUser;
  refresh: () => void;
};

export function useSession(): SessionState {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<SessionUser | undefined>(undefined);

  const refresh = useCallback(() => {
    setLoading(true);
    getSession()
      .then((res) => {
        setAuthenticated(res.authenticated);
        setUser(res.user);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { loading, authenticated, user, refresh };
}
