import { createContext, useContext, type ReactNode } from "react";

const UiContext = createContext({ openSettings: () => {}, openCheat: () => {} });

export function UiProvider({
  openSettings,
  openCheat,
  children,
}: {
  openSettings: () => void;
  openCheat: () => void;
  children: ReactNode;
}) {
  return <UiContext.Provider value={{ openSettings, openCheat }}>{children}</UiContext.Provider>;
}

export function useUi() {
  return useContext(UiContext);
}
