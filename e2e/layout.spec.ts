import { expect, type Page, test } from "@playwright/test";

const USER = "00000000-0000-4000-8000-00000000c00c";

const CASES: { slug: string; id: string; steps: number[] }[] = [
  { slug: "lobster-mac-and-cheese", id: "aae7bea7-4306-45a6-acd9-e9f1fbc85266", steps: [3] },
  { slug: "overnight-cinnamon-rolls-recipe", id: "fbdb7e4d-162b-442a-973b-62bd03dcdafc", steps: [2, 3, 4, 6, 11, 12] },
  { slug: "crispy-rice-sushi-bites", id: "0eef4a31-d2d3-4fc6-b412-56e31afeeab9", steps: [7, 8] },
];

async function openStep(page: Page, slug: string, id: string, step: number) {
  await page.addInitScript(
    ({ user, recipe, index }) => {
      localStorage.setItem("gesture-mealie.cheatsheet.dismissed", "1");
      localStorage.setItem(
        "gesture-mealie.progress.v1",
        JSON.stringify({
          [user]: {
            [recipe]: {
              stepIndex: index,
              completedStepIds: [],
              checkedIngredientRefs: [],
              updatedAt: "2026-12-17T00:00:00.000Z",
            },
          },
        }),
      );
    },
    { user: USER, recipe: id, index: step - 1 },
  );
  await page.goto(`/r/${slug}`);
  await expect(page.getByTestId("step-position")).toHaveText(new RegExp(`Step ${step} of`));
}

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1280, height: 800 },
]) {
  test(`cook controls stay on screen at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const recipe of CASES) {
      for (const step of recipe.steps) {
        await openStep(page, recipe.slug, recipe.id, step);
        const next = page.getByRole("button", { name: "Next", exact: true });
        const box = await next.boundingBox();
        expect(box, `${recipe.slug} step ${step}`).toBeTruthy();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
        const pane = await page.getByTestId("step-scroller").evaluate((el) => {
          const line = parseFloat(getComputedStyle(el).lineHeight);
          return { client: el.clientHeight, line };
        });
        expect(pane.line, `${recipe.slug} step ${step}`).toBe(54);
        expect(pane.client % pane.line, `${recipe.slug} step ${step}`).toBe(0);
        expect(pane.client, `${recipe.slug} step ${step}`).toBeGreaterThanOrEqual(7 * pane.line);
        if (recipe.slug === "lobster-mac-and-cheese" && step === 3) {
          console.log(
            JSON.stringify({
              viewport: `${viewport.width}x${viewport.height}`,
              paneHeight: pane.client,
              lineHeight: pane.line,
              lines: pane.client / pane.line,
            }),
          );
        }
        const total = Number((await page.getByTestId("step-position").innerText()).match(/of (\d+)/)?.[1]);
        if (step < total) {
          await next.click();
          await expect(page.getByTestId("step-position")).toHaveText(new RegExp(`Step ${step + 1} of`));
        }
      }
    }
  });
}
