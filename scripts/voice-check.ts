// Browser check for spoken answers (local dev, needs a voice-enabled wrangler dev): SHOT_TOKEN=... node scripts/voice-check.ts http://localhost:8787 <outDir>
// eslint-disable-next-line no-var
declare const document: any; // runs inside page.evaluate (browser), not in Node
import { chromium } from "playwright-core";
const [base, out, token] = [process.argv[2], process.argv[3], process.env.SHOT_TOKEN!];
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
for (const width of (process.env.WIDTHS ?? "1360,320").split(",").map(Number)) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base);
  await page.fill("#token", token);
  await page.click("#gate-form button[type=submit]");
  await page.waitForSelector("#app:not([hidden])");
  const vis = await page.evaluate(() => ["#voice", "#call", "#mic"].map((s) => `${s}:${!document.querySelector(s)!.hidden}`).join(" "));
  await page.click("#voice");
  await page.fill("#question", "What are his main limitations?");
  await page.click("#send");
  await page.waitForSelector(".msg-a:not([data-pending]) >> nth=1", { timeout: 90000 }).catch(() => {});
  const spoke = await page.waitForFunction(() => document.querySelector("#status")?.textContent?.match(/^(speaking|mówi)/), null, { timeout: 30000 }).then(() => true, () => false);
  await page.evaluate(() => { const s = document.querySelector("#screen")!; s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(600);
  await page.locator(".phone").screenshot({ path: `${out}/voice-${width}.png` });
  const note = await page.evaluate(() => document.querySelector(".msg-sys")?.textContent);
  console.log(width, vis, "spoke:", spoke, "note:", note, "errors:", errors.filter((e) => !e.includes("401")));
  await page.close();
}
await browser.close();
