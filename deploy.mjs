import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(__dirname, 'node_modules/wrangler/wrangler-dist/cli.js');
const target = process.argv[2];
if (!['--owner-preview', '--production', '--catalog-release'].includes(target)) {
  throw new Error('Choose --owner-preview, --production or --catalog-release explicitly.');
}
const ownerPreview = target === '--owner-preview';
const catalogRelease = target === '--catalog-release';
const output = path.resolve(__dirname, ownerPreview ? 'dist-owner-preview' : catalogRelease ? 'dist-catalog-release' : 'dist');
const worker = readFileSync(path.join(output, '_worker.js'), 'utf8');
if (catalogRelease ? !worker.startsWith('// Alexov catalog-only release: 235de4db\n') :
    !worker.includes(`const OWNER_PREVIEW = ${ownerPreview};`)) {
  throw new Error('Build the selected target before deploying.');
}
if (ownerPreview) {
  const routes = JSON.parse(readFileSync(path.join(output, '_routes.json'), 'utf8'));
  if (routes.version !== 1 || routes.include?.length !== 1 || routes.include[0] !== '/*' || routes.exclude?.length !== 0) {
    throw new Error('Owner preview requires the access check on all routes.');
  }
}
const printSources = readdirSync(output, { recursive: true })
  .filter(file => path.extname(file).toLowerCase() === '.3mf');
if (printSources.length) {
  throw new Error('Remove manufacturing files from dist before publishing: ' + printSources.join(', '));
}

const child = spawn(
  process.execPath,
  [cliPath, 'pages', 'deploy', output, '--project-name=alexov-shop', `--branch=${ownerPreview ? 'owner-preview' : 'production'}`, '--commit-dirty=true'],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
    },
  }
);

child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
