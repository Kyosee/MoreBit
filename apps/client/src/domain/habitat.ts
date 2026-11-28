import type { Pet, Preferences } from './finance'

export const families: Record<string,Pet[]> = {
  猫咪:['cat','golden','silver','cowcat','ragdoll','maine','calico','siamese'],
  狗狗:['shiba','corgi','husky','collie'],
  鹦鹉:['budgie','cockatiel'],
  其他:['rabbit','otter']
}
export const isBird=(pet:Pet)=>families.鹦鹉.includes(pet)
export type Spot='rug'|'bowl'|'window'|'gift'|'shelf'
export type Visit={spot:Spot;x:number;bottom:number;pose:'idle'|'happy'|'eat';pause:number}
export function chooseVisit(pet:Pet,gift:Preferences['gift'],previous:Spot,random=Math.random):Visit{
  const bird=isBird(pet)
  const places:Visit[]=[
    {spot:'rug',x:42+random()*17,bottom:17,pose:'idle',pause:3200},
    {spot:'bowl',x:27,bottom:12,pose:'eat',pause:2900},
    {spot:'window',x:bird?17:25,bottom:bird?62:28,pose:bird?'happy':'idle',pause:3400},
    {spot:'shelf',x:bird?84:73,bottom:bird?58:23,pose:'happy',pause:2600}
  ]
  if(gift)places.push({spot:'gift',x:72,bottom:11,pose:gift==='plant'?'happy':'idle',pause:3800})
  const choices=places.filter(place=>place.spot!==previous)
  return choices[Math.min(choices.length-1,Math.floor(random()*choices.length))]
}
export const visitText:Record<Spot,string>={rug:'在地毯上歇脚',bowl:'在碗边吃点东西',window:'在窗边看看',gift:'在摆弄小屋礼物',shelf:'在柜子旁探头'}
