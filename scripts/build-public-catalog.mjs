import { execFileSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Reconstructed locally and matched to production 235de4db's public HTML and JS.
const baseline = '8d0b11dd2cbddc8e074a6fbaacc4f742c72bbb95';
const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const target = path.join(root, 'dist-catalog-release');
const stage = mkdtempSync(path.join(root, '.catalog-release-stage-'));
const stamp = '// Alexov catalog-only release: 235de4db';

const load = file => readFileSync(path.join(root, file), 'utf8');
const staged = file => readFileSync(path.join(stage, file), 'utf8');
function write(file, contents) {
  writeFileSync(path.join(stage, file), contents);
}
function replace(file, before, after) {
  const input = staged(file);
  if (!input.includes(before)) throw new Error(`Release baseline mismatch in ${file}`);
  write(file, input.replace(before, () => after));
}
function copy(file) {
  const output = path.join(stage, file);
  mkdirSync(path.dirname(output), { recursive: true });
  cpSync(path.join(root, file), output);
}
function removeBuildFolder(folder) {
  if (existsSync(folder)) {
    const resolved = realpathSync(folder);
    if (path.dirname(resolved) !== root || resolved !== folder) throw new Error('Invalid catalog build folder');
    rmSync(resolved, { recursive: true });
  }
}

try {
  const archive = path.join(stage, 'production-baseline.zip');
  execFileSync('git', ['archive', '--format=zip', `--output=${archive}`, baseline,
    'src', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json'], { cwd: root, stdio: 'inherit' });
  execFileSync('tar', ['-xf', archive, '-C', stage], { cwd: root, stdio: 'inherit' });

  for (const file of [
    'src/scripts/catalog.ts', 'src/scripts/keychainViewer.ts', 'src/data/products.ts',
    'assets/catalog/fardriver-keychain.json', 'public/models/fardriver-keychain-v3.glb',
  ]) copy(file);

  const product = JSON.parse(load('assets/catalog/fardriver-keychain.json'));
  for (const { photos } of product.colorVariants) for (const url of photos) copy('public' + url);

  // Keep the partner card and its existing position relative to the GTA card.
  replace('src/scripts/catalog.ts', '  const featured = grid.querySelector(',
    `  const partner = grid.querySelector('#csu-promo-card');\n  const gta = grid.querySelector('[data-product-id="alexov-gta-keychain"]');\n  if (partner && gta) partner.after(gta);\n  const featured = grid.querySelector(`);

  const translationsFile = 'src/data/i18n.ts';
  const categoryKey = /^(  'product\.(?:scooter-shield-vst|stickerpack)\.category': ).*$/gm;
  const categories = [...load(translationsFile).matchAll(categoryKey)].map(match => match[0]);
  let translated = 0;
  write(translationsFile, staged(translationsFile).replace(categoryKey, () => categories[translated++]));
  if (translated !== 4 || categories.length !== 4) throw new Error('Unexpected catalog translations');

  replace('src/components/ProductCard.astro', 'bg-accent animate-pulse', 'bg-amber-400 animate-pulse');
  const cssFile = 'src/styles/global.css';
  const css = load(cssFile);
  const start = css.indexOf('.fardriver-switches {');
  const stop = css.indexOf('.product-card-switches button {', start);
  if (start < 0 || stop <= start) throw new Error('FarDriver gallery CSS missing');
  const cssBoundary = '.product-card-switches [hidden] { display: none; }';
  replace(cssFile, cssBoundary, cssBoundary + '\n' + css.slice(start, stop).trimEnd());
  const stock = '[data-catalog-status="in_stock"] .product-stock-badge { color: #10b981; }';
  replace(cssFile, stock, stock + '\n[data-catalog-status="coming_soon"] .product-stock-badge::before { color: #fbbf24; }');

  const astro = path.join(root, 'node_modules', 'astro', 'astro.js');
  execFileSync(process.execPath, [astro, 'build', '--root', stage], { cwd: root, stdio: 'inherit' });

  const html = staged('dist/index.html');
  if (!html.includes('csu-promo-ticker') || !html.includes('csu-promo-card') ||
      html.includes('holiday-snow') || html.includes('data-hero-mascot')) {
    throw new Error('Public catalog build changed the production page shell');
  }
  write('dist/_worker.js', stamp + '\n' + staged('dist/_worker.js'));
  removeBuildFolder(target);
  renameSync(path.join(stage, 'dist'), target);
  console.log('Catalog-only build ready in dist-catalog-release.');
} finally {
  removeBuildFolder(stage);
}
