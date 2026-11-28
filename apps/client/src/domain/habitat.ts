import type { Pet, Preferences } from './finance'

export const families: Record<string,Pet[]> = {
  猫咪:['cat','golden','silver','cowcat','ragdoll','maine','calico','siamese'],
  狗狗:['shiba','corgi','husky','collie','samoyed'],
  鹦鹉:['budgie','cockatiel'],
  其他:['rabbit','otter']
}
export const isBird=(pet:Pet)=>families.鹦鹉.includes(pet)
export type Spot='rug'|'bowl'|'window'|'gift'|'shelf'
export type TravelMode='walk'|'run'|'jump'|'fly'
export type Point={x:number;bottom:number}
export type Visit={spot:Spot;x:number;bottom:number;pose:'idle'|'happy'|'eat';pause:number}
// The preferences describe the named companions in this room.
export const habits:Record<Pet,{favorite:Spot;pace:number;rest:number;label:string}>={
  cat:{favorite:'rug',pace:1.03,rest:1.1,label:'喜欢在地毯上拨爪理毛'},calico:{favorite:'window',pace:1.10,rest:.94,label:'爱去窗边看动静'},
  siamese:{favorite:'shelf',pace:1.18,rest:.90,label:'常绕着柜子探头'},golden:{favorite:'bowl',pace:.90,rest:1.15,label:'慢悠悠地去碗边'},
  silver:{favorite:'window',pace:.92,rest:1.23,label:'喜欢在窗边多坐一会儿'},cowcat:{favorite:'shelf',pace:1.14,rest:.88,label:'爱绕柜边跑一个来回'},
  ragdoll:{favorite:'rug',pace:.84,rest:1.36,label:'喜欢窝在毯子上'},maine:{favorite:'window',pace:.98,rest:1.13,label:'喜欢巡视窗下'},
  shiba:{favorite:'rug',pace:1.10,rest:.99,label:'跑累了会伸个懒腰'},corgi:{favorite:'bowl',pace:1.13,rest:.91,label:'迈着小短腿去找吃的'},
  husky:{favorite:'window',pace:1.33,rest:.81,label:'一兴奋就直奔窗边'},collie:{favorite:'shelf',pace:1.26,rest:.84,label:'喜欢来回巡一圈'},
  samoyed:{favorite:'rug',pace:1.16,rest:1.02,label:'喜欢小跑回地毯上摇尾巴'},rabbit:{favorite:'rug',pace:.96,rest:1.12,label:'蹦两步就低下头嗅闻'},
  otter:{favorite:'rug',pace:.87,rest:1.20,label:'爱坐下来揉爪玩石子'},budgie:{favorite:'window',pace:1.22,rest:.87,label:'喜欢短飞到窗台'},
  cockatiel:{favorite:'shelf',pace:.95,rest:1.22,label:'喜欢在高处收翅歇脚'}
}
export function chooseVisit(pet:Pet,gift:Preferences['gift'],previous:Spot,random=Math.random):Visit{
  const bird=isBird(pet)
  const places:Visit[]=[
    {spot:'rug',x:42+random()*17,bottom:23,pose:'idle',pause:3200},
    {spot:'bowl',x:30,bottom:12,pose:'eat',pause:2900},
    {spot:'window',x:bird?14:22,bottom:bird?64:32,pose:'idle',pause:3400},
    {spot:'shelf',x:bird?83:73,bottom:bird?61:34,pose:'happy',pause:2600}
  ]
  if(gift)places.push({spot:'gift',x:72,bottom:11,pose:gift==='plant'?'happy':'idle',pause:3800})
  const choices=places.filter(place=>place.spot!==previous)
  const favorite=choices.find(place=>place.spot===habits[pet].favorite)
  const pick=random()
  const next=favorite&&pick<.28?favorite:choices[Math.min(choices.length-1,Math.floor(pick*choices.length))]
  return {...next,pause:Math.round(next.pause*habits[pet].rest)}
}
export const visitText:Record<Spot,string>={rug:'在地毯上歇脚',bowl:'在碗边吃点东西',window:'在窗边看看',gift:'在摆弄小屋礼物',shelf:'在柜子旁探头'}

export function travelTo(pet:Pet,from:Point,to:Point,random=Math.random) {
  const distance=Math.hypot(to.x-from.x,(to.bottom-from.bottom)*.56)
  let mode:TravelMode='walk'
  if(isBird(pet))mode='fly'
  else if(pet==='rabbit'||(pet!=='otter'&&distance>=10&&distance<34&&random()<.42))mode='jump'
  else if(pet!=='otter'&&distance>=34)mode='run'
  const gait=(.92+.18*random())*habits[pet].pace
  const speed={walk:48,run:26,jump:36,fly:30}[mode]/gait
  const duration=Math.max(mode==='jump'?810:630,Math.round(distance*speed))
  const cycles=mode==='jump'?Math.max(1,Math.round(duration/620)):1
  const skid=mode==='run'?Math.min(5,Math.max(1.5,3.0*gait+distance/65-1)):0
  return {mode,duration,cycles,skid}
}
