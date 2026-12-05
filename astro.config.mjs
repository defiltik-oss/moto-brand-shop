// Astro config: Tailwind CSS v4 is plugged in through its Vite plugin.
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { cp, readFile, writeFile } from 'node:fs/promises';

const ownerPreview = process.env.ALEXOV_OWNER_PREVIEW === '1';

const holidayRelease = process.env.ALEXOV_HOLIDAY_RELEASE === '1';

export default defineConfig({
  ...(ownerPreview ? { srcDir: './premium', outDir: './dist-owner-preview' } : holidayRelease ? {srcDir:'./holiday-release',outDir:'./dist'} : {}),
  integrations: [{
    name: 'owner-mascot-preview',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const image = await readFile(new URL('./assets/owner-preview/mascot.webp', import.meta.url));
        const workerPath = new URL('_worker.js', dir);
        const worker = await readFile(workerPath, 'utf8');
        const marker = "const OWNER_MASCOT_WEBP = '';";
        if (!worker.includes(marker)) throw new Error('Owner mascot preview marker missing from the Pages Worker');
        const previewMarker = 'const OWNER_PREVIEW = false;';
        if (!worker.includes(previewMarker)) throw new Error('Owner preview marker missing from the Pages Worker');
        let compiledWorker = worker
          .replace('const PUBLIC_HOLIDAY_FEATURES = false;', `const PUBLIC_HOLIDAY_FEATURES = ${holidayRelease};`)
          .replace(previewMarker, `const OWNER_PREVIEW = ${ownerPreview};`)
          .replace(marker, () => `const OWNER_MASCOT_WEBP = '${image.toString('base64')}';`);
        if (ownerPreview || holidayRelease) {
          const {privatePlateModule} = await import('./scripts/build-plate-printer.mjs');
          const printer = await privatePlateModule();
          compiledWorker = compiledWorker.replace('const platePrinter = null;', () => printer);
          const plate = JSON.parse(await readFile(new URL('./premium/plate.json', import.meta.url), 'utf8'));
          compiledWorker = compiledWorker.replace('const PREMIUM_PLATE = null;', () => 'const PREMIUM_PLATE = ' + JSON.stringify(plate) + ';');
          const productPath = new URL('./assets/catalog/fardriver-keychain.json', import.meta.url);
          const product = JSON.parse(await readFile(productPath, 'utf8'));
          const productMarker = 'const OWNER_PREVIEW_PRODUCT = null;';
          if (!compiledWorker.includes(productMarker)) throw new Error('Owner preview product marker missing from the Pages Worker');
          compiledWorker = compiledWorker.replace(productMarker, () =>
            `const OWNER_PREVIEW_PRODUCT = ${JSON.stringify(product)};`);
          if (ownerPreview) await writeFile(new URL('_routes.json', dir), JSON.stringify({ version: 1, include: ['/*'], exclude: [] }));
          if (ownerPreview || holidayRelease) await cp(new URL('./assets/owner-preview/profile/', import.meta.url), new URL('images/profile-preview/', dir), { recursive: true });
        }
        await writeFile(workerPath, compiledWorker);
      },
    },
  }],
  vite: {
    define: { __ALEXOV_PROFILE_LAB__: JSON.stringify(ownerPreview || holidayRelease), __ALEXOV_OWNER_PREVIEW__: JSON.stringify(ownerPreview) },
    plugins: [tailwindcss()],
  },
});
