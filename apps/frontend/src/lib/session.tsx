import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "../types";
import { ApiError, request } from "./api";

const key = "frontrow.session";

function storedSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      typeof session?.token === "string" &&
      typeof session?.user?.id === "string"
    )
      return session;
  } catch {
    return null;
  }
  return null;
}

type Options = Omit<NonNullable<Parameters<typeof request>[1]>, "token">;

const SessionContext = createContext<{
  session: Session | null;
  expired: boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
  call: <T>(path: string, options?: Options) => Promise<T>;
} | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(storedSession);
  const [expired, setExpired] = useState(false);
  const queryClient = useQueryClient();

  const clear = useCallback(
    (expired: boolean) => {
      sessionStorage.removeItem(key);
      queryClient.clear();
      setSession(null);
      setExpired(expired);
    },
    [queryClient],
  );

  function signIn(next: Session) {
    queryClient.clear();
    sessionStorage.setItem(key, JSON.stringify(next));
    setSession(next);
    setExpired(false);
  }

  const token = session?.token;
  const call = useCallback(
    async <T,>(path: string, options: Options = {}) => {
      try {
        return await request<T>(path, { ...options, token });
      } catch (error) {
        // A response from an earlier session must not clear a newer sign-in.
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          storedSession()?.token === token
        )
          clear(true);
        throw error;
      }
    },
    [token, clear],
  );

  return (
    <SessionContext.Provider
      value={{ session, expired, signIn, signOut: () => clear(false), call }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("Session provider is missing.");
  return context;
}
