import {build} from 'astro';
process.env.ALEXOV_HOLIDAY_RELEASE='1';
await build({});
