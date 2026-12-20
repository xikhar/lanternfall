import {Euler,Quaternion,Vector3} from 'three'
import {clamp,curve,TAU} from './route.js'
import {read,rooftop,ready} from './poise-keys.js'
import {sourceSeconds} from './source-clock.js'
import {REAR_GRIP} from './hilt.js'
import {courierDrop,keeperDrop} from './neck-fit.js'

// Local +X is the courier's right. Keep the animated root, weapon sockets
// and sole targets on the same clocks as their owning actions.
const RAD=Math.PI/180
const euler=new Euler(0,0,0,'YXZ')
const parent=new Quaternion(),change=new Quaternion()
const {sin,cos}=Math
const wave=(t,a,b,c,d)=>curve((t-a)/(b-a))*(1-curve((t-c)/(d-c)))
const cycle=t=>t-Math.floor(t)
const degrees=(q,x,y,z)=>q.setFromEuler(euler.set(RAD*x,RAD*y,RAD*z))

// Give a joint a small adjustment in the actor's space. The two arms have
// mirrored rest axes, so sharing an Euler in local space would twist one.
function lean(bone,x,y=0,z=0){
  parent.identity()
  for(let n=bone.parent;n?.isBone;n=n.parent)parent.premultiply(n.quaternion)
  degrees(change,x,y,z).multiply(parent)
  bone.quaternion.premultiply(parent.invert().multiply(change))
}
// Model-space coordinates are independent of the active lens and the
// terrain correction applied later by the feet. Keep the gaze target and
// any finger constraint in this same frame.
function locate(bone,point,rotation){
  point.copy(bone.position)
  if(rotation)rotation.copy(bone.quaternion)
  for(let n=bone.parent;n?.isBone;n=n.parent){
    point.applyQuaternion(n.quaternion).add(n.position)
    if(rotation)rotation.premultiply(n.quaternion)
  }
}

// Swivel an elbow or knee about the line through the two ends of the
// limb. Undo the same rotation at the wrist or ankle, in its own axes.
// This leaves both the grip point and the angle of the edge intact.
function swivel(base,end,angle){
  if(!angle)return
  locate(base,hinge,upper)
  locate(end,goal,lower)
  change.setFromAxisAngle(line.subVectors(goal,hinge).normalize(),angle*RAD)
  base.quaternion.multiply(parent.copy(upper).invert().multiply(change).multiply(upper))
  end.quaternion.multiply(parent.copy(lower).invert().multiply(change.invert()).multiply(lower))
}

// The sleeve, knuckle and fingertip use the same source clipping as one
// another. Each digit rolls a few frames behind the previous one.
const digitNames=['Index','Middle','Ring','Pinky']
function fingers(actor,side){
  return digitNames.map(d=>{
    const keys=[1,2,3].map(i=>actor.bone(side+d+i))
    const k=actor.clips.get('Idle').getClip().tracks.find(t=>t.name===side+d+'2.quaternion')
    const axis=new Vector3().fromArray(k.values).normalize()
    return {keys,axis}
  })
}
function curl(rows,t,amount,open){
  for(let i=0;i<4;i++){
    const {keys,axis}=rows[i]
    const w=amount*(.69+i*.123)+open*sin(3*t+.42*i)
    for(let j=0;j<3;j++){
      const turn=w*(j===0?.72:j===1?1:.59)
      keys[j].quaternion.multiply(change.setFromAxisAngle(axis,turn*RAD))
    }
  }
}

const eye=new Vector3(),normal=new Vector3()
function inspection(b,amount){
  locate(b.RHand,grip,palm)
  locate(b.Head,eye,parent)
  eye.add(line.set(0,.151-courierDrop,-.078).applyQuaternion(parent)).sub(grip).normalize()
  const index=b.RIndex1.position,pinky=b.RPinky1.position
  normal.subVectors(index,pinky).cross(line.addVectors(index,pinky)).normalize().applyQuaternion(palm)
  change.setFromUnitVectors(normal,eye)
  const angle=2*Math.acos(clamp(change.w,-1,1))
  if(angle<1e-6)return
  change.slerp(parent.identity(),1-amount*Math.min(.93, .77/angle))
  // A little pronation in the forearm keeps the bend out of the wrist.
  parent.identity()
  for(let n=b.RForearm.parent;n?.isBone;n=n.parent)parent.premultiply(n.quaternion)
  upper.copy(parent).multiply(b.RForearm.quaternion)
  lower.identity().slerp(change,.38).multiply(upper)
  b.RForearm.quaternion.copy(parent.invert().multiply(lower))
  b.RHand.quaternion.copy(lower.invert().multiply(change).multiply(palm))
}

const beats={Idle:sourceSeconds('Idle'),Guard:sourceSeconds('Guard')}
// Approximate upper chest heights in each scaled, planted keeper stance.
const targetHeight=[1.35,1.08,1.67,1.53]
const quiet=[.375,4.28,8.43,10.47,15.41,18.52,22.86,26.95]
const wary=[2.63,7.27,12.67,19.18,23.61]
function lid(t,times){
  for(const at of times)if(t>=at&&t-at<.241)return t-at
  return -1
}

// Use the neutral pose at the end of Stop or Draw, then animate the
// measured curves directly. The old loops otherwise add a second nod.
function startPose(actor,name){
  const lanes=[]
  for(const k of actor.clips.get(name).getClip().tracks){
    const [joint,key]=k.name.split('.')
    if(key!=='quaternion'&&!(key==='position'&&joint==='Hips'))continue
    const node=actor.bone(joint)?.[key]
    if(!node)continue
    const first=node.clone().fromArray(k.values)
    if(first.isQuaternion)first.normalize()
    lanes.push({node,first})
  }
  return lanes
}

// Read wrist twist and the curl of the offhand from the rig's actual
// closed grip. Both hands use one blade frame during a settled guard.
const grip=new Vector3(),hinge=new Vector3(),reach=new Vector3(),goal=new Vector3()
const line=new Vector3(),upper=new Quaternion(),lower=new Quaternion()
const blade=new Quaternion(),palm=new Quaternion(),yawAxis=new Vector3(0,1,0)
function setArm(q,bind,dir){
  const axis=line.set(0,1,0).applyQuaternion(bind)
  q.setFromUnitVectors(axis,dir.normalize()).multiply(bind)
}
export function gripBasis(actor){
  const tracks=actor.clips.get('Brace')?.getClip().tracks
  if(!tracks)return null
  const held=new Map()
  for(const track of tracks){
    const [bone,key]=track.name.split('.')
    if(key==='quaternion')held.set(bone,new Quaternion().fromArray(track.values).normalize())
  }
  function model(name){
    const q=new Quaternion()
    for(let n=actor.bone(name);n;n=n.parent){
      q.premultiply(held.get(n.name)||n.quaternion)
      if(n.name==='Hips')break
    }
    return q
  }
  const inside=model('Sword').invert()
  const arms=['R','L'].map(side=>({
    arm:actor.bone(side+'UpperArm'),elbow:actor.bone(side+'Forearm'),hand:actor.bone(side+'Hand'),
    lever:actor.bone(side+'Grip').position,
    axis:inside.clone().multiply(model(side+'Hand')),
    first:model(side+'UpperArm'),second:model(side+'Forearm'),
    outside:side==='R'?new Vector3(.7,-.82,.42):new Vector3(-.74,-.86,.24),
    offset:side==='R'?0:REAR_GRIP
  }))
  const fingers=[],rightFingers=[]
  for(const [name,q] of held)if(/^[LR](Index|Middle|Ring|Pinky|Thumb)/.test(name))
    (name[0]==='L'?fingers:rightFingers).push({b:actor.bone(name),q})
  return {arms,fingers,rightFingers,chest:model('Chest')}
}
function settleHand(row,alpha){
  const {arm,elbow,hand,lever}=row
  const a=elbow.position.length(),b=hand.position.length()
  palm.copy(blade).multiply(row.axis)
  goal.set(0,row.offset,0).applyQuaternion(blade).add(grip)
  goal.sub(line.copy(lever).applyQuaternion(palm))
  // Shoulder height already includes this frame's breathing and weight shift.
  reach.copy(arm.position)
  parent.identity()
  for(let n=arm.parent;n?.isBone;n=n.parent){
    reach.applyQuaternion(n.quaternion).add(n.position)
    parent.premultiply(n.quaternion)
  }
  reach.subVectors(goal,reach)
  const d=clamp(reach.length(),Math.abs(a-b)+.004,a+b-.004)
  reach.normalize()
  const along=(a*a-b*b+d*d)/(2*d)
  hinge.copy(row.outside).addScaledVector(reach,-row.outside.dot(reach))
  hinge.setLength(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(reach,along)
  reach.multiplyScalar(d).sub(hinge)
  setArm(upper,row.first,hinge)
  setArm(lower,row.second,reach)
  arm.quaternion.slerp(parent.invert().multiply(upper),alpha)
  elbow.quaternion.slerp(upper.invert().multiply(lower),alpha)
  hand.quaternion.slerp(lower.invert().multiply(palm),alpha)
}

export class Poise{
  constructor(actor){
    this.actor=actor
    this.body=Object.fromEntries(actor.bones)
    this.joints=[...actor.bones.values()].map(b=>({q:b.quaternion,raw:new Quaternion()}))
    this.clean=new Vector3()
    this.neck=new Vector3()
    this.focus={}
    this.lanes=new Map()
    this.face={}
    this.keys=new Float64Array(9)
    this.grasp=actor.keeper?null:gripBasis(actor)
    this.right=!actor.keeper&&fingers(actor,'R')
    this.left=!actor.keeper&&fingers(actor,'L')
    this.reset()
  }
  save(){
    this.clean.copy(this.body.Hips.position)
    this.neck.copy(this.body.Head.position)
    for(const j of this.joints)j.raw.copy(j.q)
    this.applied=true
  }
  restore(){
    if(!this.applied)return
    this.body.Hips.position.copy(this.clean)
    this.body.Head.position.copy(this.neck)
    for(const j of this.joints)j.q.copy(j.raw)
    this.applied=false
  }
  reset(){
    this.restore()
    this.kind=null;this.signals=null;this.collected=false
    this.blocking=false
    this.age=0;this.pace=0;this.rush=0
    this.across=0;this.retreat=0;this.watch=0
  }
  sample(pose,g,dt,phase){
    const keeper=this.actor.keeper
    const span=keeper?(pose!=='Guard'&&pose.endsWith('Guard')&&this.actor.clips.get(pose)?.getClip().duration):beats[pose]
    const preview=!g||g.section?.kind==='studio'
    // Both hands travel with the same blade across stance, circling and
    // sprinting. A live block or strike owns its own contact motion.
    const step=(pose==='WalkBlade'||pose==='RunBlade')&&this.grasp&&(preview||!g.act&&!g.holdingGuard)
    const drawing=step&&g?.forge?.pose==='Draw'
    const take=drawing?curve((g.forge.age/g.forge.dur-.61)/.39):1
    // A held parry remains an active block. Its hands belong to the
    // contact solver until that action has finished.
    if(pose!=='Parry'||phase<.46)this.blocking=false
    else if(g?.holdingGuard)this.blocking=true
    const parry=pose==='Parry'&&!this.blocking&&phase>.56
    // Let the cross-cut clear the body before guiding the point upward.
    const start=pose==='CrossExit'?.59:.02
    const recover=!preview&&this.grasp&&(parry||pose.endsWith('Exit')&&phase>start)
    if((!span&&!recover&&!step)||g?.pair||(!keeper&&g?.forge&&(!drawing||!take))){
      this.kind=null;this.signals=null
      this.collected=pose==='Brace'||pose==='WalkBlade'&&g?.act?.name==='brace'
      if(pose==='SilkMoth'&&phase*120>33&&phase*120<62){
        this.save()
        this.lowCross(phase*120)
      }
      return
    }
    const kind=step?'Guard':pose
    if(this.kind!==kind){
      this.kind=kind
      this.pace=0;this.rush=0
      this.across=0;this.retreat=0;this.watch=0
      this.age=this.collected&&kind==='Guard'?1:0
    }
    this.collected=!!recover
    if(!drawing)this.age+=dt
    const t=preview?phase*(step?beats.Guard:span):recover?.74+.26*phase:this.age
    const gain=preview?1:curve(t/.36)
    // A Studio gait loop contains one stride. Avoid squeezing a complete
    // four-second breathing cycle into that half-second sample.
    const u=preview?step?0:phase:t/(span||beats.Guard)
    const idle=pose==='Idle'
    this.save()
    const high=(pose==='Guard'||recover)&&this.grasp
    if(idle||high){
      const anchor=idle?'Idle':'Guard'
      if(!this.lanes.has(anchor))this.lanes.set(anchor,startPose(this.actor,anchor))
      for(const {node,first} of this.lanes.get(anchor))node.copy(first)
    }
    const beat=TAU*phase
    const breath=sin(beat+.25)
    const face=this.signals=this.face
    face.breath=breath
    face.exhale=.5-.5*cos(beat+.25)
    face.blinkAge=lid((preview&&high?t+1:t)%30,idle?quiet:wary)
    face.glance=0;face.gazeY=0
    face.attention=idle?0:.59+.11*breath
    if(idle)this.rest(t,u,gain,preview,!!g)
    else if(high||step){
      const speed=step?(preview?pose==='RunBlade'?5.7:1.6:g.speed??0):0
      const blend=preview?1:1-Math.exp(-15*dt)
      this.pace+=(curve((speed-.15)/2.75)-this.pace)*blend
      this.rush+=(curve((speed-2.9)/2.8)-this.rush)*blend
      const p=g?.p,k=g?.keeper
      const moving=step&&!preview&&speed>.14&&p
      const along=moving?(p.vx*sin(p.face)-p.vz*cos(p.face))/speed:0
      const side=moving?(p.vx*cos(p.face)+p.vz*sin(p.face))/speed:0
      this.across+=(clamp(side,-1,1)-this.across)*blend
      this.retreat+=(clamp(-along)-this.retreat)*blend
      // Keep the watchful gaze near the guard's shoulders. Iron Bell is
      // nearly sixty centimetres taller in stance than the crouched Moth.
      const sight=p&&k&&g.fight&&!preview?Math.atan2(
        k.y-p.y+(targetHeight[k.style]??1.35)-1.4,
        Math.max(1.1,Math.hypot(k.x-p.x,k.z-p.z))):0
      this.watch+=(clamp(sight/RAD,-8,10)-this.watch)*(preview?1:1-Math.exp(-8*dt))
      this.collect(t,u,gain,preview,!step&&!!g,step?beat:0)
    }
    else this.guard(pose,t,beat,gain,preview,!!g)
    if(drawing){
      // While advancing, Draw ends inside the same RunBlade or WalkBlade
      // clip. There is no clip change to carry this last shoulder rotation.
      for(const {q,raw} of this.joints)q.slerp(raw,1-take)
      this.signals=null
    }else if(recover){
      // Recovery owns no damage or block window. Guide the returning
      // hand toward a single settled target instead of returning to the
      // old one-handed guard and reaching a second time.
      const alpha=parry?curve((phase-.56)/.44):curve((phase-start)/(1-start))
      this.body.Hips.position.lerp(this.clean,1-alpha)
      for(const {q,raw} of this.joints)q.slerp(raw,1-alpha)
      if(parry){
        const lock=curve((phase-.56)/.144)
        locate(this.body.Sword,grip,blade)
        settleHand(this.grasp.arms[1],lock)
        for(const {b,q} of this.grasp.fingers)b.quaternion.slerp(q,lock)
      }
      this.signals=null
    }
  }
  lowCross(f){
    // Silk Moth, 24 Hz. Track the descending hook before it catches
    // the sword at 42. Keep pressure through 54 and release into the turn.
    const b=this.body
    const look=wave(f,34.3,42.5,50.4,60.8)
    const reach=wave(f,36.2,43.1,55.3,61)
    const load=wave(f,39,46,54,60)
    if(this.actor.keeper){
      // Head is the only cervical joint. Tuck the chin toward the raised
      // collar as the shoulder takes the weight of the strike.
      b.Head.quaternion.multiply(degrees(change,-5*look,2*reach,20*reach))
      // Follow the low catch with the eyes, then look up at the
      // courier before opening the shoulders for the reverse cut.
      const carry=wave(f,42.7,53,56.2,62)
      lean(b.Head,22*carry,-4*carry,carry)
      // The seated portrait already supplies most of the 28 mm tuck.
      b.Head.position.addScaledVector(line.set(0,1,0).applyQuaternion(b.Head.quaternion),-(.028-keeperDrop)*reach)
      swivel(b.RThigh,b.RFoot,-12*load)
      swivel(b.RUpperArm,b.RHand,-16*reach)
      swivel(b.LUpperArm,b.LHand,-7*wave(f,42,46,50,53)+9*wave(f,52,55,57,62))
      return
    }
    this.signals=this.focus
    this.focus.gazeY=-.85*wave(f,33,38.6,50.8,58.1)
    this.focus.glance=-.27*reach
    b.Head.quaternion.multiply(degrees(change,-16*look+2*reach,6.4*reach,5*load))
    const liftEyes=wave(f,42.3,54.5,56.2,61)
    lean(b.Head,17*liftEyes,-10*liftEyes,liftEyes)
    swivel(b.LThigh,b.LFoot,-5*load)
    swivel(b.RThigh,b.RFoot,14*load)
    // Lead with the elbow into the catch. Reverse its roll as the
    // courier turns the flat against the hook, keeping the wrist open.
    const catchHook=wave(f,35.8,41.2,45.5,50.8)
    const peel=wave(f,48,53.5,55.7,58.8)
    const lift=wave(f,56.5,58.8,59.3,62)
    swivel(b.RUpperArm,b.RHand,-31*catchHook+22*peel-13*lift)
    // The open balance hand is separate from both closed sickle hands.
    const hand=wave(f,40,48,56,58.75)
    curl(this.left,f*.09,15*hand,1.6*hand)
    lean(b.LUpperArm,-7*hand,0,-3*hand)
    lean(b.LForearm,0,16*hand,-11*hand)
    lean(b.LHand,-hand,-4*hand,14*hand)
    const show=wave(f,41.6,50,55.5,59.5)
    lean(b.LForearm,3*show,0,0)
    b.LHand.quaternion.premultiply(change.setFromAxisAngle(line.copy(b.LHand.position).normalize(),-9*RAD*show))
  }
  mothStep(take,leg,spans){
    // Extend the trailing step during the two periods of free flight.
    // The offset is constant in stage space while the ball is planted.
    const f=take.frame,target=leg.target,keeper=this.actor.keeper
    if(!keeper&&leg.s<0){
      const load=wave(f,41.15,44.96,60.2,63.5)
      target.x-=load*(.122*take.s+.013*take.c)
      target.z+=load*(.122*take.c-.013*take.s)
    }
    // The courier rolls off her front boot first. Moth holds the far
    // leg against the turn, then draws it in for the high catch. Reuse
    // both surveyed footprints and the original handover frame.
    if(keeper!==(leg.s<0)||f<52.6||f>63.6)return
    const step=spans.find(row=>row[1]>=56&&row[1]<=58)
    if(!step)return
    const toeOff=keeper?59.06:58.38
    const u=clamp((f-toeOff)/(step[3]-toeOff)),t=curve(u)
    const w=keeper?wave(f,55.8,56.4,62.2,63.6):wave(f,52.6,53.58,60.6,61.84)
    // The surveyed lead ankle is already rolling up on the toe. Match
    // its flat position through the hold, then release that correction.
    const flat=keeper?0:1-t
    const x=(step[10]+(step[8]-step[10])*t+2*flat)*.001
    const z=(step[11]+(step[9]-step[11])*t-8*flat)*.001
    target.x+=w*(take.origin.x+take.c*x-take.s*z-target.x)
    target.z+=w*(take.origin.z+take.s*x+take.c*z-target.z)
    const support=wave(f,52.6,53.6,62.1,63.6)
    leg.transfer=Math.max(leg.transfer,support)
    const lift=(keeper?.056:.046)*Math.sin(Math.PI*u)**1.4
    leg.swingHeight+=(lift-leg.swingHeight)*support
    if(!keeper){
      const pitch=Math.asin(clamp(line.set(0,0,-1).applyQuaternion(leg.foot).y,-1,1))
      const roll=-9*wave(f,57.2,58.8,59.35,60.68)
      leg.foot.multiply(degrees(change,(roll-pitch/RAD)*w,0,0))
    }
  }
  rest(t,u,gain,preview,pin){
    const b=this.body
    const f=144*cycle(u),p=TAU*u
    const [pitch,rise,load,sweep,lift,wrist]=read(rooftop,f,0,this.keys)
    const breath=(rise-4)/9
    const shift=sin(p-.58)
    const look=wave(f,8,15,51,77)
    const open=wave(f,20,34,58,78)
    const soft=sin(p*2-1.24)
    const next=preview?0:wave(t%24,7.03,7.88,8.76,9.63)
    const turn=preview?0:wave(t%24,6.83,7.66,8.85,9.71)
    this.face.glance=clamp(-.46*look+.73*turn,-1,1)
    this.face.gazeY=clamp(.59*wave(f,7,13,54,86)-1.62*turn,-1,1)
    this.face.attention=clamp(look*.5+turn*.76)
    this.face.breath=breath
    this.face.exhale=wave(f,40,62,89,104)+.71*wave(f,114,121,128,137)
    if(pin){
      b.Hips.position.x+=gain*(.018+.024*shift-.028*turn)
      b.Hips.position.y+=gain*(.00079*load+.00043*rise-.009*turn)
      b.Hips.position.z+=gain*(.004*shift+.006*open+.01*turn)
    }
    lean(b.Spine,gain*(1.62*breath-3.6*turn),gain*(1.82*look-3.12*turn),gain*1.05*shift)
    lean(b.Chest,gain*(.61*breath-.87-2.1*turn),gain*(1.4*open-6*turn),gain*(-1.64*shift+.74*soft-2*turn))
    lean(b.Head,gain*(pitch*(1-turn)-1.73*breath-31*turn),gain*(3*look-9*turn),gain*(.82*look-2.08*turn))
    // The bracer turns first, then the finger pads close and release. Keep
    // this little inspection out of the first measured six-second breath.
    lean(b.RUpperArm,gain*(sweep-.48*breath+46*next),gain*11*next,gain*(2.14+.61*soft))
    lean(b.RForearm,gain*(5.7+.23*wrist+.089*lift+72*next),gain*15*next,-gain*(1.04+7*next))
    const check=preview?0:wave(t%24,7.58,8.14,8.31,8.78)
    lean(b.RHand,-gain*(2.14*breath+13*next-6*check),gain*7*next,gain*(13*next+14*check))
    lean(b.LUpperArm,gain*(-2.6-1.2*breath-6.6*next),0,-gain*.85)
    lean(b.LForearm,gain*(6.94+.18*lift+.9*soft),0,gain*.84)
    curl(this.left,p,gain*(12.1+3.8*soft),gain*1.7)
    if(next>0)inspection(b,next)
    curl(this.right,p,gain*(15.7-3.1*shift+14*next+15*check),gain*(2.6+3.1*check))
  }
  collect(t,u,gain,preview,pin,stride){
    const b=this.body
    const f=preview?48+96*cycle(u):t<1?24+24*t:48+96*cycle((t-1)/4)
    const [load,step,rib,x,y,reach,yaw,angle,roll]=read(ready,f,4,this.keys)
    const settle=preview?1:curve((t-.105)/.55)
    const breath=clamp((load+8)/24,-1,1)
    this.face.breath=breath
    this.face.exhale=wave(f,35,43,51,67)+wave(f,76,88,98,117)
    this.face.attention=.64-.12*breath
    this.face.glance=-.035*yaw*gain
    this.face.gazeY=.044*this.watch*gain
    if(pin){
      const rear=settle*(.56+.44*wave(f,57,87,103,136))
      b.Hips.position.x+=gain*(step*.0018-.026*rear)
      b.Hips.position.y+=gain*(load*.001-.016*rear)
      b.Hips.position.z+=gain*(.007+.0004*load+.032*rear)
    }
    lean(b.Spine,gain*(3.4+.45*rib),gain*(2.4-.12*yaw),-gain*1.55)
    lean(b.Chest,gain*(1.12+.67*rib),gain*(1.35-.5*yaw),-gain*.92)
    lean(b.Head,gain*(.7*this.watch-4.54-.731*rib),gain*(-5.5+.471*yaw),gain*2)
    // guard-step 38–64 and 123–145. Draw the point back and lower
    // the shoulder into each approach. Keep the eyes on the opponent.
    const advance=this.pace*gain,rush=this.rush*gain
    const loadFoot=advance*sin(stride-.26)
    const side=advance*this.across,back=advance*this.retreat
    if(advance){
      lean(b.Spine,-6.8*advance-2.1*rush+4.1*back,-3.1*loadFoot-3.3*side,-2.7*side)
      lean(b.Chest,-2.8*advance,4.7*loadFoot-1.4*side)
      lean(b.Head,7.5*advance+1.6*rush-3.1*back,-1.9*loadFoot+4.1*side,2.1*side)
    }
    // The hilt rises into guard as one unit from the first ready sample.
    // Elbows yield to the stride without a separate reach for the pommel.
    grip.copy(b.Hips.position)
    grip.x+=x*.001;grip.y+=y*.001;grip.z-=reach*.001
    grip.x+=.032*advance+.014*loadFoot+.016*rush+.026*side
    grip.y+=-.038*advance-.048*rush+.014*back
    grip.z-=.046*advance+.003*rush
    degrees(blade,angle-90-17*advance-6*rush+6*back,-yaw+3.8*loadFoot-6*rush+4.1*side,0)
      .multiply(change.setFromAxisAngle(yawAxis,RAD*roll))
    // Sprinting brings the right shoulder forward. Roll the handle in
    // the same direction while giving the knuckles room below the ribs.
    if(advance)blade.premultiply(degrees(change,4*advance+2*rush,6*advance+3*rush,-10*advance-4*rush))
    settleHand(this.grasp.arms[0],1)
    settleHand(this.grasp.arms[1],1)
    for(const {b,q} of this.grasp.fingers)b.quaternion.copy(q)
    for(const {b,q} of this.grasp.rightFingers)b.quaternion.copy(q)
  }
  guard(pose,t,p,gain,preview,pin){
    const b=this.body
    // Secondary weight and intent sit over each keeper's original clock.
    // None of these offsets applies during an attack, block or telegraph.
    const moth=pose==='MothGuard',iron=pose==='IronGuard'
    const heron=pose==='HeronGuard'
    const lung=preview?p:TAU*t/(iron?3.84:moth?2.07:heron?3.16:2.71)
    const breath=sin(lung+.25)
    const step=sin(p-.43)
    const rock=cos(lung-.35)
    const reset=wave(cycle(lung/TAU),.08,.33,.47,.83)
    if(pin){
      b.Hips.position.z-=gain*(.008+(iron?.006:.012)*step)
      b.Hips.position.x+=gain*(moth?.017:.011)*rock
      b.Hips.position.y+=gain*((moth?-.027:iron?-.016:-.009)+(iron?.009:.005)*breath)
    }
    lean(b.Spine,gain*((moth?-4.1:-2.2)+.86*breath),gain*1.64*step,gain*.9*rock)
    lean(b.Chest,gain*(.82*step-1.1),gain*(2.13*rock-.8*step),-gain*1.1*rock)
    lean(b.Head,gain*(1.9-1.22*breath),-gain*(2.11*rock+step),gain*.78*step)
    if(moth){
      // One crescent draws in as the other opens out.
      lean(b.Head,gain*(4.8-.74*rock),0,-gain*1.7*reset)
      lean(b.RUpperArm,-gain*3.6*reset,gain*2.5*step)
      lean(b.RForearm,gain*5.7*reset,0,gain*2.5*rock)
      lean(b.LForearm,gain*(3.7+2*step),-gain*5.5*reset)
      lean(b.LHand,gain*5.8*rock,gain*5.4*step)
    }else if(iron){
      // Set the hammer across the belt. The torso rises under the load.
      lean(b.Chest,gain*(1.8*breath-1.2),-gain*1.1*rock,gain*(1.84*reset-.7))
      lean(b.Head,gain*(1.13-.6*breath),gain*1.82*step)
    }else if(heron){
      // Let the spear level in a shallow arc while the shoulders counter.
      lean(b.Chest,gain*(3.2+1.45*rock),gain*(3.73*reset-1.55),-gain*1.54)
      lean(b.Head,-gain*(3.7+1.53*rock),-gain*(3.08*reset-1.49),gain*1.3)
    }else{
      lean(b.RUpperArm,-gain*(6.25+1.79*reset))
      lean(b.RForearm,gain*(5.83+1.86*step),gain*2.74*rock)
      lean(b.RHand,gain*1.76*breath,-gain*1.7*reset)
      lean(b.LUpperArm,gain*(3.57+2.18*step),-gain*4.12*reset)
    }
  }
}
