// End-to-end check of the demo flow (fix/demo-parity).
// Usage: node e2e/demo_parity.mjs <APP_URL> <API_URL> <outDir> [browser=msedge|chrome|webkit]
// Needs an installed browser: Edge/Chrome via channel, or `npx playwright-core install webkit` (iPhone 13 emulation).
import { chromium, webkit, devices } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));

const [APP, API, OUT, BROWSER = "msedge"] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const ROW73 = "13.8,15.79,90.43,584.1,0.1007,0.128,0.07789,0.05069,0.1662,0.06566,0.2787,0.6205,1.957,23.35,0.004717,0.02065,0.01759,0.009206,0.0122,0.00313,16.57,20.86,110.3,812.4,0.1411,0.3542,0.2779,0.1383,0.2589,0.103";
const results = [], consoleIssues = [];
const ok = (n, c, d = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"}  ${n}${d ? "  — " + d : ""}`); };

const browser = BROWSER === "webkit" ? await webkit.launch({ headless: true })
  : await chromium.launch({ channel: BROWSER, headless: true });
const ctxOpts = BROWSER === "webkit" ? { ...devices["iPhone 13"], acceptDownloads: true }
  : { viewport: { width: 1440, height: 1000 }, acceptDownloads: true };
const ctx = await browser.newContext(ctxOpts);
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") consoleIssues.push(`[${m.type()}] ${page.url()} ${m.text()} @${m.location().url}`); });
page.on("pageerror", (e) => consoleIssues.push("pageerror: " + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, `${BROWSER}-${n}`), fullPage: true });
const mobile = BROWSER === "webkit";

try {
  // Paste the sample → Analyse
  await page.goto(APP + "/predict");
  await page.locator("#paste").fill(ROW73);
  await page.getByRole("button", { name: "Apply values" }).click();
  ok("30 of 30 values valid", await page.getByText("30 of 30 values valid").isVisible());
  await page.getByRole("button", { name: /^Analyse$/ }).click();
  await page.waitForURL("**/results", { timeout: 90000 });
  await page.getByRole("heading", { name: "What the models said" }).waitFor({ timeout: 60000 });
  await page.getByText(/benign-like|malignant-like/).nth(2).waitFor({ timeout: 30000 });
  const svmRow = page.locator("li", { hasText: "SVM" }).first();
  ok("SVM shows 97% benign-like", (await svmRow.innerText()).includes("97% benign-like"), (await svmRow.innerText()).replace(/\s+/g, " "));
  ok("'Treat this result as unreliable.' visible", await page.getByText("Treat this result as unreliable.").first().isVisible());
  ok("subtitle: test sample never seen in training + label",
    await page.getByText("Test sample · never seen in training · actual label:").isVisible() && await page.getByText("malignant", { exact: true }).first().isVisible());
  await shot("results.png");

  // PDF
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByRole("button", { name: /Download PDF report/ }).click()]);
  const pdfPath = path.join(OUT, `${BROWSER}-CancerSense_Report.pdf`);
  await dl.saveAs(pdfPath);
  const head = fs.readFileSync(pdfPath).subarray(0, 5).toString();
  ok("PDF downloads as CancerSense_Report.pdf", dl.suggestedFilename() === "CancerSense_Report.pdf" && head === "%PDF-", `${dl.suggestedFilename()} ${fs.statSync(pdfPath).size} bytes`);

  // Explain page
  await page.goto(APP + "/explain");
  await page.getByText("SHAP explains the model’s reasoning, not what causes cancer.").first().waitFor({ timeout: 90000 });
  await page.locator('[aria-label="SHAP contributions"] li').first().waitFor({ timeout: 120000 });
  ok("Explain page loads with SHAP", await page.locator('[aria-label="SHAP contributions"] li').count() >= 5);

  // Assistant
  await page.goto(APP + "/assistant");
  await page.getByRole("button", { name: "Ask about my result" }).first().waitFor({ timeout: 30000 });
  const badge = (await page.getByText(/(AI assistant|Knowledge base mode)/).first().innerText()).trim();
  const health = await (await fetch(API + "/health")).json();
  const expected = health.assistant?.enabled ? "AI assistant" : "Knowledge base mode";
  ok("assistant badge matches backend mode", badge === expected, badge);
  await page.getByRole("button", { name: "Ask about my result" }).first().click();
  await page.getByText("Why did I get a warning?").first().waitFor();
  await page.getByText(/^(Used your current result|Knowledge base mode|AI assistant)$/).nth(1).waitFor({ timeout: 120000 });
  const answer = page.locator("div.rounded-2xl", { has: page.getByText(/not a diagnosis/i) }).last();
  const text = await answer.innerText();
  ok("assistant answers 'Why did I get a warning?' from the result", /Second opinion disagrees/i.test(text) && /97% benign-like/.test(text), text.slice(0, 140).replace(/\s+/g, " "));
  ok("assistant keeps source chips + Not medical advice", (await answer.locator("a[href^='http']").count()) > 0 && await page.getByText("Not medical advice").isVisible());
  await shot("assistant.png");

  // Models page CV recall
  await page.goto(APP + "/models");
  await page.getByText(/CV recall: mean ± SD over \d+ repeats of \d+-fold cross-validation on the \d+ training samples\./).waitFor({ timeout: 60000 });
  const perf = await (await fetch(API + "/model-performance")).json();
  const rows = await page.locator("table.table-base").first().locator("tbody tr").allInnerTexts();
  const svmCv = perf.model_comparison.cv.svm.recall;
  ok("Models table shows repeated-CV recall from the API", rows.some((r) => r.includes(svmCv.mean.toFixed(3)) && r.includes(svmCv.std.toFixed(3))), rows.map((r) => r.replace(/\s+/g, " ")).join(" | "));

  // Image flow (Predict → Image tab)
  await page.goto(APP + "/predict");
  await page.getByRole("tab", { name: "Image" }).click();
  await page.locator('input[type="file"][accept="image/png,image/jpeg"]').setInputFiles(path.join(HERE, "test_gradient.png"));
  await page.getByText(/Decoded in full · \d+ × \d+/).waitFor({ timeout: 60000 });
  ok("image checklist (signature, decoded W × H, under 10 MB · not stored)",
    await page.getByText(/File signature verified/).isVisible() && await page.getByText("✅ Under 10 MB · not stored").isVisible());
  ok("image preview + progress bar", await page.locator("img[alt^='Preview of']").isVisible() && await page.getByRole("progressbar").isVisible());
  await page.getByRole("button", { name: "Analyse image" }).click();
  ok("Analyse image → NEXT VERSION card, no label/probability",
    await page.getByText("NEXT VERSION", { exact: true }).isVisible() && await page.getByText("Image prediction is planned for the next version. Today the AI prediction uses the 30 cell measurements.").isVisible()
    && !(await page.getByText(/Grad-CAM|benign-like|malignant-like/).count()));
  await shot("image.png");

  // Research (Images) page keeps sections
  await page.goto(APP + "/image-research");
  await page.getByText("Why there is no image model").waitFor({ timeout: 60000 });
  ok("Research page keeps 'Why there is no image model' + 'Candidate public datasets'", await page.getByText(/Candidate public datasets/).isVisible());

  // Sweep all pages for console errors/warnings
  for (const r of ["/", "/predict", "/results", "/explain", "/reliability", "/models", "/image-research", "/assistant", "/learn", "/about", "/dataset", "/methodology", "/responsible-ai", "/reports", "/nope"]) {
    await page.goto(APP + r); await page.waitForLoadState("networkidle").catch(() => {});
  }
  if (!mobile) {
    await page.goto(APP + "/methodology"); await page.waitForLoadState("networkidle");
    const bg = await page.evaluate(() => {
      const h = document.documentElement.scrollHeight; window.scrollTo(0, h);
      const el = document.elementFromPoint(100, window.innerHeight - 5);
      return { h, inner: window.innerHeight, wrapperBg: getComputedStyle(document.querySelector("#root > div")).backgroundImage.slice(0, 40), under: el?.closest("aside") ? "aside" : el?.tagName };
    });
    ok("sidebar background fills long pages", bg.h > bg.inner && bg.wrapperBg.startsWith("linear-gradient") && bg.under === "aside", JSON.stringify(bg));
  }
  const ext = consoleIssues.filter((x) => /fonts\.(googleapis|gstatic)\.com/.test(x));
  const app = consoleIssues.filter((x) => !ext.includes(x));
  if (ext.length) console.log(`  note: ${ext.length} Google Fonts load failure(s) from this network (not app code)`);
  ok("no console errors or warnings from the app on any page", app.length === 0, app.slice(0, 5).join(" || "));
} catch (e) {
  ok("unexpected exception", false, e.message.split("\n")[0]);
  await shot("failure.png").catch(() => {});
  console.log("console issues:", consoleIssues.slice(0,5).join(" || "));
} finally {
  await browser.close();
}
const passed = results.filter(Boolean).length;
console.log(`\n${BROWSER}: ${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
