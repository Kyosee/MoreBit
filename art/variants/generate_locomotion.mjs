import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const root = path.dirname(fileURLToPath(import.meta.url))
const animals = JSON.parse(await readFile(path.join(root, 'animals.json'), 'utf8'))
const skill = path.join(os.homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs')
const birdOnly = process.argv.includes('--birds')
const startIndex = Number(process.argv.find(argument => /^--lane=\d$/.test(argument))?.slice(-1) ?? 0)
const selected = process.argv.find(argument => argument.startsWith('--id='))?.slice(5)
const queue = selected ? animals.filter(animal => animal.id === selected) : animals.filter(animal => birdOnly ? animal.kind === 'bird' : animal.kind !== 'bird')
  .filter((animal, index) => birdOnly || index % 2 === startIndex)

for (const animal of queue) {
  const directory = path.join(root, animal.id)
  await mkdir(directory, { recursive: true })
  if ((await readdir(directory)).includes('locomotion-source.png')) continue
  const bird = animal.kind === 'bird'
  const prompt = `ONE final pixel-art locomotion sheet. Exactly EIGHT unique consecutive frames of ONE ${bird ? 'BIRD' : 'FOUR-LEGGED ANIMAL'}, FOUR columns by TWO rows. Square canvas, equal cells, no grid lines, labels, text, shadows, floor or props. Pure vivid MAGENTA #FF00FF chroma-key background. One animal per cell, generous margins, entire tail/wings/ears/feet visible. Same character, same breed, same proportions and markings in every frame.
Identity "${animal.name}": ${animal.identity}
Handcrafted crisp square PIXEL ART, warm cozy cream/honey/terracotta/sage/cocoa colors, tiny clean pixel clusters and one-pixel cocoa outline, about 64 logical pixels tall. Detailed face and species anatomy, gentle expression. Consistent lighting.
All EIGHT frames in strict TRUE SIDE VIEW FACING RIGHT. The animal's head points RIGHT and tail points LEFT. ${bird ? 'Real bird wing and toe anatomy.' : 'The torso stays HORIZONTAL, with FOUR visible animal legs, head at the right/front and natural spine. Ordinary cat or dog. NEVER upright, NEVER sitting on hind legs, no human arms, no trousers, no human-like standing poses.'}
${bird ? `Eight authored wingbeats for LOW FLIGHT and HOP, in place: frame1 bird crouches with wings folded; frame2 legs push off, wings start to spread upward; frame3 wings rise overhead with separate long flight-feather tips; frame4 wings fully extended at top of stroke, body airborne and toes curled; frame5 powerful downstroke, wings broad and outward; frame6 wings near bottom of stroke, body level and tail extended; frame7 wings begin folding and toes extend for landing; frame8 feet touch down, wings nearly folded and head upright. Each frame shows different WING BONES, feather contours, foot and tail poses, not just moving a frozen bird. Cockatiel has tall yellow crest and orange cheek, budgie green body and black wing stripes.` : `Eight genuinely different quadrupedal WALK/TROT frames, in place, stable body center and shared foot baseline:
1 near foreleg extends forward, far foreleg extends backward, near hind leg backward, far hind leg forward.
2 near forepaw lands, far foreleg lifts, near hind knee bends forward, far hind paw supports.
3 near foreleg bears weight, far foreleg passes beneath chest, near hind leg swings under body.
4 far foreleg extends ahead, near foreleg begins pushing backward, near hind paw lands forward.
5 far forepaw lands, near foreleg extends backward, near hind leg bears weight, far hind knee bends.
6 far foreleg supports, near foreleg lifts, far hind paw swings forward, near hind paw pushes back.
7 near foreleg passes beneath chest, far foreleg pushes back, far hind paw lands.
8 near foreleg stretches toward its next landing, far foreleg begins its next lift, near hind knee comes forward.
Natural four-legged gait, paws truly alternate, joints bend, shoulders and hips move subtly, tail follows. Keep paws distinguishable and avoid foot sliding. Do not duplicate frames.`}`;
  const promptFile = path.join(directory, 'locomotion-prompt.txt')
  await writeFile(promptFile, prompt)
  console.log(JSON.stringify({ id: animal.id, status: 'locomotion-submitted', size: '1*1' }))
  const child = spawn(process.execPath, [
    skill, 'generate', '--prompt-file', promptFile, '--size', '1*1',
    '--out', path.join(directory, 'locomotion-source.png'), '--timeout', '1200',
  ], { stdio: 'inherit', windowsHide: true })
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  console.log(JSON.stringify({ id: animal.id, status: status === 0 ? 'locomotion-saved' : 'locomotion-failed' }))
}
