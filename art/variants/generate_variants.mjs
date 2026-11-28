import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'

const root = path.dirname(fileURLToPath(import.meta.url))
const animals = JSON.parse(await readFile(path.join(root, 'animals.json'), 'utf8'))
const template = await readFile(path.join(root, 'calico', 'prompt.txt'), 'utf8')
const skill = path.join(os.homedir(), '.agents', 'skills', 'teleapi-imagegen', 'scripts', 'generate.mjs')
const startId = process.argv[2] ?? 'siamese'
const size = process.argv[3] ?? '4096*4096'
const only = process.argv.includes('--only')
const startingIndex = animals.findIndex(animal => animal.id === startId)
if (startingIndex < 0) throw new Error(`Unknown animal ${startId}`)

for (const animal of animals.slice(startingIndex, only ? startingIndex + 1 : undefined)) {
  const directory = path.join(root, animal.id)
  const destination = path.join(directory, 'source.png')
  try {
    const files = await readdir(directory)
    if (files.some(name => /^source\.(png|webp|jpg)$/.test(name))) {
      console.log(JSON.stringify({ id: animal.id, status: 'already-saved' }))
      continue
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(directory, { recursive: true })
  let prompt = template.replace(/Character identity:.*?\nArt direction:/s,
    `Character identity: "${animal.name}". ${animal.identity} Every marking must remain consistent through all 32 frames.\nArt direction:`)
  if (size === '2048*2048') {
    prompt = prompt.replace('4096x4096', '2048x2048')
      .replace('1024 wide by 512 high', '512 wide by 256 high')
      .replace('around 400 actual pixels', 'around 200 actual pixels')
  }
  if (animal.kind === 'bird') {
    prompt = prompt
      .replace(/ROWS 1 and 2,.*?\nROWS 3 and 4,/s,
        'ROWS 1 and 2, frames 1-8, rich bird IDLE loop. Frame 1 stands calmly on two feet with wings folded. Frame 2 tilts head right. Frame 3 tilts head left and blinks. Frame 4 raises one wing away from the body. Frame 5 turns beak toward wing and preens feathers. Frame 6 gently tucks and combs wing feathers with beak. Frame 7 lowers wing, ruffles chest feathers and sways long tail. Frame 8 settles into calm starting posture. TWO feet and two wings, natural bird anatomy, no mammal paws.\nROWS 3 and 4,')
      .replace(/ROWS 3 and 4,.*?\nROWS 5 and 6,/s,
        'ROWS 3 and 4, frames 9-16, HAPPY bird loop. Frame 9 alert upright posture with lifted crest if cockatiel. Frame 10 crouches slightly. Frame 11 opens wings a little. Frame 12 bounces upward, wings half open. Frame 13 cheerful tiny flutter hop, wings spread fully with authentic separated flight-feather shapes. Frame 14 wings sweep down as feet return toward floor. Frame 15 lands gently, wings folding. Frame 16 settles with head tilted, tail slightly raised. Keep bird species proportions, no mammal ears or paws.\nROWS 5 and 6,')
      .replace(/ROWS 5 and 6,.*?\nROWS 7 and 8,/s,
        'ROWS 5 and 6, frames 17-24, EATING bird loop. Same tiny cream ceramic seed bowl directly in front. Frame 17 stands upright looking at seeds. Frame 18 neck leans toward bowl. Frame 19 beak reaches seeds. Frame 20 pecks once, neck lowest. Frame 21 raises head holding a tiny seed near beak. Frame 22 beak cracks seed, subtle jaw motion and cheerful blink. Frame 23 gently wipes beak on bowl edge. Frame 24 stands upright and prepares next peck. Authentic hooked beak and bird body, folded wings, TWO bird feet.\nROWS 7 and 8,')
      .replace(/ROWS 7 and 8,.*$/s,
        'ROWS 7 and 8, frames 25-32, natural bird HOP and LOW FLIGHT locomotion IN PLACE, SIDE VIEW facing RIGHT. Frame 25 stands on two feet with tail angled back. Frame 26 crouches with wings beginning to spread. Frame 27 pushes off using both bird feet, wings halfway open. Frame 28 rises a short distance, wings spread upward. Frame 29 at low flutter peak, wings sweep down in a clear broad flight stroke with separated feather silhouettes. Frame 30 lowers gently, wings sweep upward again and feet extend. Frame 31 feet touch down, wings half folded. Frame 32 settles into walking stance with wings folded and long tail following, ready to hop again. Entire wings and long tail stay inside each cell. Do not simply move one frozen bird. Each frame must show different wing, feet, head and feather poses.')
  }
  const promptFile = path.join(directory, `prompt-${size.replace('*', 'x')}.txt`)
  await writeFile(promptFile, prompt)
  console.log(JSON.stringify({ id: animal.id, status: 'submitted', requested_size: size }))
  const child = spawn(process.execPath, [
    skill, 'generate', '--prompt-file', promptFile, '--size', size,
    '--out', destination, '--timeout', '1200',
  ], { stdio: 'inherit', windowsHide: true })
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  if (status !== 0) {
    console.error(JSON.stringify({ id: animal.id, status: 'uncertain-or-failed', exit_code: status }))
    process.exitCode = 1
    break
  }
  console.log(JSON.stringify({ id: animal.id, status: 'saved' }))
}
