import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const art = path.dirname(fileURLToPath(import.meta.url));
const generator = path.join(homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs');
const resultsFile = path.join(art, 'generation-results.json');
const results = existsSync(resultsFile) ? JSON.parse(readFileSync(resultsFile, 'utf8')) : [];
const names = [
  'otter-idle-16',
  'cat-happy-16', 'cat-eat-16',
  'rabbit-idle-16', 'rabbit-happy-16', 'rabbit-eat-16',
  'shiba-idle-16', 'shiba-happy-16', 'shiba-eat-16',
  'otter-happy-16', 'otter-eat-16',
];

function summarize(output, destination) {
  const status = output.stderr?.match(/HTTP (\d+)/)?.[1];
  let response = null;
  try {
    response = JSON.parse(output.stdout?.trim());
  } catch {}
  return {
    success: output.status === 0,
    exitCode: output.status,
    httpStatus: status ? Number(status) : null,
    saved: existsSync(destination),
    format: response?.format ?? null,
    bytes: response?.bytes ?? null,
    error: output.status === 0 ? null : /fetch failed/.test(output.stderr) ? 'fetch failed'
      : /超时/.test(output.stderr) ? 'request timed out' : 'generation failed',
  };
}

for (const name of names) {
  const destination = path.join(art, 'source', `${name}.png`);
  if (existsSync(destination) || results.some(result => result.name === name)) {
    console.log(JSON.stringify({ name, skipped: 'already saved or submitted' }));
    continue;
  }
  const output = spawnSync(process.execPath, [
    generator, 'generate',
    '--prompt-file', path.join(art, 'prompts', `${name}.txt`),
    '--size', '1*1',
    '--out', destination,
    '--timeout', '1200',
  ], { encoding: 'utf8', windowsHide: true, timeout: 1_230_000 });
  const result = { name, output: `art/source/${name}.png`, ...summarize(output, destination) };
  results.push(result);
  writeFileSync(resultsFile, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(result));
}
