import { createContext, useContext, type ReactNode } from "react";

const UiContext = createContext({ openSettings: () => {} });

export function UiProvider({ openSettings, children }: { openSettings: () => void; children: ReactNode }) {
  return <UiContext.Provider value={{ openSettings }}>{children}</UiContext.Provider>;
}

export function useUi() {
  return useContext(UiContext);
}
