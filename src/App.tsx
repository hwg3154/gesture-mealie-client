import { lazy, Suspense, useEffect, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { isMockMode } from "./api";
import { AuthProvider, useAuth } from "./auth";
import { CheatSheet } from "./components/CheatSheet";
import { SettingsDialog } from "./components/SettingsDialog";
import { CHEAT_KEY } from "./progress";
import { HomePage } from "./pages/HomePage";
import { UiProvider } from "./ui";

const CookRoute = lazy(() => import("./pages/CookPage").then((mod) => ({ default: mod.CookRoute })));
const LandmarkDumpPage =
  import.meta.env.MODE === "mock"
    ? lazy(() => import("./pages/LandmarkDumpPage").then((mod) => ({ default: mod.LandmarkDumpPage })))
    : null;

function isField(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

function Shell() {
  const { loggedIn, token, authFailed } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const onCook = location.pathname.startsWith("/r/");
  const mock = isMockMode();
  const forceSettings = (!token && !mock) || authFailed;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cheatOpen, setCheatOpen] = useState(false);
  const showSettings = forceSettings || settingsOpen;

  useEffect(() => {
    if (!localStorage.getItem(CHEAT_KEY)) setCheatOpen(true);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "?" && !showSettings) {
        event.preventDefault();
        setCheatOpen((open) => !open);
      } else if (event.key === "/" && !isField(event.target)) {
        event.preventDefault();
        const search = document.getElementById("recipe-search");
        if (search) search.focus();
        else navigate("/?focus=1");
      } else if (event.key === "Escape" && cheatOpen && !showSettings) {
        event.preventDefault();
        localStorage.setItem(CHEAT_KEY, "1");
        setCheatOpen(false);
      } else if (event.key === "Escape" && settingsOpen && !forceSettings) {
        event.preventDefault();
        setSettingsOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cheatOpen, forceSettings, navigate, settingsOpen, showSettings]);

  function closeCheat() {
    localStorage.setItem(CHEAT_KEY, "1");
    setCheatOpen(false);
  }

  return (
    <UiProvider openSettings={() => setSettingsOpen(true)} openCheat={() => setCheatOpen(true)}>
      {loggedIn ? (
        <Suspense fallback={<p className="page">Loading…</p>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/r/:slug" element={<CookRoute />} />
            {mock && LandmarkDumpPage && <Route path="/dev/landmarks" element={<LandmarkDumpPage />} />}
            <Route path="*" element={<p className="page">Not found.</p>} />
          </Routes>
        </Suspense>
      ) : (
        <main className="page">
          <h1>Cook</h1>
          <p>A Mealie token is required before recipes load.</p>
        </main>
      )}
      {showSettings ? (
        <SettingsDialog locked={forceSettings} onClose={forceSettings ? undefined : () => setSettingsOpen(false)} />
      ) : cheatOpen ? (
        <CheatSheet onClose={closeCheat} clearCookActions={onCook} />
      ) : null}
    </UiProvider>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
