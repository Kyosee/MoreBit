import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const art = path.dirname(fileURLToPath(import.meta.url));
const generator = path.join(homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs');
const results = [];
for (const name of ['cat-play-16', 'otter-play-16', 'rabbit-happy-lop-16']) {
  const destination = path.join(art, 'source', `${name}.png`);
  if (existsSync(destination)) continue;
  const output = spawnSync(process.execPath, [
    generator, 'generate',
    '--prompt-file', path.join(art, 'prompts', `${name}.txt`),
    '--size', '2048*2048',
    '--out', destination,
    '--timeout', '1200',
  ], { encoding: 'utf8', windowsHide: true, timeout: 1_230_000 });
  const status = output.stderr?.match(/HTTP (\d+)/)?.[1];
  const result = {
    name,
    output: `art/source/${name}.png`,
    success: output.status === 0,
    saved: existsSync(destination),
    httpStatus: status ? Number(status) : null,
    error: output.status === 0 ? null : /fetch failed/.test(output.stderr) ? 'fetch failed'
      : /超时/.test(output.stderr) ? 'request timed out' : 'generation failed',
  };
  results.push(result);
  writeFileSync(path.join(art, 'play-generation-results.json'), JSON.stringify(results, null, 2), 'utf8');
  console.log(JSON.stringify(result));
}
