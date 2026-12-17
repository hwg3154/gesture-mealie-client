import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type User } from "../api";
import { useAuth } from "../auth";
import { Dialog } from "./Dialog";

export function SettingsDialog({ onClose, locked }: { onClose?: () => void; locked: boolean }) {
  const { authFailed, saveToken, forget } = useAuth();
  const client = useQueryClient();
  const [draft, setDraft] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState<string | null>(authFailed ? "The saved token was rejected." : null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function testToken(): Promise<User> {
    if (!draft.trim()) throw new Error("Paste a token first.");
    return api<User>("/api/users/self", { token: draft.trim() });
  }

  async function onTest() {
    setBusy(true);
    setError(null);
    try {
      const user = await testToken();
      setMessage(`Token works for ${user.fullName || user.username}.`);
    } catch (err) {
      setMessage(null);
      setError(err instanceof Error ? err.message : "Token test failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    setBusy(true);
    setError(null);
    try {
      const user = await testToken();
      saveToken(draft.trim());
      await client.invalidateQueries();
      setMessage(`Saved for ${user.fullName || user.username}.`);
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that token.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Mealie token" onClose={onClose} locked={locked}>
      <p>Paste a long-lived token from Mealie. It stays in this browser. The container never stores it.</p>
      {authFailed && <p role="alert">The saved token was rejected. Progress in this browser was kept.</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSave();
        }}
      >
        <label className="field">
          Token
          <input
            type={show ? "text" : "password"}
            name="token"
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <div className="row">
          <button type="button" onClick={() => setShow((value) => !value)}>
            {show ? "Hide" : "Show"}
          </button>
          <button type="button" onClick={() => void onTest()} disabled={busy}>
            Test
          </button>
          <button type="submit" disabled={busy}>
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              forget();
              setDraft("");
              setMessage("Token forgotten. Cook progress was kept.");
            }}
          >
            Forget
          </button>
        </div>
      </form>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  );
}
