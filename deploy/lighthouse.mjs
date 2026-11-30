// Run Lighthouse (mobile + desktop) against the live site and save the scores for /status.
//   node deploy/lighthouse.mjs https://rusyaidi.is-a.dev out.json
// Needs `npm i` in port_frontend (lighthouse is a dev dependency) and Chrome installed.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [url, out] = process.argv.slice(2);
if (!url || !out) { console.error('usage: node lighthouse.mjs <url> <out.json>'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', 'port_frontend', 'node_modules', 'lighthouse', 'cli', 'index.js');
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
  .find((p) => existsSync(p));
const dir = mkdtempSync(join(tmpdir(), 'lh-'));

function run(preset) {
  const file = join(dir, `${preset}.json`);
  const args = [cli, url, '--quiet', '--output=json', `--output-path=${file}`,
    '--only-categories=performance,accessibility,best-practices,seo', '--chrome-flags=--headless=new'];
  if (preset === 'desktop') args.push('--preset=desktop');
  execFileSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...(chrome ? { CHROME_PATH: chrome } : {}) } });
  const r = JSON.parse(readFileSync(file, 'utf8'));
  const score = (k) => Math.round((r.categories[k]?.score ?? 0) * 100);
  const metric = (k) => r.audits[k]?.displayValue ?? '';
  return {
    performance: score('performance'), accessibility: score('accessibility'), bestPractices: score('best-practices'), seo: score('seo'),
    lcp: metric('largest-contentful-paint'), cls: metric('cumulative-layout-shift'), tbt: metric('total-blocking-time'),
  };
}

const result = { url, at: new Date().toISOString(), lighthouse: '12.8.2', mobile: run('mobile'), desktop: run('desktop') };
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(`Lighthouse  mobile ${result.mobile.performance}/${result.mobile.accessibility}/${result.mobile.bestPractices}/${result.mobile.seo}` +
  `  desktop ${result.desktop.performance}/${result.desktop.accessibility}/${result.desktop.bestPractices}/${result.desktop.seo}`);
