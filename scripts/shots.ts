/**
 * UI screenshots for review (local dev only).
 *   SHOT_TOKEN=... node scripts/shots.ts http://localhost:8787 <outDir> [--ask "question"]
 * Captures: gate, app (desktop light/dark, mobile), after one answer. Prints console errors.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:8787";
const out = process.argv[3] ?? "shots";
const askIdx = process.argv.indexOf("--ask");
const question = askIdx > 0 ? process.argv[askIdx + 1] : null;
const token = process.env.SHOT_TOKEN ?? "";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors: string[] = [];
async function page(width: number, height: number, scheme: "light" | "dark") {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("console", (m) => m.type() === "error" && errors.push(`[${width}/${scheme}] ${m.text()}`));
  p.on("pageerror", (e) => errors.push(`[${width}/${scheme}] ${e.message}`));
  return p;
}

for (const [name, w, h, scheme] of [
  ["desktop-light", 1360, 900, "light"],
  ["desktop-dark", 1360, 900, "dark"],
  ["mobile-light", 390, 844, "light"],
  ["mobile-dark", 390, 844, "dark"],
  ["tablet-light", 1024, 1366, "light"],
] as const) {
  const p = await page(w, h, scheme);
  await p.goto(base + "/");
  await p.waitForLoadState("networkidle");
  await p.screenshot({ path: join(out, `${name}-gate.png`), fullPage: false });
  if (name === "desktop-light" || name === "mobile-light") {
    await p.fill("#token", "x".repeat(43));
    await p.click("#gate-form button");
    await p.waitForTimeout(700);
    await p.screenshot({ path: join(out, `${name}-gate-error.png`), fullPage: false });
  }
  if (token) {
    await p.fill("#token", token);
    await p.click("#gate-form button");
    await p.waitForSelector("#app:not([hidden])");
    await p.waitForTimeout(900);
    await p.screenshot({ path: join(out, `${name}-app.png`), fullPage: true });
    await p.screenshot({ path: join(out, `${name}-fold.png`) });
    if (await p.locator(".avatar:nth-of-type(2)").isVisible()) {
      await p.click(".avatar:nth-of-type(2)", { force: true });
      await p.waitForTimeout(300);
      await p.screenshot({ path: join(out, `${name}-bubble.png`) });
      await p.keyboard.press("Escape");
    }
    await p.click(".t-node:not(.is-root) >> nth=4", { force: true }).catch(() => undefined);
    await p.waitForTimeout(200);
    await p.locator(".map").screenshot({ path: join(out, `${name}-map.png`) }).catch(() => undefined);
    if (question && (name === "desktop-light" || name === "mobile-dark")) {
      await p.fill("#question", question);
      await p.click("#send");
      await p.locator(".phone").scrollIntoViewIfNeeded();
      await p.waitForTimeout(1200);
      await p.screenshot({ path: join(out, `${name}-thinking.png`), fullPage: false });
      await p.waitForSelector("#log .msg-a:not([data-pending])", { timeout: 120_000 });
      await p.waitForTimeout(600);
      await p.screenshot({ path: join(out, `${name}-talking.png`), fullPage: false });
      await p.waitForTimeout(3500);
      await p.screenshot({ path: join(out, `${name}-answer.png`), fullPage: false });
    }
  }
  await p.context().close();
}
await browser.close();
console.log(errors.length ? `console errors:\n${errors.join("\n")}` : "no console errors");
