import {Euler,Quaternion,Vector3} from 'three'
import {clamp,curve,mix,TAU} from './route.js'

// Reproject the measured limb directions only over the part of each take
// where they face the camera. The game supplies depth and the travel arc.
// run-reverse frames 62..94 and run-coast frames 112..144, step 2 at 24 Hz.
// Angles in degrees relative to the vertical. See design/motion/stride-review.md.
const reverse={
  trunk:[-37,-28,-13,2,13,19,21,23,25,23,18,14,14,21,29,36,41],
  height:[634,642,650,667,688,701,708,709,707,701,692,685,683,683,685,681,676],
  outside:[-2,-30,-24,29,74,82,85,87,90,95,97,93,78,50,15,5,31],
  wrist:[62,12,10,43,52,55,55,55,55,57,56,47,26,-18,-76,-93,-48],
  inside:[-72,-42,-27,-32,-47,-59,-67,-72,-73,-66,-58,-52,-48,-29,38,77,56],
  palm:[-13,37,66,61,30,-10,-35,-48,-51,-48,-46,-44,-40,-28,-17,-5,8]
}
const coast={
  trunk:[-23,-13,-4,1,3,7,9,9,10,11,10,7,5,3,1,0,-1],
  height:[595,605,606,613,615,612,624,635,637,641,640,626,608,596,592,592,591],
  upper:[-63,-34,-18,-17,-31,-46,-43,-21,-5,-1,-3,-8,-14,-19,-23,-26,-27],
  fore:[16,55,78,69,41,26,29,50,76,93,91,71,47,26,9,-5,-11]
}
const RAD=Math.PI/180
const {sin,cos,abs}=Math
const parent=new Quaternion(),adjust=new Quaternion(),total=new Quaternion()
const euler=new Euler(0,0,0,'YXZ'),from=new Vector3(),to=new Vector3()
const wave=(t,a,b,c,d)=>curve((t-a)/(b-a))*(1-curve((t-c)/(d-c)))
function sample(row,t){
  const u=clamp(t)*16,i=Math.min(15,Math.floor(u)),f=u-i
  const a=row[i],b=row[i+1]
  return mix(a,b,curve(f))+.5*f*(1-f)*((1-f)*(b-row[Math.max(0,i-1)])-f*(row[Math.min(i+2,16)]-a))
}
function orientation(bone){
  parent.identity()
  for(let p=bone.parent;p?.isBone;p=p.parent)parent.premultiply(p.quaternion)
  return total.copy(parent).multiply(bone.quaternion)
}
function tip(b,x=0,y=0,z=0){
  orientation(b)
  adjust.setFromEuler(euler.set(x*RAD,y*RAD,z*RAD)).multiply(parent)
  b.quaternion.premultiply(parent.invert().multiply(adjust))
}
function aim(b,x,y,z,mix){
  from.set(0,1,0).applyQuaternion(orientation(b)).normalize()
  adjust.setFromUnitVectors(from,to.set(x,y,z).normalize()).multiply(total)
  b.quaternion.slerp(parent.invert().multiply(adjust),mix)
}
function absolute(b,x,y,z,mix){
  orientation(b)
  adjust.setFromEuler(euler.set(x*RAD,y*RAD,z*RAD))
  b.quaternion.slerp(parent.invert().multiply(adjust),mix)
}

// Sample the curled, relaxed running grasp on this same courier's leap.
// Thumb opposition, index and little finger have distinct timing.
function hand(actor,side){
  const action=actor.clips.get('Leap')
  const lanes=[]
  if(!action)return lanes
  const clip=action.getClip()
  for(const t of clip.tracks){
    const [name,type]=t.name.split('.')
    if(name[0]!==side||type!=='quaternion'||!/Index|Middle|Ring|Pinky|Thumb|Hand/.test(name))continue
    const shift=name.includes('Index')?-.08:name.includes('Pinky')?.09:name.includes('Thumb')?.06:0
    lanes.push({b:actor.bone(name),curve:t.createInterpolant(),period:clip.duration,shift,wrist:name.endsWith('Hand')})
  }
  return lanes
}
function cup(lanes,beat,amount,wrist){
  for(const k of lanes){
    const t=.47+.168*sin(beat+k.shift*4)+k.shift
    adjust.fromArray(k.curve.evaluate(t*k.period)).normalize()
    k.b.quaternion.slerp(adjust,k.wrist?wrist:amount)
  }
}

export class Stride{
  constructor(actor){
    this.actor=actor
    if(actor.keeper)return
    this.bones=Object.fromEntries(actor.bones)
    this.clean=new Vector3()
    this.joints=[...actor.bones.values()].filter(b=>!(/Thigh|Shin|Foot|Sword|Toe/.test(b.name))).map(b=>({q:b.quaternion,raw:new Quaternion()}))
    this.left=hand(actor,'L')
    this.right=hand(actor,'R')
    this.reset()
  }
  restore(){
    if(!this.modified)return
    this.bones.Hips.position.copy(this.clean)
    for(const j of this.joints)j.q.copy(j.raw)
    this.modified=false
  }
  reset(){
    this.restore()
    this.look=0;this.bank=0;this.accel=0
    this.speed=0
  }
  sample(pose,g,dt,t){
    if(this.actor.keeper||!g||g.section?.kind==='studio')return
    const run=pose==='Run',walk=pose==='Walk',start=pose==='Start',stop=pose==='Stop'
    const turn=pose==='TurnL'||pose==='TurnR'
    const speed=g.speed,prev=this.speed
    this.speed=speed
    if(g.fight||g.forge||!(run||walk||start||stop||turn)){
      this.look=this.bank=this.accel=0
      return
    }
    const m=g.move,p=g.p,b=this.bones
    const input=g.time-(p.axisTime??-1)<.012?p.axisSpeed:0
    const axis=clamp(input/10,-1,1)
    this.look=mix(this.look,axis,1-Math.exp(-dt*24))
    this.bank=mix(this.bank,this.look,1-Math.exp(-dt*15))
    const effort=clamp((speed-prev)/Math.max(.01,dt*34),-1,1)
    this.accel=mix(this.accel,effort,1-Math.exp(-dt*14))
    this.clean.copy(b.Hips.position)
    for(const j of this.joints)j.raw.copy(j.q)
    this.modified=true
    const phase=TAU*t
    const pace=curve((speed-.83)/5.36)
    const stride=sin(phase-1.56)
    const effortful=turn?m?.pivot||0:0
    const view=this.look*(turn?.28:1)
    const bank=this.bank*(turn?.16:1)
    const bend=run?5.4+.54*sin(2*phase+.62):walk?1.4:0
    const pulse=run||walk?1:0
    const push=this.accel*4.3*pulse
    tip(b.Spine,-bend-push,-7.4*view,-8.5*bank)
    tip(b.Chest,.7*pulse,-3.2*view,-2.4*bank-1.6*pulse*stride)
    tip(b.Head,.55*(bend+push),-8.1*view,5.8*bank+1.24*pulse*stride)
    if(run||walk){
      b.Hips.position.x+=bank*.036-.009*stride
      b.Hips.position.y-=.018*abs(bank)
      const arm=run?3.3:1.4
      tip(b.RUpperArm,-arm*stride,0,1.4+2*abs(bank))
      tip(b.LUpperArm,arm*stride,0,-1.4-2*abs(bank))
    }
    if(start){
      // Ease into the deep driving pose after the first unweighted step.
      const load=wave(t,.008,.176,.232,.458)
      b.Hips.position.y+=.031*load
      // Seat the hips behind the pushing knee before the transition
      // layer samples them, so even a cancelled start carries this shift.
      b.Hips.position.z+=.087*wave(t,.28,.62,.68,.96)
      tip(b.Spine,5.1*load)
      tip(b.Head,-3.4*load)
    }
    if(stop)this.coast(t)
    if(effortful)this.pivot(t,pose==='TurnR'?1:-1,effortful)
    const close=turn?.74-.55*wave(t,0,.32,.58,1):stop?.69-.55*curve(t/.8):.16+.66*pace
    const wrist=stop?.62-.43*curve(t/.81):.26+.43*pace
    cup(this.right,phase,close,wrist)
    cup(this.left,phase+Math.PI,close,wrist)
    if(walk){
      // Let the wrists pass the body after the elbows have turned.
      const reach=curve((speed-.32)/1.23)
      const elbow=3.2*reach*sin(phase-2.07)
      const swing=4.7*reach*sin(phase-2.46)
      tip(b.RForearm,elbow);tip(b.LForearm,-elbow)
      tip(b.RHand,swing,0,-1.3*reach);tip(b.LHand,-swing,0,1.3*reach)
    }
  }
  coast(t){
    const b=this.bones
    const f=wave(t,0,.21,.76,1)
    const chest=sample(coast.trunk,t)
    const height=.872-(sample(coast.height,t)-592)*.00152
    b.Hips.position.y=mix(b.Hips.position.y,height,f*.75)
    absolute(b.Spine,chest*.86,-5,-1,.79*f)
    absolute(b.Chest,chest,-7+12*sin(TAU*t),-.8,.77*f)
    absolute(b.Head,-6.8,-2,1,.68*f)
    // Side profile. Hold the wrist closer to the torso as the trailing
    // shoe comes through, then let the elbow relax after the last plant.
    const up=sample(coast.upper,t)*RAD,fore=sample(coast.fore,t)*RAD
    aim(b.RUpperArm,.243,-cos(up),-sin(up),.72*f)
    aim(b.RForearm,-.093,-cos(fore),-sin(fore),.72*f)
    aim(b.LUpperArm,-.212,-.96,.154,.53*f)
    aim(b.LForearm,.116,-.76,-.63,.69*f)
  }
  pivot(t,d,strength){
    const b=this.bones
    const f=strength*wave(t,.064,.305,.68,.972)
    const arm=strength*wave(t,.127,.329,.63,.906)
    const lead=sample(reverse.trunk,t)
    const yaw=d*(10+28*wave(t,.024,.208,.412,.724))
    // The side view returns to profile on the exit. Carry the lean
    // forward now, replacing the lateral bank as the hip comes around.
    const drive=curve((t-.381)/.351)
    const roll=-d*lead*(1-.932*drive)
    const height=.865-(sample(reverse.height,t)-634)*.00252
    b.Hips.position.y=mix(b.Hips.position.y,height,f)
    b.Hips.position.x=mix(b.Hips.position.x,d*.076*wave(t,.25,.446,.59,.821),f)
    absolute(b.Hips,-4-7*drive,-.076*yaw,.175*roll,.78*f)
    absolute(b.Spine,-12-18*drive,-.48*yaw,.76*roll,.92*f)
    absolute(b.Chest,-19-13*drive,-.60*yaw,.91*roll,.94*f)
    absolute(b.Head,-9-drive,-1.27*yaw*(1-.91*drive),.44*roll,.86*f)
    const outer=d>0?'L':'R',inside=d>0?'R':'L'
    const brake=sample(reverse.outside,t)*RAD*.84
    const wrist=sample(reverse.wrist,t)*RAD
    const catchArm=sample(reverse.inside,t)*RAD*.93
    const palm=sample(reverse.palm,t)*RAD
    aim(b[outer+'UpperArm'],-d*sin(brake),-cos(brake),.27-d*drive*.94,.94*arm)
    aim(b[outer+'Forearm'],-d*sin(wrist),-cos(wrist),-.27-drive*(.56+d*.27),.93*arm)
    aim(b[inside+'UpperArm'],-d*sin(catchArm),-cos(catchArm),.15+d*drive*.91,.94*arm)
    aim(b[inside+'Forearm'],-d*sin(palm),-cos(palm),-.49-drive*(.32-d*.24),.90*arm)
  }
}
