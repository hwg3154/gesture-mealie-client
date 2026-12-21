import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { AuthProvider } from "./auth";
import { SettingsDialog } from "./components/SettingsDialog";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows an error when the token check gets no answer", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn((_input: RequestInfo, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    }),
  );
  const realTimeout = window.setTimeout.bind(window);
  vi.spyOn(window, "setTimeout").mockImplementation((handler, ms, ...args) => {
    if (ms === 8000 && typeof handler === "function") {
      queueMicrotask(() => handler(...args));
      return 1 as unknown as number;
    }
    return realTimeout(handler, ms, ...args);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <SettingsDialog locked onClose={undefined} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Token"), "pasted-token");
  await user.click(screen.getByRole("button", { name: "Test" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Mealie did not answer.");
  expect(screen.getByRole("button", { name: "Test" })).toBeEnabled();
});
