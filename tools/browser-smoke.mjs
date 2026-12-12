#!/usr/bin/env node

// CI smoke checks use the published snapshots unchanged, including the labeled
// synthetic Codex Sessions example. No app engines or credentials are needed.
import assert from "node:assert/strict";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.resolve(process.env.BROWSER_SMOKE_ARTIFACTS || path.join(tmpdir(), "portfolio-browser-smoke"));
const timeout = 10_000;
const viewports = [
  { name: "desktop", viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false },
  { name: "mobile", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".mp3": "audio/mpeg", ".woff": "font/woff", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

async function serve(request, response) {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    let file = path.resolve(root, `.${pathname}`);
    if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    response.writeHead(error.code === "ENOENT" || error.code === "ENOTDIR" ? 404 : 500).end("File unavailable");
  }
}

// Retry only asynchronous state assertions; a failed scenario is never rerun.
async function eventually(assertion) {
  const deadline = Date.now() + timeout;
  for (;;) {
    try { return await assertion(); }
    catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(100);
    }
  }
}

async function textEquals(locator, expected) {
  await eventually(async () => assert.equal((await locator.innerText()).trim(), expected));
}

async function countEquals(locator, expected) {
  await eventually(async () => assert.equal(await locator.count(), expected));
}

async function noOverflow(page) {
  const dimensions = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return {
      width,
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      outside: [...document.body.querySelectorAll("*")].filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > width + 1);
      }).slice(0, 12).map((element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${String(element.className).slice(0, 100)}`),
    };
  });
  assert.ok(dimensions.scrollWidth <= dimensions.width + 1, `Horizontal page overflow: ${JSON.stringify(dimensions)}`);
}

async function imagesLoad(page) {
  const images = page.locator("img");
  for (const image of await images.all()) {
    // Scroll as a visitor would so loading="lazy" is exercised, not removed.
    if (await image.isVisible()) await image.scrollIntoViewIfNeeded();
    await eventually(async () => {
      const state = await image.evaluate((element) => ({
        src: element.currentSrc || element.src,
        loaded: element.complete && element.naturalWidth > 0 && element.naturalHeight > 0,
      }));
      assert.ok(state.loaded, `Image did not load: ${state.src}`);
    });
  }
}

async function homepage(page) {
  await page.getByRole("link", { name: "Skip to content", exact: true }).press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "content", "Skip link must move keyboard focus to main content");
  const links = await page.getByRole("navigation", { name: "Profiles", exact: true }).getByRole("link").evaluateAll((elements) => elements.map((element) => element.getAttribute("href")));
  assert.deepEqual(links, ["https://github.com/dicnunz", "https://x.com/nicdunz", "https://www.linkedin.com/in/nicdunz/"]);
  await countEquals(page.locator(".projects"), 0);
  await countEquals(page.locator("img.portrait"), 1);
}

async function selectedWork(page) {
  const photo = page.locator(".photo");
  const marker = page.locator(".mark");
  const leftCamera = page.getByRole("radio", { name: "Left camera" });
  const rightCamera = page.getByRole("radio", { name: "Right camera" });
  const checkColumn = async (column) => {
    const frame = await photo.boundingBox();
    const point = await marker.boundingBox();
    const center = point.x + point.width / 2 - frame.x;
    assert.ok(Math.abs(center - (column + 0.5) * frame.width / 1024) < 0.5, "Marker must follow the same rock");
  };
  assert.ok(await leftCamera.isChecked());
  await checkColumn(522);
  await rightCamera.check();
  assert.ok(await photo.locator(".right").isVisible());
  assert.ok(await photo.locator(".left").isHidden());
  await checkColumn(472.125);
  await rightCamera.press("ArrowLeft");
  assert.ok(await leftCamera.isChecked());
  await checkColumn(522);
  await countEquals(page.locator("main section h2 a"), 4);
  await countEquals(page.locator('main a[href^="https://github.com/dicnunz/"][aria-label$=" source"]'), 4);
}

async function boundary(page) {
  assert.equal(await page.title(), "Import Graph for TypeScript and JavaScript");
  await page.getByRole("link", { name: "Import Graph report workspace", exact: true }).waitFor({ state: "visible" });
  const modules = page.locator(".module-table tbody tr");
  const query = page.getByRole("searchbox", { name: "Search modules or import specifiers" });
  await textEquals(page.locator(".result-count"), "9 of 9 nodes · 10 edges");
  await query.fill("no-match-for-browser-smoke");
  await textEquals(page.locator(".result-count"), "0 of 9 nodes · 0 edges");
  await page.getByText("No modules in this view", { exact: true }).waitFor({ state: "visible" });
  await countEquals(modules, 0);
  await query.fill("");
  await textEquals(page.locator(".result-count"), "9 of 9 nodes · 10 edges");
  await countEquals(modules, 9);
  await page.locator(".finding-list").getByRole("button", { name: /Cross-feature fan-out from src\/features\/checkout/ }).click();
  await page.getByRole("button", { name: "Isolate finding in graph", exact: true }).click();
  await textEquals(page.locator(".result-count"), "5 of 9 nodes · 4 edges");
  await page.getByRole("group", { name: /^file dependency graph: 5 nodes and 4 edges\./ }).waitFor({ state: "visible" });
  await countEquals(modules, 5);
  assert.deepEqual(await modules.locator("td:first-child button > span:nth-child(2)").allTextContents(), [
    "src/features/auth/index.ts",
    "src/features/checkout/submit-order.ts",
    "src/features/finance/index.ts",
    "src/features/marketing/index.ts",
    "src/features/support/index.ts",
  ]);
}

async function counterexample(page) {
  assert.equal(await page.title(), "Property Check · saved report");
  const link = page.getByRole("link", { name: "Download JSON", exact: true });
  const response = await page.request.get(new URL(await link.getAttribute("href"), page.url()).href);
  assert.equal(response.status(), 200, "Saved report JSON must be downloadable");
  const report = await response.json();
  assert.equal(report.cases.length, 1);
  const entry = report.cases[0];
  assert.equal(entry.status, "fail");
  await eventually(async () => assert.equal((await page.locator(".status-fail").textContent()).trim(), "Failed"));
  const metrics = await page.locator(".metrics > div").evaluateAll((elements) => Object.fromEntries(elements.map((element) => [element.querySelector("dt").textContent, element.querySelector("dd").textContent])));
  assert.deepEqual(metrics, { Seed: String(entry.seed), "Failed on run": String(entry.numRuns), "Accepted shrinks": String(entry.numShrinks), "Shrink path": entry.counterexamplePath });
  for (const [label, value] of [["Failing input", entry.failingInput.json], ["Expected", entry.expected.value.json], ["Actual", entry.actual.value.json]]) {
    const panel = page.locator(".code-frame").filter({ has: page.getByText(label, { exact: true }) });
    assert.deepEqual(JSON.parse(await panel.locator("pre").textContent()), value, `${label} must match the saved report`);
  }
  await textEquals(page.locator(".replay-section pre"), entry.rerunCommand);
  await countEquals(page.locator(".details-section tbody tr"), entry.shrinkTrace.length);
  await page.getByText(/Saved report\. Run and replay tests in the local app\./).waitFor({ state: "visible" });
}

async function pixelmelt(page) {
  assert.equal(await page.title(), "Falling Sand");
  const title = page.getByRole("heading", { name: "Falling Sand", exact: true });
  await countEquals(page.getByRole("link", { name: "Falling Sand home" }), 0);
  await page.keyboard.press("Tab");
  assert.ok(await page.getByRole("button", { name: "Open scene", exact: true }).evaluate((element) => element === document.activeElement));
  const canvas = page.getByLabel("Material simulation canvas", { exact: true });
  await canvas.waitFor({ state: "visible" });
  await textEquals(page.getByTestId("tick-count"), "0");
  await textEquals(page.locator(".simulation-state"), "Paused");
  const pixels = await canvas.evaluate((element) => {
    const data = element.getContext("2d").getImageData(0, 0, element.width, element.height).data;
    const colors = new Set();
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] > 0) colors.add(`${data[index]},${data[index + 1]},${data[index + 2]}`);
    }
    return { width: element.width, height: element.height, colors: colors.size };
  });
  assert.ok(pixels.width > 0 && pixels.height > 0 && pixels.colors > 1, `Initial material canvas is blank or unpainted: ${JSON.stringify(pixels)}`);
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await textEquals(page.getByTestId("tick-count"), "1");
  await title.click();
  await textEquals(page.getByTestId("tick-count"), "1");
  await textEquals(page.locator(".simulation-state"), "Paused");
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await textEquals(page.getByTestId("tick-count"), "2");

  const save = async () => {
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save scene", exact: true }).click();
    const file = await downloaded;
    assert.match(file.suggestedFilename(), /^pixelmelt-.+\.pixelmelt$/);
    const filePath = await file.path();
    assert.ok(filePath, "Scene export must produce a downloadable file");
    return { filePath, scene: JSON.parse(await readFile(filePath, "utf8")) };
  };
  const saved = await save();
  assert.equal(saved.scene.snapshot.tick, 2);
  const painted = await canvas.evaluate((element) => element.toDataURL());
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await textEquals(page.getByTestId("tick-count"), "0");
  await page.getByLabel("Open saved scene", { exact: true }).setInputFiles(saved.filePath);
  await page.getByRole("status").filter({ hasText: "Scene restored at tick 2." }).waitFor({ state: "visible" });
  await textEquals(page.getByTestId("tick-count"), "2");
  await textEquals(page.locator(".simulation-state"), "Paused");
  await eventually(async () => assert.equal(await canvas.evaluate((element) => element.toDataURL()), painted, "Restoring a scene must restore the rendered materials"));
  assert.deepEqual((await save()).scene, saved.scene, "Export after restore must preserve the complete scene, base image, seed and settings");

  await page.getByLabel("Open saved scene", { exact: true }).setInputFiles({
    name: "broken.pixelmelt", mimeType: "application/json", buffer: Buffer.from("{broken"),
  });
  await page.getByRole("alert").filter({ hasText: "This file is not valid scene JSON." }).waitFor({ state: "visible" });
  await textEquals(page.getByTestId("tick-count"), "2");
  await textEquals(page.locator(".simulation-state"), "Paused");
  assert.deepEqual((await save()).scene, saved.scene, "A rejected file must leave the previous scene intact");
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await textEquals(page.getByTestId("tick-count"), "3");
}

async function mission(page) {
  assert.equal(await page.title(), "Codex Sessions · Example workspace");
  await page.getByText(/April 2026 experiment/).waitFor({ state: "visible" });
  await countEquals(page.locator("[data-lane-state]:visible"), 7);
  await page.getByRole("button", { name: "Needs review", exact: true }).click();
  await textEquals(page.locator("#lane-count"), "1 lane");
  await countEquals(page.locator("[data-lane-state]:visible"), 1);
  await page.locator('[data-lane-state="stale"]').waitFor({ state: "visible" });
  const copy = page.getByRole("button", { name: "Copy claim command" });
  assert.ok(await copy.isDisabled(), "An empty owner must not create a claim command");
  await page.getByLabel("Surface", { exact: true }).selectOption("DESKTOP");
  await page.getByLabel("Session owner", { exact: true }).fill("CI REVIEW");
  await page.getByLabel("What are you doing?", { exact: true }).fill("Review Nic's demo");
  await page.getByLabel("Lease (seconds)", { exact: true }).fill("600");
  assert.equal(await page.getByLabel("Generated claim command", { exact: true }).inputValue(), "/Users/example/Developer/codex-mission-control/cmc --hub '/Users/example/Codex Mission Control' claim DESKTOP 'CI REVIEW' 'Review Nic'\"'\"'s demo' --ttl 600");
  assert.ok(await copy.isEnabled(), "Valid input must enable copying the generated command");
}

async function crumby(page) {
  const vertices = page.locator("#diagram button.vertex");
  await countEquals(vertices, 18);
  await textEquals(page.locator("#count"), "0 of 262,144 colorings work.");
  const toggle = page.locator("#toggle");
  await textEquals(toggle, "Remove h₂");
  await toggle.click();
  await countEquals(vertices, 17);
  await textEquals(page.locator("#count"), "28 of 131,072 colorings work.");
  const status = page.locator("#status");
  await textEquals(status, "All three rules hold. Solution 1 of 28.");
  await page.locator("#next").click();
  await page.locator("#next").click();
  await textEquals(status, "All three rules hold. Solution 3 of 28.");
  await page.locator("#reset").click();
  await textEquals(status, "All three rules hold. Solution 1 of 28.");
  await toggle.click();
  await countEquals(vertices, 18);
  assert.match(await status.innerText(), /f₂/);
}

async function certificate(page) {
  const status = page.locator("#status");
  await textEquals(status, "Released witness: all three coloring rules hold.");
  await countEquals(page.locator("#vertices button"), 17);
  await countEquals(page.locator("#graph .edge"), 24);
  await page.locator("#vertices").getByRole("button", { name: "Vertex 0, blue. Change color.", exact: true }).click();
  await eventually(async () => assert.match(await status.innerText(), /^This coloring breaks [1-9]/));
  assert.match(await page.locator("#violations").innerText(), /four-vertex path/);
  assert.equal(await page.locator("#vertices").getByRole("button", { name: "Vertex 0, red. Change color.", exact: true }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await textEquals(status, "Released witness: all three coloring rules hold.");
  await page.locator("#vertices").getByRole("button", { name: "Vertex 0, blue. Change color.", exact: true }).click();
  await page.getByRole("button", { name: "Restore witness", exact: true }).click();
  await textEquals(status, "Released witness: all three coloring rules hold.");
  await countEquals(page.locator("#violations li"), 0);
  assert.equal(await page.locator("#vertices").getByRole("button", { name: "Vertex 0, blue. Change color.", exact: true }).getAttribute("aria-pressed"), "false");
}

async function asyncio(page) {
  const scenarios = page.locator(".scenario");
  await countEquals(scenarios, 2);
  for (const [index, label] of ["Semaphore(1) + to_thread", "ThreadPoolExecutor(1)"].entries()) {
    const scenario = scenarios.nth(index);
    assert.equal(await scenario.getByRole("table").isVisible(), false, "Ledger starts collapsed");
    await scenario.locator("summary").click();
    await scenario.getByRole("table", { name: `${label}: measured event ledger`, exact: true }).waitFor({ state: "visible" });
    await countEquals(scenario.locator("tbody tr"), 12);
    await scenario.getByRole("cell", { name: "Awaiter cancelled", exact: true }).waitFor({ state: "visible" });
    await countEquals(scenario.getByRole("cell", { name: "Blocking call finished", exact: true }), 2);
    await textEquals(scenario.locator(".peak strong"), String(index === 0 ? 2 : 1));
  }
}

async function recordedResults(page, count, start = 0) {
  const choice = page.locator("#choice");
  const position = page.locator("#position");
  const caption = page.locator("#caption");
  await countEquals(choice.locator("option"), count);
  assert.equal(await choice.inputValue(), String(start));
  const initial = await caption.textContent();
  const next = page.getByRole("button", { name: "Next result", exact: true });
  await next.click();
  assert.equal(await choice.inputValue(), String(start + 1));
  assert.notEqual(await caption.textContent(), initial);
  await imagesLoad(page);
  await choice.selectOption(String(count - 1));
  assert.equal(await position.inputValue(), String(count - 1));
  assert.ok(await next.isDisabled());
  await imagesLoad(page);
  await position.press("Home");
  assert.equal(await choice.inputValue(), "0");
  if (start === 0) assert.equal(await caption.textContent(), initial);
  await imagesLoad(page);
}

async function apollo(page) {
  await textEquals(page.locator("#R1"), "01406");
  await recordedResults(page, 36, 29);
  await textEquals(page.locator("#R1"), "");
  for (const [jump, index] of [["entry", 9], ["failure", 13], ["alarm", 18], ["readout", 29]]) {
    await page.locator("#" + jump).click();
    assert.equal(await page.locator("#choice").inputValue(), String(index));
    await textEquals(page.locator("#R1"), jump === "readout" ? "01406" : "");
  }
}

async function voyager(page) {
  await recordedResults(page, 156);
  await page.locator("#inspection summary").click();
  await page.locator("#scan").press("Home");
  await textEquals(page.locator("#scan-label"), "Scan 1 of 512");
  const first = await page.locator("#reset").innerText();
  await page.locator("#scan").press("End");
  await textEquals(page.locator("#scan-label"), "Scan 512 of 512");
  assert.notEqual(await page.locator("#reset").innerText(), first);
}

async function eht(page) {
  await recordedResults(page, 8);
  for (const index of [5, 6, 7, 0]) {
    await page.locator("#choice").selectOption(String(index));
    assert.equal(await page.locator("#visual").isVisible(), index < 6);
    assert.equal(await page.locator("#empty").isVisible(), index >= 6);
    if (index >= 6) await textEquals(page.locator("#chi"), "No fit");
  }
}

async function quartet(page) {
  await recordedResults(page, 72);
  await textEquals(page.locator("#strict"), "47.04%");
  const audio = page.locator("#performance");
  await eventually(async () => {
    const duration = await audio.evaluate((element) => element.duration);
    assert.ok(duration > 330 && duration < 350, "The full synthesized performance must load");
  });
}

async function mars(page) {
  await textEquals(page.locator("#depth"), "4.62 m");
  await textEquals(page.locator("#shift"), "49.875 px");
  const probe = page.locator("#probe");
  await probe.press("ArrowRight");
  await textEquals(page.locator("#pixel"), "523, 407");
  await probe.click({ position: { x: 2, y: 2 } });
  await textEquals(page.locator("#depth"), "Unknown");
  await page.getByRole("button", { name: "Boulder", exact: true }).click();
  await textEquals(page.locator("#pixel"), "522, 407");
  await page.locator('[data-mode="disparity"]').click();
  assert.ok(await page.locator("#disparity").isVisible());
  await page.locator('[data-mode="terrain"]').click();
  const terrain = page.locator("#terrain");
  await terrain.waitFor({ state: "visible" });
  const frame = () => terrain.evaluate((element) => element.toDataURL().length);
  await eventually(async () => assert.ok(await frame() > 50000, "The terrain must be painted"));
  const before = await frame();
  await page.locator("#align").click();
  assert.equal(await page.locator("#angle").inputValue(), "0");
  await eventually(async () => assert.notEqual(await frame(), before));
}

async function vehicle(page) {
 const range=page.locator('#sample');
 const read=page.locator('#reading');
 const before=await read.textContent();
 await page.getByRole('button',{name:'Next',exact:true}).click();
 assert.notEqual(await read.textContent(),before);
 await page.getByRole('button',{name:'First impact sample',exact:true}).click();
 assert.match(await read.textContent(),/km\/h/);
}
async function hiddenLeaf(page) {
 await countEquals(page.locator('figure img'),2);
 await page.getByRole('heading',{name:'Controls',exact:true}).waitFor({state:'visible'});
}
const pages = [
  { name: "selected-work", route: "/demos/", heading: "Selected work", run: selectedWork },
 {name:'vehicle-physics',route:'/demos/vehicle-physics/',heading:'Vehicle Physics',run:vehicle},
 {name:'hidden-leaf',route:'/demos/hidden-leaf/',heading:'Hidden Leaf',run:hiddenLeaf},
  { name: "quartet-recovery", route: "/demos/quartet-recovery/", heading: "Quartet Recovery", run: quartet },
  { name: "apollo-guidance", route: "/demos/apollo-guidance/", heading: "Apollo Guidance", run: apollo },
  { name: "mars-stereo", route: "/demos/mars-stereo/", heading: "Mars Stereo", run: mars },
  { name: "eht-imaging", route: "/demos/eht-imaging/", heading: "EHT Imaging", run: eht },
  { name: "golden-record", route: "/demos/golden-record/", heading: "Golden Record", run: voyager },
  { name: "home", route: "/", heading: "Nicholas Dunzelman", run: homepage },
  { name: "boundary-atlas", route: "/demos/boundary-atlas/", heading: "ts-cross-feature-portal", run: boundary },
  { name: "counterexample", route: "/demos/counterexample/", heading: "Chunk preserves all values", run: counterexample },
  { name: "pixelmelt", route: "/demos/pixelmelt/", heading: "Falling Sand", run: pixelmelt },
  { name: "mission-control", route: "/demos/mission-control/", heading: "Codex Sessions", run: mission },
  { name: "crumby", route: "/demos/crumby/", heading: "Crumby coloring", run: crumby },
  { name: "certificate", route: "/demos/crumby/certificate-inspector.html", heading: "Crumby coloring", run: certificate },
  { name: "asyncio", route: "/demos/asyncio/", heading: "The awaiter stops. The worker keeps going.", run: asyncio },
];

await mkdir(artifacts, { recursive: true });
const server = createServer((request, response) => { void serve(request, response); });
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
const origin = `http://127.0.0.1:${server.address().port}`;
const results = [];
let browser;

try {
  browser = await chromium.launch();
  for (const { name: viewportName, ...options } of viewports) {
    for (const target of pages) {
      const name = `${viewportName}-${target.name}`;
      const context = await browser.newContext({ ...options, deviceScaleFactor: 1, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(timeout);
      const issues = [];
      page.on("pageerror", (error) => issues.push(`Runtime: ${error.message}`));
      page.on("console", (message) => { if (message.type() === "error") issues.push(`Console: ${message.text()}`); });
      page.on("requestfailed", (request) => issues.push(`Request: ${request.url()} ${request.failure()?.errorText}`));
      page.on("response", (response) => { if (response.status() >= 400) issues.push(`HTTP ${response.status()}: ${response.url()}`); });
      const result = { name, route: target.route, viewport: options.viewport, status: "passed", checks: [], issues };
      let step = "page identity";
      try {
        const response = await page.goto(`${origin}${target.route}`, { waitUntil: "load" });
        assert.equal(response?.status(), 200);
        assert.equal(new URL(page.url()).pathname, target.route);
        await page.getByRole("heading", { level: 1, name: target.heading, exact: true }).waitFor({ state: "visible" });
        assert.ok((await page.title()).trim(), "Page title must not be empty");
        assert.equal(await page.locator("vite-error-overlay, nextjs-portal").count(), 0, "No framework error overlay");
        result.checks.push(step);
        step = "images load";
        await imagesLoad(page);
        result.checks.push(step);
        step = "initial page fits viewport";
        await noOverflow(page);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await page.screenshot({ path: path.join(artifacts, `${name}-initial.png`), fullPage: true });
        result.checks.push(step);
        step = "demo behavior";
        await target.run(page);
        result.checks.push(step);
        step = "page fits after interaction";
        await noOverflow(page);
        result.checks.push(step);
        if (target.name !== "home") await page.screenshot({ path: path.join(artifacts, `${name}-interaction.png`), fullPage: true });
        step = "runtime and asset health";
        assert.deepEqual(issues, [], "Page must have no runtime errors or failed asset requests");
        result.checks.push(step);
        console.log(`PASS ${name}: ${result.checks.join(", ")}`);
      } catch (error) {
        result.status = "failed";
        result.failedStep = step;
        result.error = error.stack || String(error);
        console.error(`FAIL ${name} (${step}): ${result.error}`);
        await page.screenshot({ path: path.join(artifacts, `${name}-failure.png`), fullPage: true }).catch(() => {});
        await writeFile(path.join(artifacts, `${name}-failure.html`), await page.content().catch(() => "")).catch(() => {});
      } finally {
        results.push(result);
        await context.close();
        await writeFile(path.join(artifacts, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
      }
    }
  }
} finally {
  if (browser) await browser.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

const failures = results.filter((result) => result.status === "failed");
console.log(`${results.length - failures.length}/${pages.length * viewports.length} page/viewport checks passed. Evidence: ${artifacts}`);
if (failures.length > 0 || results.length !== pages.length * viewports.length) process.exitCode = 1;
