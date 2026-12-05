import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync('src/scripts/catalog.ts', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');
const create = saved => {
  const hero = {textContent: '', setAttribute(key, value) {this[key] = value;}};
  const social = {textContent: '', setAttribute() {}};
  const storage = new Map(saved ? [['alexov-youtube-subscribers', JSON.stringify(saved)]] : []);
  const context = vm.createContext({
    PRODUCTS: [], Intl, Date, AbortSignal,
    document: {
      getElementById: () => null,
      querySelectorAll: selector => selector.startsWith('[data-i18n="social') ? [social] : [hero],
    },
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    fetch: async () => {throw new Error('offline');},
  });
  vm.runInContext(ts.transpile(source), context);
  return {context, hero, social, storage};
};

const first = create();
vm.runInContext("renderCatalog('en')", first.context);
assert.equal(first.hero.textContent, '≈6,520');
assert.ok(first.hero.title.includes('Historical fallback'));
await vm.runInContext("refreshSubscribers(() => 'en')", first.context);
assert.equal(first.hero.textContent, '≈6,520');

const returning = create({count: 6570, updatedAt: 1800000000});
await vm.runInContext("refreshSubscribers(() => 'en')", returning.context);
assert.equal(returning.hero.textContent, '≈6,570');
returning.context.fetch = async () => Response.json({count: 6520, updatedAt: null, stale: true, source: 'fallback'});
await vm.runInContext("refreshSubscribers(() => 'en')", returning.context);
assert.equal(returning.hero.textContent, '≈6,570');
returning.context.fetch = async () => Response.json({count: 6580, updatedAt: 1800000060, stale: false});
await vm.runInContext("refreshSubscribers(() => 'en')", returning.context);
assert.equal(returning.hero.textContent, '6,580');
assert.equal(JSON.parse(returning.storage.get('alexov-youtube-subscribers')).count, 6580);
vm.runInContext("renderCatalog('uk')", returning.context);
assert.ok(returning.social.textContent.includes('підписників'));
returning.context.fetch = async () => Response.json({count: null});
await vm.runInContext("refreshSubscribers(() => 'en')", returning.context);
assert.equal(returning.hero.textContent, '≈6,580');
console.log('PASS: initial fallback, offline last-known value, stale response preservation, update and language switch');
