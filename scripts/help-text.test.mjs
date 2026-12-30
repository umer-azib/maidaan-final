import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const KNOWLEDGE = 'backend/src/rag/knowledge/';
const guide = read('mobile/components/guide/AppGuide.tsx');
const files = ['mobile/components/guide/AppGuide.tsx', 'mobile/components/landing/content.ts', 'docs/pilot/HUB-OWNER-ONBOARDING.md',
  ...readdirSync(new URL(KNOWLEDGE, root)).map((name) => KNOWLEDGE + name)];

test('no help text describes online checkout, an advance or a refund policy', () => {
  for (const file of files)
    assert.doesNotMatch(read(file), /upfront|sandbox|checkout|full-or-advance|keep-advance|required advance|cancellation (deadline|policy)/i, file);
});

test('the guide explains how the app works now', () => {
  for (const words of [/last one hour/, /pay at the venue/, /Nothing is paid online/, /within 90 seconds/, /approves the venue and each court/, /Contact support/, /The AI never books or cancels/])
    assert.match(guide, words);
});
