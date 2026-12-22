import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthProvider } from "./auth";
import type { Recipe } from "./api";
import { CookPage } from "./pages/CookPage";
import { UiProvider } from "./ui";
import { PROGRESS_KEY, TOKEN_KEY } from "./progress";
import lobster from "../fixtures/mealie/r-lobster-mac-and-cheese.json";
import sushi from "../fixtures/mealie/r-crispy-rice-sushi-bites.json";
import wings from "../fixtures/mealie/r-air-fried-chicken-wings.json";

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

function installFetch(recipe: Recipe) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes("/api/users/self")) {
        return json({ id: "user-1", username: "harrison", fullName: "Harrison", household: "home" });
      }
      if (url.includes("/api/recipes/")) return json(recipe);
      return new Response("missing", { status: 404 });
    }),
  );
}

function renderCook(slug: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter>
          <CookPage slug={slug} />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, "test-token");
  delete window.__cook;
});

it("renders a summary heading and a safe step image", async () => {
  const recipe = structuredClone(wings) as Recipe;
  recipe.recipeInstructions[0].text += '<script>alert(1)</script><img src="https://evil.example/x.png" onerror="alert(1)">';
  installFetch(recipe);
  renderCook(recipe.slug);
  expect(await screen.findByRole("heading", { name: /Buttermilk Marinade/ })).toBeInTheDocument();
  const image = document.querySelector("img.header-image, .step-body img");
  expect(document.querySelector(".step-body img")?.getAttribute("src")).toMatch(/^\/api\/media\//);
  expect(document.querySelector("script")).toBeNull();
  expect(document.body.innerHTML).not.toContain("evil.example");
  expect(image).toBeTruthy();
  expect(screen.queryByText("In this step")).not.toBeInTheDocument();
});

it("uses the title when a summary is also set", async () => {
  const recipe = structuredClone(sushi) as Recipe;
  recipe.recipeInstructions[0].summary = "Do not show this summary";
  installFetch(recipe);
  renderCook(recipe.slug);
  expect(await screen.findByRole("heading", { name: /Make the Rice/ })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Do not show this summary" })).not.toBeInTheDocument();
});

it("moves between steps, toggles done, and does not wrap", async () => {
  const user = userEvent.setup();
  installFetch(wings as Recipe);
  renderCook("air-fried-chicken-wings");
  expect(await screen.findByTestId("step-position")).toHaveTextContent("Step 1 of 4");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByTestId("step-position")).toHaveTextContent("Step 2 of 4");
  expect(screen.getByRole("heading", { name: /Seasoned Flour Coating/ })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Previous" }));
  expect(screen.getByTestId("step-position")).toHaveTextContent("Step 1 of 4");
  await user.click(screen.getByRole("button", { name: "Previous" }));
  expect(screen.getByTestId("step-position")).toHaveTextContent("Step 1 of 4");
  await user.keyboard("n");
  expect(screen.getByTestId("step-position")).toHaveTextContent("Step 2 of 4");
  await user.keyboard("p");
  await user.keyboard("c");
  expect(screen.getByLabelText("completed")).toBeInTheDocument();
  (document.activeElement as HTMLElement | null)?.blur();
  await user.keyboard("{Enter}");
  expect(screen.queryByLabelText("completed")).not.toBeInTheDocument();
  for (let i = 0; i < 6; i += 1) await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByTestId("step-position")).toHaveTextContent("Step 4 of 4");
});

it("restores progress and checks an ingredient from the gesture with undo", async () => {
  const user = userEvent.setup();
  const recipe = wings as Recipe;
  localStorage.setItem(
    PROGRESS_KEY,
    JSON.stringify({
      "user-1": {
        [recipe.id]: {
          stepIndex: 2,
          completedStepIds: [recipe.recipeInstructions[0].id],
          checkedIngredientRefs: [recipe.recipeIngredient[0].referenceId],
          updatedAt: "2026-12-17T00:00:00.000Z",
        },
      },
    }),
  );
  installFetch(recipe);
  renderCook(recipe.slug);
  expect(await screen.findByTestId("step-position")).toHaveTextContent("Step 3 of 4");
  expect(screen.getByRole("checkbox", { name: /chicken wing/ })).toBeChecked();
  await user.click(screen.getByRole("button", { name: "Previous" }));
  await user.click(screen.getByRole("button", { name: "Previous" }));
  await waitFor(() => expect(window.__cook?.checkNext).toBeTypeOf("function"));
  window.__cook!.checkNext();
  expect(await screen.findByRole("status")).toHaveTextContent(/Checked/);
  await user.keyboard("z");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("keeps the long step body in the scroller and the actions outside it", async () => {
  const recipe = lobster as Recipe;
  localStorage.setItem(
    PROGRESS_KEY,
    JSON.stringify({
      "user-1": {
        [recipe.id]: { stepIndex: 2, completedStepIds: [], checkedIngredientRefs: [], updatedAt: "2026-12-17T00:00:00.000Z" },
      },
    }),
  );
  installFetch(recipe);
  renderCook(recipe.slug);
  const scroller = await screen.findByTestId("step-scroller");
  expect(scroller.textContent).toContain("Meanwhile, heat the milk");
  expect(scroller.textContent).toContain("individual gratin dishes");
  expect(scroller.contains(screen.getByTestId("step-actions"))).toBe(false);
  expect(scroller.className).toContain("step-body");
});

it("skips a section header and highlights a referenced ingredient", async () => {
  const recipe = structuredClone(wings) as Recipe;
  recipe.recipeIngredient = [
    { ...recipe.recipeIngredient[0], title: "Aromatics", display: "", referenceId: "header-1" },
    ...recipe.recipeIngredient,
  ];
  recipe.recipeInstructions[0].ingredientReferences = [{ referenceId: recipe.recipeIngredient[1].referenceId }];
  installFetch(recipe);
  renderCook(recipe.slug);
  expect(await screen.findByRole("heading", { name: "Aromatics" })).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox").some((box) => box.closest("label")?.textContent?.includes("Aromatics"))).toBe(false);
  expect(screen.getByText("In this step")).toBeInTheDocument();
});

it("shows command feedback for next, previous, and mark done", async () => {
  const user = userEvent.setup();
  installFetch(wings as Recipe);
  renderCook("air-fried-chicken-wings");
  expect(await screen.findByTestId("step-position")).toHaveTextContent("Step 1 of 4");
  expect(screen.getByTestId("hold-bar-fill")).toHaveStyle({ width: "0%" });
  expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  expect(screen.getByTestId("gesture-label")).toHaveTextContent("No hand");

  await user.click(screen.getByRole("button", { name: "Next" }));
  const nextPopup = screen.getByTestId("command-popup");
  expect(nextPopup).toHaveAttribute("data-kind", "next");
  expect(nextPopup).toHaveTextContent("Next step");
  expect(screen.getByTestId("command-next-arrows")).toBeInTheDocument();

  await user.keyboard("p");
  const prevPopup = screen.getByTestId("command-popup");
  expect(prevPopup).toHaveAttribute("data-kind", "previous");
  expect(prevPopup).toHaveTextContent("Previous step");
  expect(screen.getByTestId("command-prev-arrows")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Mark done" }));
  const donePopup = screen.getByTestId("command-popup");
  expect(donePopup).toHaveAttribute("data-kind", "mark-done");
  expect(screen.getByTestId("command-check")).toHaveTextContent("✓");
  expect(screen.getByLabelText("completed")).toBeInTheDocument();
});

it("opens the gesture list from the cook view without covering the step buttons", async () => {
  const user = userEvent.setup();
  installFetch(wings as Recipe);
  let open = false;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = () => (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <UiProvider openSettings={() => {}} openCheat={() => { open = true; }}>
          <MemoryRouter>
            <CookPage slug="air-fried-chicken-wings" />
          </MemoryRouter>
        </UiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  const rendered = render(view());
  expect(await screen.findByRole("button", { name: "Gestures" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Gestures" }));
  expect(open).toBe(true);
  rendered.rerender(view());
  expect(screen.getByRole("button", { name: "Previous" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark done" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
});

it("writes progress to localStorage", async () => {
  const user = userEvent.setup();
  const recipe = wings as Recipe;
  installFetch(recipe);
  renderCook(recipe.slug);
  await screen.findByRole("heading", { name: /Buttermilk Marinade/ });
  await user.click(screen.getByRole("button", { name: "Mark done" }));
  await waitFor(() => {
    const stored = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}") as Record<string, Record<string, { completedStepIds: string[] }>>;
    expect(stored["user-1"][recipe.id].completedStepIds.length).toBe(1);
  });
});
