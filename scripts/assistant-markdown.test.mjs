import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = fs.readFileSync(
  new URL("../mobile/utils/assistantMarkdown.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const formatter = {};
vm.runInNewContext(compiled, { exports: formatter });
const parseAssistantMarkdown = (text) =>
  JSON.parse(JSON.stringify(formatter.parseAssistantMarkdown(text)));

test("assistant headings, emphasis, lists and separators are parsed into display blocks", () => {
  const blocks = parseAssistantMarkdown(
    "### **Technique & Execution**\n* **The Release:** Drive it down.\n---\n1. **Target:** Hit the cone.",
  );
  assert.deepEqual(blocks, [
    {
      type: "heading",
      level: 3,
      parts: [{ text: "Technique & Execution", bold: true }],
    },
    {
      type: "list-item",
      marker: "•",
      parts: [
        { text: "The Release:", bold: true },
        { text: " Drive it down." },
      ],
    },
    { type: "rule" },
    {
      type: "list-item",
      marker: "1.",
      parts: [{ text: "Target:", bold: true }, { text: " Hit the cone." }],
    },
  ]);
});

test("assistant paragraphs retain readable text and remove inline Markdown markers", () => {
  const blocks = parseAssistantMarkdown(
    "Keep your *wrist firm* and release the **ball**.\nTrust your rhythm.",
  );
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "paragraph");
  assert.deepEqual(blocks[0].parts, [
    { text: "Keep your " },
    { text: "wrist firm", italic: true },
    { text: " and release the " },
    { text: "ball", bold: true },
    { text: ". Trust your rhythm." },
  ]);
});
