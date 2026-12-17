import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { isMockMode } from "./api";
import { setUnauthorizedHandler } from "./api";
import { forgetToken, getToken, setStoredToken } from "./progress";

type AuthValue = {
  token: string | null;
  loggedIn: boolean;
  authFailed: boolean;
  saveToken: (token: string) => void;
  forget: () => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getToken());
  const [authFailed, setAuthFailed] = useState(false);

  useEffect(() => {
    setUnauthorizedHandler(() => setAuthFailed(true));
  }, []);

  const mock = isMockMode();
  const value: AuthValue = {
    token,
    authFailed,
    loggedIn: mock || (Boolean(token) && !authFailed),
    saveToken(next) {
      setStoredToken(next);
      setToken(next);
      setAuthFailed(false);
    },
    forget() {
      forgetToken();
      setToken(null);
      setAuthFailed(false);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider is missing");
  return value;
}
