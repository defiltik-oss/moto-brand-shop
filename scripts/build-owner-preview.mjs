import { build } from 'astro';

process.env.ALEXOV_OWNER_PREVIEW = '1';
await build({});
