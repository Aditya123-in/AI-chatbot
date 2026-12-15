// Run with: npm test   (no API keys or database needed)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { extractPageTexts, findPagesWithImages, planPages, looksLikeTable, loadPdf, extractSinglePagePdf } from "../lib/pdfPages.js";

const fixture = fs.readFileSync(new URL("./fixtures/mixed.pdf", import.meta.url));
// mixed.pdf: p1 plain text, p2 revenue table, p3 scanned image (no text), p4 text + bar chart

test("text is extracted per page with correct page numbers", async () => {
  const pages = await extractPageTexts(fixture);
  assert.equal(pages.length, 4);
  assert.deepEqual(pages.map((p) => p.pageNumber), [1, 2, 3, 4]);
  assert.match(pages[0].text, /Retrieval-augmented generation/);
  assert.match(pages[1].text, /Quarterly revenue/);
  assert.equal(pages[2].text, ""); // scanned page has no text layer
});

test("pages with large images are detected", async () => {
  const images = await findPagesWithImages(await loadPdf(fixture));
  assert.deepEqual([...images].sort(), [3, 4]);
});

test("table heuristic", () => {
  assert.equal(looksLikeTable("Quarter Revenue Growth\nQ1 2024 1,200 3.4%\nQ2 2024 1,350 12.5%\nQ3 2024 1,410 4.4%\nQ4 2024 1,690 19.9%"), true);
  assert.equal(looksLikeTable("This is a normal paragraph.\nIt mentions 2024 once.\nNothing tabular here."), false);
});

test("auto plan sends only scanned, table and figure pages to vision", async () => {
  const texts = await extractPageTexts(fixture);
  const plan = planPages(texts, await findPagesWithImages(await loadPdf(fixture)), { mode: "auto" });
  assert.deepEqual(plan.map((p) => p.useVision), [false, true, true, true]);
  assert.ok(plan[1].reasons.includes("table"));
  assert.ok(plan[2].reasons.includes("scanned"));
  assert.ok(plan[3].reasons.includes("figure"));
});

test("off and all modes", async () => {
  const texts = await extractPageTexts(fixture);
  assert.ok(planPages(texts, new Set([3, 4]), { mode: "off" }).every((p) => !p.useVision));
  assert.ok(planPages(texts, new Set(), { mode: "all" }).every((p) => p.useVision));
});

test("vision page limit keeps scanned pages first", () => {
  const texts = [
    { pageNumber: 1, text: "" },                        // scanned
    { pageNumber: 2, text: "x".repeat(500) },          // figure
    { pageNumber: 3, text: "" },                        // scanned
  ];
  const plan = planPages(texts, new Set([2]), { mode: "auto", maxVisionPages: 2 });
  assert.deepEqual(plan.map((p) => p.useVision), [true, false, true]);
});

test("a single page can be cut out as its own PDF", async () => {
  const doc = await loadPdf(fixture);
  const single = await loadPdf(await extractSinglePagePdf(doc, 2));
  assert.equal(single.getPageCount(), 1);
});
