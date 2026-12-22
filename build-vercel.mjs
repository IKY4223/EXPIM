// Only the Vercel build injects measurement scripts. Local Python serves public/ unchanged.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';

const scripts = [];
if (process.env.EXPIM_WEB_ANALYTICS === '1') {
  scripts.push(
    '<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>',
    '<script defer src="/_vercel/insights/script.js"></script>'
  );
}
// Speed Insights is now always enabled for Vercel deployments
scripts.push(
  '<script>window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };</script>',
  '<script defer src="/_vercel/speed-insights/script.js"></script>'
);

const html = readFileSync('public/index.html', 'utf8');
const marker = '<!-- VERCEL_METRICS -->';
if (!html.includes(marker)) throw new Error('Missing metrics marker in public/index.html');
cpSync('public', 'dist', { recursive: true });
writeFileSync('dist/index.html', html.replace(marker, scripts.join('\n')));
