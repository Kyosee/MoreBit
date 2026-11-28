import * as THREE from 'three'

export function mountSamoyed(host, firstOutfit, still, onReady){
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true})
  renderer.setClearColor(0,0)
  renderer.setPixelRatio(1)
  renderer.setSize(160,160,false)
  Object.assign(renderer.domElement.style,{display:'block',width:'100%',height:'100%',imageRendering:'pixelated'})
  host.appendChild(renderer.domElement)
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1.93,1.93,1.93,-1.93,.1,30)
  camera.position.set(0,2.45,6.8);camera.lookAt(0,1.50,0)
  scene.add(new THREE.HemisphereLight(0xfff5db,0x9a9fb3,.86))
  const sun=new THREE.DirectionalLight(0xffecd0,1.42);sun.position.set(-3,6,4);scene.add(sun)
  const rim=new THREE.DirectionalLight(0xe9efff,.48);rim.position.set(3,3,-2);scene.add(rim)
  const pivot=new THREE.Group();scene.add(pivot)
  const ivory=0xf4eada,cream=0xfff6e3,shadow=0xd7c9b9,eye=0x30282b
  const mats=new Map()
  const shades=new THREE.DataTexture(new Uint8Array([142,142,142,255,181,181,181,255,219,219,219,255,250,250,250,255]),4,1)
  shades.magFilter=shades.minFilter=THREE.NearestFilter
  shades.needsUpdate=true
  function material(color){
    if(!mats.has(color))mats.set(color,new THREE.MeshToonMaterial({color,gradientMap:shades,side:THREE.DoubleSide}))
    return mats.get(color)
  }
  function put(parent,geo,color,x,y,z){
    const mesh=new THREE.Mesh(geo,material(color));mesh.position.set(x,y,z);parent.add(mesh);return mesh
  }
  function form(parent,x,y,z,rx,ry,rz,color,detail=1){
    const mesh=put(parent,new THREE.IcosahedronGeometry(1,detail),color,x,y,z)
    mesh.scale.set(rx,ry,rz);return mesh
  }
  function tapered(parent,x,y,z,width,height,depth,bend,color,invert=false){
    const ring=[[-1,0],[-.58,.72],[.52,.86],[1,.10],[.53,-.71],[-.48,-.7]]
    const pos=[],idx=[]
    for(const [v,w] of [[0,1],[.37,.84],[.72,.42],[1,.05]])for(const [a,b] of ring)
      pos.push(a*width*w+bend*v*v,(invert?-1:1)*height*v,b*depth*w+depth*.30*v)
    for(let r=0;r<3;r++)for(let s=0;s<6;s++){const a=r*6+s,b=r*6+(s+1)%6;idx.push(a,b,b+6,a,b+6,a+6)}
    idx.push(0,1,2,0,2,3,0,3,4,0,4,5)
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals()
    return put(parent,g,color,x,y,z)
  }
  function line(parent,points,color,radius){
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)))
    return put(parent,new THREE.TubeGeometry(curve,10,radius,5,false),color,0,0,0)
  }
  const contactMaterial=new THREE.MeshBasicMaterial({color:0x696053,transparent:true,opacity:.14,depthWrite:false})
  const contact=new THREE.Mesh(new THREE.CircleGeometry(1,32),contactMaterial)
  contact.rotation.x=-Math.PI/2;contact.scale.set(.78,.96,1);contact.position.y=.018;pivot.add(contact)
  const torso=new THREE.Group();pivot.add(torso)
  form(torso,0,1.05,-.09,.67,.78,.96,ivory,2)
  form(torso,0,1.45,.27,.66,.76,.61,cream,2)
  // The chest has overlapping, tapered locks. The paws and shoulders have their own silhouettes.
  for(const side of [-1,1]){
    form(torso,side*.46,.61,-.40,.36,.50,.55,shadow,2)
    form(torso,side*.5,.22,-.36,.28,.18,.36,ivory)
    form(torso,side*.33,.61,.38,.185,.49,.21,ivory,2)
    form(torso,side*.34,.18,.52,.215,.155,.31,cream,2)
    for(const dz of [.49,.64]){
      line(torso,[[side*.34-.04,.12,dz+.12],[side*.34-.03,.17,dz+.10]],0xc4af94,.009)
    }
    for(let j=0;j<3;j++){
      const tuft=tapered(torso,side*(.38+j*.067),1.57-j*.12,.46-j*.17,.16,.32,.12,side*.13,ivory,true)
      tuft.rotation.z=side*.18
    }
  }
  for(let i=0;i<7;i++){
    const a=(i-3)*.30
    tapered(torso,Math.sin(a)*.49,1.53-.12*Math.abs(a),.35+Math.cos(a)*.29,.18,.37+.14*Math.cos(a),.105,.025*Math.sin(a),i%2?cream:ivory,true)
  }
  const tail=new THREE.Group();tail.position.set(0,1.08,-.78);torso.add(tail)
  const plume=[[.02,.00,.00,.19],[.16,.18,-.12,.25],[.28,.39,-.13,.29],[.31,.59,-.06,.30],[.26,.75,.11,.28],[.16,.78,.30,.25],[.07,.69,.45,.21],[-.02,.60,.54,.15]]
  for(const [x,y,z,r] of plume)form(tail,x,y,z,r,r*1.18,r*1.07,ivory,1)
  for(let j=1;j<plume.length-1;j++){const [x,y,z,r]=plume[j];tapered(tail,x+r*.28,y+.05,z,r*.53,r*1.0,r*.52,r*.59,cream)}
  const head=new THREE.Group();head.position.set(0,1.96,.42);torso.add(head)
  form(head,0,.18,0,.69,.64,.55,ivory,2)
  const eyes=[]
  for(const side of [-1,1]){
    tapered(head,side*.42,.57,-.06,.22,.50,.18,side*.062,ivory)
    tapered(head,side*.44,.64,.085,.116,.30,.047,side*.04,0xc79e90)
    for(let j=0;j<3;j++)tapered(head,side*(.50+j*.032),.17-j*.088,.04-j*.08,.14,.255,.14,side*.108,ivory,true)
    form(head,side*.27,.12,.38,.32,.26,.24,cream,2)
    const e=form(head,side*.253,.27,.524,.088,.103,.074,eye,2);eyes.push(e)
    form(e,-side*.13,.34,.88,.20,.20,.10,0xfff4d7)
    const brow=form(head,side*.274,.426,.431,.097,.022,.058,ivory);brow.rotation.z=-side*.13
  }
  form(head,0,.06,.53,.265,.17,.225,cream,2)
  form(head,0,.12,.713,.118,.072,.058,0x342b2c,1)
  form(head,-.027,.145,.754,.035,.011,.006,0x917b6a)
  form(head,0,-.059,.656,.115,.075,.027,0x634648)
  form(head,0,-.102,.687,.061,.064,.022,0xde8f88,2)
  for(const s of [-1,1])line(head,[[0,.021,.729],[s*.077,-.019,.705],[s*.16,-.010,.657],[s*.202,.024,.627]],0x6c5148,.011)
  const accessories=new THREE.Group();head.add(accessories)
  function outfit(value={}){
    for(const mesh of [...accessories.children]){mesh.geometry?.dispose();accessories.remove(mesh)}
    const neck=value.neck
    if(neck){
      const hue={scarf:0x398a77,bow:0xaa5145,knit:0xc28c49}[neck]
      const band=put(accessories,new THREE.TorusGeometry(1,.085,6,20),hue,0,-.246,.015);band.rotation.x=Math.PI/2;band.scale.set(.51,.41,.85)
      if(neck==='scarf'){
        const geo=new THREE.BufferGeometry()
        geo.setAttribute('position',new THREE.Float32BufferAttribute([-.44,-.19,.25,-.25,-.29,.44,0,-.33,.51,.26,-.28,.44,.45,-.18,.24,.04,-.58,.46],3))
        geo.setIndex([0,1,5,1,2,5,2,3,5,3,4,5]);geo.computeVertexNormals();put(accessories,geo,hue,0,0,0)
      }else if(neck==='bow'){
        for(const s of [-1,1]){const loop=form(accessories,s*.13,-.28,.46,.147,.10,.06,hue);loop.rotation.z=s*.26}
        form(accessories,0,-.28,.505,.06,.075,.04,0xe4a36d)
      }else{const roll=put(accessories,new THREE.TorusGeometry(.45,.105,6,20),hue,0,-.27,.02);roll.rotation.x=Math.PI/2}
    }
    if(value.head==='beret'){
      const hat=form(accessories,-.067,.65,.04,.50,.15,.39,0xba596b,2);hat.rotation.z=.16
      form(accessories,-.02,.78,.01,.045,.08,.04,0x80505b)
    }else if(value.head==='daisy'||value.head==='star'){
      const x=.42,y=.55,z=.27
      if(value.head==='daisy'){
        for(let i=0;i<5;i++){const a=i*2*Math.PI/5;form(accessories,x+.078*Math.cos(a),y+.078*Math.sin(a),z,.066,.064,.03,cream)}
        form(accessories,x,y,z+.018,.048,.048,.03,0xdeb157)
      }else{
        const shape=new THREE.Shape()
        for(let i=0;i<10;i++){const r=i%2?.064:.132,a=Math.PI/2+i*Math.PI/5;const p=[r*Math.cos(a),r*Math.sin(a)];if(i)shape.lineTo(...p);else shape.moveTo(...p)}
        shape.closePath();put(accessories,new THREE.ExtrudeGeometry(shape,{depth:.027,bevelEnabled:false}),0xe5b24e,x,y,z)
      }
    }
  }
  outfit(firstOutfit)
  let yaw=.40,target=yaw,petAt=-100,active=true,frame=0,clock=0,last=0
  const originalEye=eyes.map(e=>e.scale.y)
  function render(now){
    const dt=Math.min(.06,(now-last)/1000||.016);last=now
    if(active&&!still)clock+=dt
    const energy=still?0:Math.exp(-Math.max(0,clock-petAt)*1.6)
    yaw+=(target-yaw)*(1-Math.exp(-15*dt));pivot.rotation.y=yaw
    torso.scale.y=1+(still?0:Math.sin(clock*2)*.011)
    head.rotation.z=still?0:Math.sin(clock*1.6)*.025+energy*.14
    head.rotation.y=still?0:Math.sin(clock*1.22)*.06
    const blink=!still&&((clock%4.35)>4.20||(clock-petAt<.16))
    eyes.forEach((e,i)=>{e.scale.y=originalEye[i]*(blink?.12:1)})
    tail.rotation.z=still?0:Math.sin(clock*(3.5+energy*6))*(.09+energy*.42)
    renderer.render(scene,camera)
    if(active)frame=requestAnimationFrame(render)
  }
  function start(){if(frame)cancelAnimationFrame(frame);last=0;frame=requestAnimationFrame(render)}
  start();onReady?.()
  return {angle(degrees,snap=false){target=degrees*Math.PI/180;if(snap){yaw=target;pivot.rotation.y=yaw;renderer.render(scene,camera)}},
    pet(){petAt=clock},outfit,still(v){still=v},active(v){active=v;if(v)start();else cancelAnimationFrame(frame)},
    dispose(){active=false;cancelAnimationFrame(frame);scene.traverse(obj=>obj.geometry?.dispose());mats.forEach(m=>m.dispose());shades.dispose();contactMaterial.dispose();renderer.dispose();renderer.domElement.remove()}}
}
