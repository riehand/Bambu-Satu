import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { renderProbe } from './render.mjs';

const regular = await readFile('public/fonts/NotoSans-Regular.ttf');
const bold = await readFile('public/fonts/NotoSans-Bold.ttf');
const runs = [];
await mkdir('build/pdf-edge-probe', { recursive: true });
for (const pages of [2, 2, 2, 8]) {
  const start = performance.now(); const cpu = process.cpuUsage();
  const before = process.memoryUsage();
  const bytes = await renderProbe(regular, bold, pages);
  const usage = process.cpuUsage(cpu); const after = process.memoryUsage();
  runs.push({ pages, bytes: bytes.length, wallMs: Math.round(performance.now() - start),
    cpuMs: (usage.user + usage.system) / 1000, rssBefore: before.rss, rssAfter: after.rss,
    heapAfter: after.heapUsed, processLifetimeMaxRssKiB: process.resourceUsage().maxRSS,
    sha256: createHash('sha256').update(bytes).digest('hex') });
  await writeFile(`build/pdf-edge-probe/nonclinical-${pages}.pdf`, bytes);
}
const result = { runtime: process.version, platform: process.platform,
  warning: 'Node local measurements are NOT Supabase Edge CPU or memory acceptance.', runs };
await writeFile('build/pdf-edge-probe/local-results.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
