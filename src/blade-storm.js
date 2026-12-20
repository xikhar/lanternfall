// PetalStorm follows the 24 Hz bloom study from frame 30 through 120.
// Turn and catch stay on the steel. The rising strokes separate from it,
// meet in front of the rival, then give way to a horizontal pressure cut.
import * as T from 'three'
import {clamp,curve,mix,TAU} from './route.js'
import {track} from './choreography.js'
import {actionPhase,actionTime} from './performance.js'
import {sourceRanges} from './source-clock.js'

const cherry=new T.Color(0xff699d),shell=new T.Color(0xffbbd8)
const rose=new T.Color(0xff8bbd),pale=new T.Color(0xffdee6)
const dust=[cherry,shell,rose,pale,rose]
const vec=()=>new T.Vector3()
const shade=(t,a,b,c,d)=>curve((t-a)/(b-a))*curve((d-t)/(d-c))
const take=sourceRanges.PetalStorm
const sourceFrame=phase=>mix(take.start,take.end,phase)

// A lunge can carry the breastplate well beyond the actor root. Take the
// contact on the front face of the posed chest, even during a maul slam.
export function petalTarget(out,enemy,k,face,e=null){
  if(e?.contact?.point)return out.copy(e.contact.point)
  const chest=enemy?.bone?.('Chest'),scale=k.scale||1
  if(chest)out.setFromMatrixPosition(chest.matrixWorld)
  else{out.copy(e?.where||k);out.y+=1.115*scale}
  const radius=(k.style===2?.192:.144)*scale
  out.x-=Math.sin(face)*radius
  out.z+=Math.cos(face)*radius
  return out
}

// Bridge missing samples with the same physical edge used for contacts.
// A fresh token at each change of direction prevents accidental chords
// between the held pose, the high finish and the second lunge.
export function stormEdge(tech,g,time){
  const {courier,base,tip,fx}=tech,a=g.act
  const phase=actionPhase(a),f=sourceFrame(phase)
  const first=f<74,lift=f<96
  const active=first?shade(f,38,44,60,65):lift?shade(f,83.12,85,85.81,87.29):shade(f,98,100.9,102,104)
  if(active<=0){courier.draw(null,null,time);return}
  const key=first?a:lift?'PetalStorm rise':'PetalStorm sweep'
  tech.bridge(courier,key,g.p,a.pose,phase,time,a.dur,'R',a)
  const turn=first?.391+.518*curve((f-48)/8):lift?.523:.36
  const span=first?.145+.163*curve((f-49)/10):lift?.115:.113
  const weight=turn*active
  courier.draw(base,tip,time,key,rose,weight,span,first?.48:.69,.83,true)
  tech.trace(courier,rose,weight*.64,first?.091:.068,shell)
  fx.light.add(tip,rose,.42*weight,.237,.165,.34,null,0)
}

export class PetalStorm{
  constructor(g,e,clock){
    const {p,keeper:k}=g
    const a=this.action=g.act
    this.start=clock-(a.age||0)
    this.rank=a.count||e.power||1
    this.face=e.face??p.face
    this.origin=vec().copy(p)
    this.end=vec().copy(k)
    this.end.y+=1.115*(k.scale||1)
    this.apex=vec()
    this.hand=vec()
    this.tip=vec()
    const [cross,release]=track.PetalStorm.hits
    this.at=actionTime(a,release[1])
    this.crossFrame=sourceFrame(cross[1])
    this.hitFrame=sourceFrame(release[1])
    this.landed=false
    this.progress=0
  }
  hit(fx,k,e,enemy){
    const cross=e.type==='petalCross'
    const hit=petalTarget(vec(),enemy,k,this.face,e)
    if(cross){
      if(Number.isFinite(e.frame))this.crossFrame=e.frame
      fx.flare(hit,rose,.41,.163,.48,1.14)
      fx.spark(hit,this.face,13,.553,dust,{fine:true,upward:true})
      fx.scatter(hit,this.face,19,.74)
    }else{
      this.landed=true
      this.end.copy(hit)
      if(Number.isFinite(e.frame))this.hitFrame=e.frame
      // The white reflection stays on the breastplate as pink fibres
      // shoot out from it and a second, wider cloud rises from the hem.
      fx.flare(hit,shell,.74,.212,.53,-.15)
      fx.spark(hit,this.face,43,.821,dust,{fine:true})
      fx.scatter(hit,this.face,48+this.rank*7,.884)
    }
  }
  draw(fx,p,k,hero,active){
    if(active&&!fx.preview)this.start=fx.clock-this.action.age
    if(!active&&!this.landed)return false
    const f=sourceFrame(active?actionPhase(this.action):(fx.clock-this.start)/this.action.dur)
    if(f>=take.end)return false
    if(!fx.preview){
      if(f<this.crossFrame-1)this.origin.copy(p)
      if(!this.landed){
        petalTarget(this.end,fx.enemy,k,this.face)
        this.end.sub(this.origin).clampLength(0,track.PetalStorm.reach).add(this.origin)
      }
      if(f<this.crossFrame-1)this.face=Math.atan2(this.end.x-p.x,p.z-this.end.z)
      this.progress=clamp((f-this.hitFrame+3.32)/3.32)
    }
    if(f<84)this.gather(fx,hero,f)
    if(f<this.hitFrame-2.6){
      this.rise(fx,k,hero,f-this.crossFrame)
    }else{
      this.release(fx,p,f-this.hitFrame)
    }
    return true
  }
  // Drive the shared action light along the visible source. A little
  // displacement from the torso lets real normals catch the reflection
  // on cloth and armour, including the front rim of Iron Bell's maul.
  reflect(spill){
    const f=sourceFrame(actionPhase(this.action))
    const load=shade(f,40,49,60,65),fold=shade(f,59,68,80,84)
    const rise=shade(f,this.crossFrame-2,this.crossFrame,this.crossFrame+2,this.crossFrame+11)
    const strike=this.landed?shade(f,this.hitFrame-1.3,this.hitFrame+.3,this.hitFrame+4.7,this.hitFrame+12):0
    const energy=.176*load+.037*fold+.436*rise+.906*strike
    if(energy<.001)return false
    const p=spill.position
    const c=Math.cos(1.272-this.face),s=Math.sin(1.272-this.face)
    if(load||fold){
      p.lerpVectors(this.hand,this.tip,.641*load+.37*fold)
      p.x+=s*.13;p.z+=c*.13
    }else{
      p.copy(strike?this.end:this.apex)
      const front=strike?.382:.236
      p.x+=s*front-.194*Math.sin(this.face)
      p.z+=c*front+.194*Math.cos(this.face)
    }
    spill.intensity=energy
    return true
  }
  gather(fx,hero,f){
    const t=(f-30)/24
    const trail=fx.techniques.courier,flow=shade(f,38,46,60,65)
    const tip=hero.tip(this.tip),hand=hero.grip(this.hand)
    const {petals,orbits,point}=fx
    for(let i=0;flow>.005&&trail.mesh.visible&&i<119;i++){
      const o=orbits[i],u=o.a/TAU,h=u*u
      trail.edge(point,u,.918+o.z*(.13+.126*u))
      const a=o.seed+t*o.spin,r=.037+.15*u
      petals.add(point.x+o.jitter*r,point.y+Math.cos(a)*r-.164*h,point.z+Math.sin(a)*r,
        o.width*.69,a,o.a+3*t,a*.65,o.color,flow*(1-h)*.87)
    }
    const hold=shade(f,58,65,79,84)
    if(hold<=.002)return
    // A fine tail comes around the sword tip and gathers on the flat
    // of the blade. The central volume stays below and behind her cheek.
    const drawIn=curve((f-60)/10)
    point.lerpVectors(hand,tip,mix(.915,.434,drawIn))
    fx.light.add(point,rose,.192*hold,.408,.35,.42,null,0)
    for(let i=0;i<108;i++){
      const o=orbits[i+81]
      const u=clamp((f-58-2.27*o.z)/12)
      const spin=t*o.spin,a=o.a+spin
      const along=mix(.904+o.z*.21,.431+o.z*.435,curve(u))
      const r=(.763-.57*curve(u))*(.51+.995*o.jitter)
      point.lerpVectors(hand,tip,along)
      const y=Math.max(this.origin.y+.045,point.y+Math.cos(a)*r*.86)
      petals.add(point.x+Math.sin(a)*r,y,point.z+Math.cos(a*.87+o.seed)*r,
        o.width*.821,spin,o.a+spin*.74,a*.72,o.color,hold*(.65+.63*o.z))
    }
  }
  rise(fx,k,hero,d){
    const {origin,end,apex,face}=this
    const [left,right]=fx.crescents
    const gain=shade(d,-2.32,.68,3.27,12.84)
    if(gain<.001){left.mesh.visible=right.mesh.visible=false;return}
    const drift=curve((d-.79)/8.8)
    const gap=Math.hypot(end.x-origin.x,end.z-origin.z)
    const size=clamp(.688+gap*.173,.84,1.43)
    const height=1.388+.49*((k.scale||1)-1)
    // The Iron guard holds the barrel well ahead of the breastplate.
    // Let the two strands meet just before the raised hammer.
    const meet=k.style===2?.568:.701
    apex.lerpVectors(origin,end,meet-.089*drift)
    apex.y=origin.y+height+.023
    const angle=1.251-face
    const lift=curve((d+2.41)/3.87)
    const tip=fx.aux.lerpVectors(hero.grip(this.hand),hero.tip(this.tip),.968)
    const guide=shade(d,-.93,.24,3.38,8.14)
    left.cross(apex,angle,-1,lift,drift,size,height,rose,gain*.969,tip,guide)
    right.cross(apex,angle,1,curve((d+2.51)/4.3),drift,size,height,rose,gain*1.047)
    fx.light.add(apex,rose,.246*gain*curve((lift-.54)/.38),.606,.856,-.73,null,0)
    const {point}=fx
    // A thin, softer veil follows the upper strand during the lift. Leave
    // the rising tips and the lower two tails as single fine filaments.
    for(let j=0;left.mesh.visible&&j<6;j++){
      left.edge(point,.51+j*.061)
      fx.light.add(point,rose,.061*gain*guide,.52,.47,0,null,0)
    }
    for(let i=0;i<114;i++){
      const o=fx.orbits[i],arc=i%2?left:right
      if(!arc.mesh.visible)continue
      const a=o.seed+o.w*d*.19,u=o.a/TAU
      arc.edge(point,u)
      const r=(1+drift)*(.143+.42*o.width)
      const y=Math.max(origin.y+.035,point.y+Math.sin(a)*r)
      fx.petals.add(point.x+Math.cos(a)*r*1.72,y,point.z+r*o.z,
        o.width*.727,a,o.seed+d*.213,a*1.21,o.color,gain*(.61+.316*o.jitter))
    }
  }
  release(fx,p,d){
    const {end,face}=this
    const t=curve((d+2.32)/5.08)
    const pulse=shade(d,-1.56,1.67,4.01,12.65)
    const spread=curve((d+1)/11.5)
    const gap=clamp(Math.hypot(end.x-p.x,end.z-p.z),1.14,5)
    const scale=(.837+gap*.223)*(.804+.196*t+.295*spread)
    const incline=-.147-.021*t
    fx.burst.copy(end)
    fx.crescents[0].draw(end,face,1,scale,rose,pulse*1.19,incline,1.296)
    fx.crescents[1].draw(end,face,1,scale*.824,rose,pulse*.423,incline-.028,1.248)
    if(this.landed){
      fx.light.add(end,rose,pulse*.473,.921,.802,incline,null,0)
      fx.light.add(end,pale,pulse*.421,.461,.374,incline)
    }
    // A low, broken sheet of petals rolls up from the courier's pivot.
    // Let it fan out and settle separately from the light on the rival.
    const carry=shade(d,.12,2.94,9.46,18.15)
    if(carry<.002)return
    const s=Math.sin(face),c=Math.cos(face)
    for(let i=0;i<fx.orbits.length;i++){
      const o=fx.orbits[i],q=clamp((d+1.1-o.z*3.1)/17.2)
      const u=curve(q),a=o.a+o.w*(.9*u+.44*q)
      const radius=.827+.921*u+.792*o.jitter
      const swing=Math.sin(a)
      const along=.478+.168*o.z+(.836+.604*u)*swing
      const side=Math.cos(a)*radius+.219*swing
      const front=o.z*(.776+.656*q)
      const h=(.489+.175*swing+.483*o.jitter)*(1-u)+.375*4*q*(1-q)*o.z
      const x=mix(p.x,end.x,along)+side*c+front*s
      const y=p.y+Math.max(.028,h)
      const z=mix(p.z,end.z,along)+side*s-front*c
      fx.petals.add(x,y,z,o.width*1.108,a+q*o.spin,o.seed+q*o.spin*.65,a*.79,o.color,carry*.726)
      if(i%5===0&&h>.16){
        const glint=carry*.107*curve((h-.16)/.38)
        fx.light.add(fx.point.set(x,y,z),rose,glint,.227,.185,0,null,0)
      }
    }
  }
}
