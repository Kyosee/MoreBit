import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const root = path.dirname(fileURLToPath(import.meta.url))
const animals = JSON.parse(await readFile(path.join(root, 'animals.json'), 'utf8'))
const selected = process.argv[2] === 'all' ? '' : process.argv[2]
const lane = Number(process.argv[3] ?? 0)
const skill = path.join(os.homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs')
const queue = selected ? animals.filter(animal => animal.id === selected) : animals.filter((animal, index) => index % 2 === lane)
for (const animal of queue) {
  const directory = path.join(root, animal.id)
  await mkdir(directory, { recursive: true })
  if ((await readdir(directory)).includes('ready-source.png')) continue
  const bird = animal.kind === 'bird'
  const prompt = `Production pixel-art transition animation sheet, ONE animal repeated in exactly EIGHT consecutive poses in FOUR columns by TWO rows. Square canvas, equal cells, full body always visible, generous magenta margins. Pure uniform MAGENTA #FF00FF backdrop. NO text, grid, shadows, floor, props, FOOD BOWLS or objects. The same animal identity and markings in every cell.
Animal "${animal.name}": ${animal.identity}
Warm cozy handcrafted crisp PIXEL ART with clean cocoa outlines, cream/honey/sage/terracotta highlights, about 64 logical pixels of character height, no smooth gradient or blur.
This is a natural READY TO MOVE bridge ${bird ? 'from resting bird to poised right-facing hop/flight stance' : 'from FRONT-RIGHT seated rest into a RIGHT-FACING FOUR-PAW standing pose'}. Endpoints must be physically supported on feet, no floating. Same animal scale and common ground baseline.
${bird ? `Frame1 rests with folded wings, slightly front-right. Frame2 head turns fully right and toes shift. Frame3 leans forward and bends legs. Frame4 wing shoulders lift while wings are still mostly folded. Frame5 wings open slightly away from body, body crouches. Frame6 two feet push gently into a ready low stance, tail extends. Frame7 wings begin folding back as bird rises to side-facing poised stance. Frame8 stands stable facing right, both feet support, wings neatly folded, ready to hop. Authentic beak/crest/wing/tail anatomy. No mammal ears or paws.` : `Frame1 sits calmly front-right, front paws down, hindquarters on floor. Frame2 head turns a little further toward RIGHT and front paws shift. Frame3 leans chest forward supported by front paws. Frame4 places one hind paw underneath belly while pelvis begins rising. Frame5 lifts hips and rotates torso to the RIGHT; all paws visible. Frame6 extends into horizontal quadrupedal stance, weight shifts onto four paws. Frame7 adjusts near front paw forward a little, tail settles. Frame8 ordinary fully SIDE-FACING RIGHT FOUR-LEGGED standing animal, HORIZONTAL spine, all four paws touch baseline. The final pose is ready for a normal walk, never bipedal. Draw real leg joint motion and body rotation, not a crossfade.`}
All eight poses must differ anatomically. NO duplicate frames. NO species substitution, same coat, same eye color, same facial markings.`;
  const promptFile = path.join(directory, 'ready-prompt.txt')
  await writeFile(promptFile, prompt)
  console.log(JSON.stringify({ id: animal.id, status: 'ready-submitted' }))
  const child = spawn(process.execPath, [
    skill, 'generate', '--prompt-file', promptFile, '--size', '1*1',
    '--out', path.join(directory, 'ready-source.png'), '--timeout', '1200',
  ], { stdio: 'inherit', windowsHide: true })
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  console.log(JSON.stringify({ id: animal.id, status: status === 0 ? 'ready-saved' : 'ready-failed' }))
}
