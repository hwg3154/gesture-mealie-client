import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("gesture-mealie.cheatsheet.dismissed", "1");
  });
});

test("browses, searches, and cooks a recipe without a token", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recipes" })).toBeVisible();
  await page.getByLabel("Search").fill("wing");
  await expect(page.getByRole("link", { name: /Air Fried Chicken Wings/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Cinnamon/ })).toHaveCount(0);
  await page.getByRole("link", { name: /Air Fried Chicken Wings/ }).click();
  await expect(page.getByRole("heading", { name: /Buttermilk Marinade/ })).toBeVisible();
  await expect(page.locator(".step-body img")).toHaveAttribute("src", /\/api\/media\//);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByTestId("step-position")).toHaveText("Step 2 of 4");
  await page.keyboard.press("n");
  await expect(page.getByTestId("step-position")).toHaveText("Step 3 of 4");
  await page.keyboard.press("p");
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByLabel("completed")).toBeVisible();
  await page.getByRole("checkbox", { name: /chicken wing/ }).check();
  await expect(page.getByRole("checkbox", { name: /chicken wing/ })).toBeChecked();
});

test("opens every listed recipe", async ({ page }) => {
  const recipes = [
    ["air-fried-chicken-wings", "Air Fried Chicken Wings"],
    ["creamy-steak-pasta", "Creamy Steak Pasta"],
    ["crispy-rice-sushi-bites", "Crispy Rice Sushi Bites"],
    ["lobster-mac-and-cheese", "Lobster Mac and Cheese"],
    ["overnight-cinnamon-rolls-recipe", "Overnight Cinnamon Rolls Recipe"],
    ["sesame-cucumber-salad", "Sesame Cucumber Salad"],
    ["skin-on-grilled-chicken-drums", "Skin on grilled chicken drums"],
  ] as const;
  for (const [slug, name] of recipes) {
    await page.goto(`/r/${slug}`);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByTestId("step-position")).toContainText("Step 1 of");
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});

test("the long lobster step scrolls inside the pane", async ({ page }) => {
  await page.goto("/r/lobster-mac-and-cheese");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  const scroller = page.getByTestId("step-scroller");
  await expect(scroller).toContainText("Meanwhile, heat the milk");
  const metrics = await scroller.evaluate((el) => ({
    overflow: getComputedStyle(el).overflowY,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    actionsInside: Boolean(el.querySelector("[data-testid=step-actions]")),
  }));
  expect(metrics.overflow).toBe("auto");
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  expect(metrics.actionsInside).toBe(false);
  const before = await scroller.evaluate((el) => el.scrollTop);
  await scroller.focus();
  await page.keyboard.press("ArrowDown");
  const after = await scroller.evaluate((el) => el.scrollTop);
  expect(after).toBeGreaterThan(before);
  await expect(page.getByTestId("step-position")).toHaveText(/Step 3 of/);
});
