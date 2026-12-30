import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { withShareAddress } from './share-address.mjs';

const read = (path) => readFileSync(new URL(`../mobile/${path}`, import.meta.url), 'utf8');
const load = (path) => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, URL });
  return exports;
};
const content = load('components/landing/content.ts');
const words = JSON.stringify(content);

test('the Android download shows only for a full https link', () => {
  const { androidAppUrl } = load('utils/androidApp.ts');
  for (const value of [undefined, '', '  ', 'soon', 'http://example.com/a.apk', 'javascript:alert(1)']) assert.equal(androidAppUrl(value), null);
  assert.equal(androidAppUrl(' https://example.com/a.apk '), 'https://example.com/a.apk');
});

test('the Android app keeps its own welcome screen', () => {
  assert.match(read('app/(auth)/welcome.tsx'), /components\/ui\/WelcomeScene"/);
  assert.match(read('components/ui/WelcomeScene.tsx'), /from "react-native-reanimated"/);
  assert.doesNotMatch(read('components/ui/WelcomeScene.tsx'), /landing/);
});

test('the website says what is true: Lahore, pay at the venue, demo listings', () => {
  assert.match(words, /Only Lahore for now/);
  assert.match(words, /You pay at the venue/);
  assert.match(words, /The listings are demos/);
  assert.match(read('components/ui/WelcomeScene.web.tsx'), /Based on the original project by Zaeem Afzal/);
});

test('every picture exists and stays small', () => {
  for (const name of [...content.SCREENS.map((s) => `${s.file}.webp`), 'calendar.webp', 'hero.webp', 'share.jpg']) {
    const file = new URL(`../mobile/public/site/${name}`, import.meta.url);
    assert.ok(existsSync(file), name);
    assert.ok(statSync(file).size < 200_000, `${name} is too large`);
  }
});

test('shared links have a title, a description and a picture with a full address', () => {
  const html = read('public/index.html');
  assert.match(html, /<title>Maidaan: .+<\/title>/);
  assert.match(html, /name="description" content=".{50,160}"/);
  assert.match(withShareAddress(html, 'maidaan.example.com'), /og:image" content="https:\/\/maidaan\.example\.com\/site\/share\.jpg"/);
  for (const host of [undefined, '', 'bad host"><script>']) assert.equal(withShareAddress(html, host), html);
  assert.match(read('package.json'), /expo export --platform web && node \.\.\/scripts\/share-address\.mjs dist\/index\.html/);
});
