import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const root = path.dirname(fileURLToPath(import.meta.url))
const animals = JSON.parse(await readFile(path.join(root, 'animals.json'), 'utf8'))
const skill = path.join(os.homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs')
const lane = Number(process.argv[2] ?? 0)
const maxCount = Number(process.argv[3] ?? 99)
const priority = ['ragdoll', 'maine', 'budgie', 'cockatiel', 'golden', 'silver', 'calico', 'corgi', 'collie', 'husky', 'cowcat']
const selected = process.argv[4]
const queue = selected ? [selected] : priority.filter((id, index) => index % 2 === lane).slice(0, maxCount)

for (const id of queue) {
  const animal = animals.find(animal => animal.id === id)
  const directory = path.join(root, id)
  await mkdir(directory, { recursive: true })
  if ((await readdir(directory)).includes('daily-source.png')) continue
  const bird = animal.kind === 'bird'
  const prompt = `A finished cohesive pixel-art animation atlas, ONE animal only in exactly TWENTY-FOUR distinct poses.
Strict regular FOUR columns by SIX rows, square canvas, all 24 cells identical dimensions. One full-body animal centered in each cell, generous margins, whole tail/ears/wings/feet visible. No frames overlap. Read left to right, top to bottom.
Pure uniform vivid MAGENTA #FF00FF chroma-key background, absolutely no text, digits, labels, borders, grid lines, ground, cast shadows, scenery, UI or watermark.
The character identity "${animal.name}": ${animal.identity}
Keep identical breed proportions and markings in all cells. Warm cozy meticulously crafted PIXEL ART, square clusters and cocoa one-pixel outline, rich cream/honey/terracotta/sage highlights, about 64 logical pixels tall enlarged cleanly. Detailed eyes, fur or feather structure, sharp pixel edges. The animal faces slightly RIGHT in front three-quarter view throughout, same camera and lighting.
FIRST TWO ROWS, frames1-8, a rich but natural IDLE performance:
1 calm attentive rest, eyes open; 2 slowly looks right, ${bird ? 'tail and crest sway' : 'tail tip curls upward'}; 3 looks left with head tilted; 4 ${bird ? 'opens one wing to display layered feathers' : 'lifts one front paw toward face'};
5 ${bird ? 'uses beak to preen the raised wing' : 'licks raised paw with tiny pink tongue'}; 6 ${bird ? 'beak combs wing feathers, head bent and feathers ruffled' : 'rubs paw across cheek and ear while eyes close'};
7 lowers ${bird ? 'wing and fluffs chest feathers' : 'paw and stretches shoulders gently'} with a slow blink; 8 returns near calm starting stance, head slightly up and ${bird ? 'tail settles' : 'tail relaxes'}.
MIDDLE TWO ROWS, frames9-16, HAPPY performance with real anticipation, takeoff and landing:
9 soft excited expression; 10 slight crouch; 11 ${bird ? 'toes push off, wings half open' : 'hind paws push off, front paws begin lifting'}; 12 rises into a little joyful hop;
13 hop peak, ${bird ? 'wings completely spread with individually visible flight-feather contours' : 'both front paws raised, ears perked and tail up'}, smiling closed eyes;
14 descends with ${bird ? 'wings doing downstroke and feet extended' : 'paws spread for contact'}; 15 touches down and body softly squashes; 16 settles upright, looking pleased, returning toward the starting posture.
LAST TWO ROWS, frames17-24, EATING performance. Same tiny cream ceramic bowl placed in front, bowl fully visible in every eating cell:
17 looks at food bowl; 18 neck begins leaning toward food; 19 ${bird ? 'hooked beak approaches seeds' : 'muzzle reaches bowl'}; 20 ${bird ? 'pecks seeds with beak lowest' : 'takes a bite with head lowered into bowl'};
21 raises head slightly, ${bird ? 'holds a small seed at beak' : 'cheeks a little full'}; 22 ${bird ? 'cracks seed with a tiny beak movement' : 'chews with content half-closed eyes'}; 23 ${bird ? 'wipes beak gently at bowl rim' : 'licks lips with a visible tiny pink tongue'}; 24 nearly upright, glances down preparing next bite.
All 24 frames must be separately authored new anatomical poses. No empty cells. No repeated cells. Do not shift the same picture to pretend animation. ${bird ? 'Authentic bird anatomy with two wings and two feet, correct hooked beak and long tapered tail.' : 'Authentic cat/dog anatomy with distinct front paws, muzzle, ears and tail. Keep markings stable.'}`;
  const promptFile = path.join(directory, 'daily-prompt.txt')
  await writeFile(promptFile, prompt)
  console.log(JSON.stringify({ id, status: 'daily-submitted', size: '1*1' }))
  const child = spawn(process.execPath, [
    skill, 'generate', '--prompt-file', promptFile, '--size', '1*1',
    '--out', path.join(directory, 'daily-source.png'), '--timeout', '1200',
  ], { stdio: 'inherit', windowsHide: true })
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  console.log(JSON.stringify({ id, status: status === 0 ? 'daily-saved' : 'daily-failed' }))
}
