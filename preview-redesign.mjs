import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (telegram_id TEXT PRIMARY KEY)');
for (const file of [
  '0007_catalog_and_subscribers', '0008_products_and_variants', '0014_black_shield',
  '0019_product_broadcasts', '0020_gta_keychain', '0022_gta_keychain_colors',
  '0024_keychain_photos_and_price', '0025_keychain_price_100',
]) {
  db.exec(readFileSync(`migrations/${file}.sql`, 'utf8'));
}
const variants = db.prepare('SELECT details FROM product_variants WHERE product_id=? ORDER BY position');
const products = db.prepare('SELECT id, details FROM products WHERE hidden=0 ORDER BY rowid').all()
  .map(row => ({
    ...JSON.parse(row.details),
    colorVariants: variants.all(row.id).map(variant => JSON.parse(variant.details)),
  }));
db.close();

const root = resolve('dist');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
};
const port = 4327;
createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/api/catalog') {
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ products }));
  }
  if (pathname.startsWith('/api/') || pathname.startsWith('/_worker')) {
    return response.writeHead(404).end();
  }
  try {
    const route = decodeURIComponent(pathname.slice(1));
    const file = resolve(root, !route || route.endsWith('/') ? route + 'index.html' : route);
    if (!file.startsWith(root + sep)) return response.writeHead(403).end();
    const bytes = readFileSync(file);
    response.writeHead(200, {
      'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': bytes.length,
    });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Alexov Shop preview: http://127.0.0.1:${port}/#catalog`));
