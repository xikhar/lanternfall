import * as T from 'three'
import {lightLook,orient} from './tune/world.js'
import {motion,ringPosition,world,local,curve,clamp,PI,mix,dist} from './route.js'
import {place,specific} from './materials.js'
import {backdrop} from './sky.js'
import {buildRoof} from './roofs.js'
import {buildJunk,distantJunk} from './junk.js'
import {buildGallery,buildCourt,buildBelfry} from './courts.js'
import {hearthX,hearthInset} from './moon-gate.js'
import {buildSpan,waypoints,ringSupport} from './spans.js'
import {buildGorge} from './gorge.js'

const V=T.Vector3,up=new T.Vector3(0,1,0)
const makeBody={ship:buildJunk,roof:buildRoof,gallery:buildGallery,court:buildCourt,belfry:buildBelfry,
  terrace:buildSpan,bridge:buildSpan,ropeway:buildSpan,ferry:buildSpan,split:buildSpan}
const ember=new T.Color(0xff5414),moon=new T.Color(0x9acfef),warm=new T.Color(0xffb15e)
const skyBlue=new T.Color(0x99c5ff),earth=new T.Color(0xff974c),under=new T.Color(0xf6320a)
const horizon=i=>i===6||i===7?10:i+2
// The long straight view across the gorge reaches one stop past the usual
// streaming range. Keep only the distant stonework and tree silhouettes.
function gardenSkyline(model){
  const view=new T.Group()
  view.name='Distant garden'
  view.position.copy(model.position);view.rotation.copy(model.rotation)
  for(const mesh of model.children){
    if(/ · (hill|stone|plaster|light|flame|paper)$/.test(mesh.name)||mesh.isPoints)view.add(mesh.clone(false))
    const source=mesh.geometry
    if(mesh.name.endsWith(' · bark')){
      // Almost all twig faces occupy less than one pixel from the bridge.
      // Keep the actual trunk and limbs, sharing the original vertex buffers.
      const geo=new T.BufferGeometry(),indices=[]
      const xyz=source.attributes.position.array,ids=source.index.array
      for(let i=0;i<ids.length;i+=3){
        const a=ids[i]*3,b=ids[i+1]*3,c=ids[i+2]*3
        const area=(xyz[b]-xyz[a])*(xyz[c+1]-xyz[a+1])-(xyz[c]-xyz[a])*(xyz[b+1]-xyz[a+1])
        if(Math.abs(area)>.012)indices.push(ids[i],ids[i+1],ids[i+2])
      }
      for(const key in source.attributes)geo.setAttribute(key,source.attributes[key])
      geo.setIndex(indices);geo.boundingSphere=source.boundingSphere.clone()
      view.add(new T.Mesh(geo,mesh.material))
    }
    if(!source?.attributes.leafU)continue
    // Distant petals are subpixel. Keep a sample from every cluster, with
    // the same wind, colour and branch anchors as the full court.
    const geo=new T.InstancedBufferGeometry()
    geo.setAttribute('position',source.attributes.position)
    geo.setIndex(source.index)
    const step=9,count=Math.ceil(source.instanceCount/step)
    for(const key of ['pivot','leafU','leafV','pigment']){
      const data=source.attributes[key].array
      const out=new Float32Array(count*3),factor=key.startsWith('leaf')?2.65:1
      for(let i=0;i<count;i++)for(let j=0;j<3;j++)out[i*3+j]=data[i*3*step+j]*factor
      geo.setAttribute(key,new T.InstancedBufferAttribute(out,3))
    }
    geo.instanceCount=count
    geo.boundingSphere=source.boundingSphere.clone()
    view.add(new T.Mesh(geo,mesh.material))
  }
  return view
}
function towEye(data){
  const root=data.relics.getObjectByName('TowEye').clone()
  root.userData.fades=[]
  root.traverse(o=>{
    if(!o.isMesh)return
    o.material=o.material.clone()
    o.material.transparent=true
    root.userData.fades.push(o.material)
  })
  return root
}
const ray=new V(),diff=new V()
function dimAtLens(eye,camera,p){
  if(!camera)return
  ray.copy(p);ray.y+=1.18;ray.sub(camera.position)
  const length=ray.length()
  ray.normalize()
  diff.subVectors(eye.position,camera.position)
  const d=diff.length()
  const along=ray.dot(diff)
  const across=diff.addScaledVector(ray,-along).length()
  const inWay=curve((length+.45-along)/1.43)*(1-curve((across-1.28)/1.42))
  const opacity=curve((d-1.8)/1.8)*(1-inWay)
  eye.visible=opacity>.018
  for(const material of eye.userData.fades)material.opacity=opacity
}
export class World{
  constructor(scene,g,mats,data,crowds){
    this.scene=scene;this.route=g.route;this.mats=mats;this.data=data;this.crowds=crowds
    this.all=new Map()
    this.surround=backdrop(scene,mats)
    this.hemi=new T.HemisphereLight(0x99c5ff,0xff974c,1.28)
    this.sun=new T.DirectionalLight(0x9acfef,2.3)
    this.sun.position.set(.86,1.4,-.66)
    this.bounce=new T.DirectionalLight(0xffb15e,.97)
    this.bounce.position.set(1,.4,.7)
    this.flare=new T.PointLight(0xff9632,0,4.35,1.68)
    scene.add(this.hemi,this.sun,this.bounce,this.flare)
    this.ferry=distantJunk(mats)
    this.companion=this.ferry.clone()
    this.companion.scale.setScalar(1.14)
    this.companion.rotation.y=Math.PI*.5-.18
    scene.add(this.companion)
    this.perches=[ringSupport(mats,-1),ringSupport(mats,1,true)]
    this.ready(g.index)
  }
  ready(current){
    for(let i=Math.max(0,current-1);i<=Math.min(this.route.length-1,horizon(current));i++)this.load(i)
    this.previous=current
  }
  load(index){
    if(this.all.has(index))return this.all.get(index)
    const s=this.route[index]
    if(!s)return
    const model=makeBody[s.kind](specific(this.mats,s),s,this.data.relics)
    const section={model,s,update:waypoints(this.mats,s,model)}
    if(s.gorge){
      section.gorge=buildGorge(this.mats,s)
      model.add(section.gorge)
    }
    if(s.kind==='belfry')section.bell=model.getObjectByName('Bell')
    place(model,s,motion(s,0))
    this.scene.add(model)
    if(index===10){
      section.skyline=gardenSkyline(model)
      this.scene.add(section.skyline)
    }
    if(['ship','gallery','court','belfry'].includes(s.kind)){
      const c=this.crowds.create(s)
      model.add(c.group);section.cast=c
    }
    if(s.exit==='grapple'&&this.route[index+1]){
      const ring=section.ring=towEye(this.data)
      ring.rotation.y=-s.yaw
      this.scene.add(ring)
      if(index===1||index===11||index===18){
        const f=section.ferry=this.ferry.clone()
        f.rotation.y=-(s.yaw+PI/2)
        this.scene.add(f)
      }else if(index!==0){
        const perch=section.perch=this.perches[s.id===6||s.id===10?0:1].clone()
        perch.rotation.y=-s.yaw
        this.scene.add(perch)
      }
      if(s.relay){
        const r=section.second=towEye(this.data)
        const perch=section.farPerch=this.perches[0].clone()
        perch.rotation.y=r.rotation.y=-s.yaw
        this.scene.add(r,perch)
      }
    }
    // A prepared section can be built between rendered frames. Only the
    // visibility pass below should expose it, including its detached props.
    for(const obj of Object.values(section))if(obj?.parent===this.scene)obj.visible=false
    this.all.set(index,section)
    return section
  }
  prepare(g){
    if(g.index!==this.previous||!this.all.has(g.index+2))return
    // Stage one section per idle pass, including the extra long gorge view.
    for(let i=g.index+3;i<=horizon(g.index+1)&&i<g.route.length;i++){
      if(this.all.has(i))continue
      this.load(i)
      break
    }
  }
  update(g,dt,camera=null){
    const s=g.section
    if(g.index!==this.previous)this.ready(g.index)
    const t=g.time,p=g.p
    this.surround.userData.update?.(g,dt)
    const frame=this.mats.frame
    frame.clock.value=t
    this.companion.visible=g.index<=1
    if(this.companion.visible)this.companion.position.set(-10.93+Math.sin(.08*t)*2,.57+.32*Math.cos(.75*t),-64+.65*Math.sin(.48*t))
    frame.primary.value.copy(p)
    frame.secondary.value.copy(g.keeper||{x:0,y:-700,z:0})
    if(g.flight||!g.grounded)frame.primary.value.y-=100
    // An uncleared court already blocks the route when seen across the
    // preceding bridge. Keep that same view as the player crosses the gate.
    let closed=-1
    const gorgeTurn=g.index===6&&!!g.flight
    for(let i=g.index;i<=g.index+2;i++){
      if(!this.route[i]?.duel||g.opened.has(i))continue
      if(i===g.index&&!(g.keeper?.hp>0))continue
      closed=i
      break
    }
    for(const [i,area] of this.all){
      const {model,ring,ferry,cast,perch,second,farPerch,bell,s:part}=area
      const near=i>=g.index-1&&i<=g.index+2+Number(gorgeTurn)&&(closed<0||i<=closed)
      if(area.skyline)area.skyline.visible=g.index===7||gorgeTurn
      if(cast)cast.group.visible=!(g.pair&&part.duel===1)
      model.visible=near
      if(near){
        if(part.motion)place(model,part,motion(part,t))
        area.update(g)
        area.gorge?.userData.update?.(g,dt)
        if(cast)cast.update(t)
        if(bell&&g.finished){
          const roll=Math.sin(g.endingTime*3.61)*Math.exp(-g.endingTime*.44)*.16
          bell.rotation.z=roll;bell.position.x=5.7*Math.sin(roll)
          bell.position.y=2+5.7*(1-Math.cos(roll))
        }
      }
      if(ring){
        if(!near||i===closed){
          ring.visible=false
          for(const extra of [ferry,perch,second,farPerch])if(extra)extra.visible=false
          continue
        }
        ring.visible=near
        ring.position.copy(ringPosition(part,this.route[i+1],t))
        ring.rotation.z=.023*Math.sin(t*1.83+i*2)
        if(near)dimAtLens(ring,camera,p)
        if(ferry){
          ferry.visible=near
          ferry.position.copy(ring.position)
          ferry.translateZ(-5.05)
          ferry.position.y-=2.82
        }
        if(perch){
          perch.visible=near;perch.position.copy(ring.position)
        }
        if(second){
          second.visible=farPerch.visible=near
          second.position.copy(ringPosition(part,this.route[i+1],t,true))
          if(near)dimAtLens(second,camera,p)
          farPerch.position.copy(second.position)
        }
      }
    }
    let zone=0
    if(s.kind==='ship'){
      const a=local(s,p,t)
      zone=curve((a.v-14.8)/4)*(1-curve((a.v-s.l+10)/5))*(1-curve((a.y-1.1)/2.06))
    }
    const look=lightLook
    for(const [i,heat] of frame.hearths.value.entries()){
      if(!s.duel){heat.w=0;continue}
      const h=world(s,i===0?-hearthX:hearthX,s.l-hearthInset,t,1.91)
      const pulse=.98+.056*Math.sin(t*5.54+i*2)+.037*Math.sin(t*13.3+i)
      heat.set(h.x,h.y,h.z,look.radiance*pulse)
    }
    zone=Math.min(1.22,zone*look.interiors)
    orient(this.sun.position.set(.86,1.4,-.66))
    moon.set(look.keyColor);earth.set(look.groundColor);skyBlue.set(look.skyColor);warm.set(look.rimColor)
    this.hemi.intensity=look.sky*mix(.553,.52,zone)
    this.hemi.color.copy(skyBlue).lerp(ember,zone*.38)
    this.hemi.groundColor.copy(earth).lerp(under,zone*.54)
    this.sun.intensity=look.key*mix(.78,.56,zone)
    this.sun.color.copy(moon).lerp(ember,zone*.17)
    this.scene.environmentIntensity=look.sky*mix(.421,.285,zone)
    this.bounce.position.set(.61,.46,-1.06)
    if(s.duel)this.bounce.position.applyAxisAngle(up,-s.yaw)
    this.bounce.color.copy(warm).lerp(ember,zone*.53)
    this.bounce.intensity=look.rim*mix(.288,.327,zone)
    this.warm=zone
    this.flare.position.copy(frame.beacon.value)
    this.flare.intensity=g.flight?.mode==='tether'?2.8:0
  }
}
