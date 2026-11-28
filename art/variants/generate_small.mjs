import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const root = path.dirname(fileURLToPath(import.meta.url))
const animals = JSON.parse(await readFile(path.join(root, 'animals.json'), 'utf8'))
const skill = path.join(os.homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs')

const selected = process.argv[2]
for (const animal of animals.filter(animal => selected ? animal.id === selected : animal.id !== 'siamese')) {
  const directory = path.join(root, animal.id)
  await mkdir(directory, { recursive: true })
  if ((await readdir(directory)).includes('small-source.png')) continue
  const bird = animal.kind === 'bird'
  const prompt = `Production pixel-art pet animation atlas, one animal only, same animal repeated in exactly SIXTEEN distinct authored poses.
Perfect regular FOUR COLUMNS by FOUR ROWS, square overall. Pure vivid MAGENTA #FF00FF background, no floor, shadows, text, lines, borders, labels or watermark. Each complete animal is centered within its own cell with generous empty margin. Same scale, marking and warm lighting in every pose.
Identity "${animal.name}": ${animal.identity}
Handcrafted crisp low-resolution PIXEL ART, cocoa one-pixel outlines, sharp square clusters, cream/honey/terracotta/sage/cocoa cozy palette. Character about 64 logical pixels tall, nearest-neighbor enlarged. Cute full-body companion, expressive eyes, all ears/tail/wings/feet visible, detailed identifiable breed shape.
ROW 1, four IDLE poses: 1 relaxed and alert, 2 head looks right while tail sways, 3 ${bird ? 'beak preens a raised wing, wing feathers clearly open' : 'one front paw raised to cheek grooming with visible pink tongue'}, 4 ${bird ? 'ruffles chest feathers and tilts head after preening' : 'paw rubs cheek, eyes shut in content blink, tail tip curls'}.
ROW 2, four HAPPY poses: 1 expectant crouch, 2 ${bird ? 'wings half open and toes push off' : 'front paws rise and hind legs push off'}, 3 joyful tiny hop at the peak ${bird ? 'with fully spread wings' : 'with lifted paws and smiling eyes'}, 4 soft landing with ${bird ? 'wings folding and crest lifted if cockatiel' : 'body squashed slightly and tail high'}.
ROW 3, four EAT poses, same small cream ceramic bowl in front: 1 looks down at bowl, 2 ${bird ? 'beak pecks seeds' : 'head lowered into bowl to take bite'}, 3 raises head chewing with closed happy eyes, 4 ${bird ? 'beak cracks a seed and tilts head' : 'licks lips with tiny pink tongue'}.
ROW 4, four LOCOMOTION poses, strict SIDE VIEW FACING RIGHT. ${bird ? 'Bird hop/low flight: 1 crouches with wings folded, 2 pushes off two toes with wings opening upward, 3 low-flight wing downstroke and extended authentic flight feathers, 4 lands with feet extended and wings folding. Long tail follows.' : 'Ordinary FOUR-LEGGED animal walking on ALL FOUR PAWS, HORIZONTAL torso, never stands upright on hind legs. 1 near front paw forward and far front paw backward, 2 passing pose near front paw lands while near hind paw lifts, 3 far front paw reaches forward while near front paw pushes back, 4 opposite passing pose with alternate hind paw forward. Visible four legs and distinct anatomical limb positions. No human arms or standing cat.'}
Each cell contains a visibly different pose. Do not merely duplicate or shift the sprite.`;
  const promptFile = path.join(directory, 'small-prompt.txt')
  await writeFile(promptFile, prompt)
  console.log(JSON.stringify({ id: animal.id, status: 'submitted', requested_size: '1*1' }))
  const child = spawn(process.execPath, [
    skill, 'generate', '--prompt-file', promptFile, '--size', '1*1',
    '--out', path.join(directory, 'small-source.png'), '--timeout', '1200',
  ], { stdio: 'inherit', windowsHide: true })
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  console.log(JSON.stringify({ id: animal.id, status: status === 0 ? 'saved' : 'failed', exit_code: status }))
  if (status !== 0) process.exitCode = 1
}
