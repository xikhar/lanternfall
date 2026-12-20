// The movement clips have a 120 Hz clock shared with the feet and ground
// solver. Air tricks alter the pose only, so a second press cannot buy lift.
import {clamp,curve,mix,angleDelta,local,height} from './route.js'
import {track} from './choreography.js'
import {loadingJump,absorbing,jumpAirTime} from './jump.js'
import {movingClock,sampleSource,sourceSeconds} from './source-clock.js'

const flip=m=>m?.pose==='Flip'
const travel=m=>m&&(m.pose==='Start'||m.pose==='Stop'||m.pose.startsWith('Turn'))
const drift=m=>m?.pose.startsWith('Drift')
export const freeFlip=g=>flip(g.move)
export const settlingFlip=g=>g.move?.pose==='FlipLand'&&g.move.age<.175
export function moveStart(g,pose,detail={}){
  const {x,y,z}=g.p
  const a=g.move={pose,age:0,t:0,dur:track[pose].duration,face:g.p.face,source:movingClock(pose),...detail}
  g.emit('move',{pose,kind:g.section.kind,where:{x,y,z},duration:a.dur,air:!g.grounded})
  return a
}
export function airTime(g){
  if(g.flight)return g.flight.mode==='sail'?g.flight.sailTime-g.flight.age:0
  const remaining=jumpAirTime(g)
  if(remaining!=null)return remaining
  const p=g.p,s=g.section,a=local(s,p,g.time)
  const y=clamp(a.y-height(s,a.u,a.v,a.y),-5,8)
  return (p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+43.2*y)))/21.6
}
export function mayFlip(g){
  return !g.grounded&&!g.turned&&!g.act&&!g.traverse&&!g.fight&&airTime(g)>.495&&
    (!g.flight?g.jumped:g.flight.mode==='sail'&&g.flight.age>.094)
}
function fly(g,dur,mid=false){
  g.turned=true;g.landing=g.jumpBuffer=0
  g.jumpMotion=null
  return moveStart(g,'Flip',{dur,mid})
}
// Cooldown and edge ownership are explicit, as Space also drops the tether.
export function prepareMotion(g,dt,i){
  let m=g.move
  // Give the Shift + Space chord the same grace in either input order.
  if(g.act?.slide&&g.act.age<=.091&&i.jump&&g.grounded){
    g.act=null;g.stamina=0
    i={...i,rollHeld:true}
  }
  if(g.act||g.fight||g.traverse||g.dead||g.finished){
    g.move=null
    return
  }
  if(m){
    m.age+=dt
    if(drift(m))m.age%=m.dur
    m.t=clamp(m.age/m.dur)
    if(m.source){
      // The filmed landing spends most of its duration standing back up.
      // In a full-speed landing, keep time for the initial compression.
      const elapsed=m.pose==='FlipLand'?m.t*(.213+.787*m.t*m.t):m.t
      m.t=sampleSource(m.source,elapsed*sourceSeconds(m.source))
    }
    if(m.t>=1){
      if(m.pose==='FlipLoad'&&g.grounded){
        const p=g.p
        g.jumped=true;g.jumpAge=g.coyote=0;g.grounded=false
        // Let the feet leave a little later than the load and finish
        // the filmed rotation at the first contact with a level surface.
        const air=88/120
        p.vy=21.6*(air+dt)*.5
        fly(g,air)
        return
      }
      if(!flip(m)||g.flight||!g.arc&&airTime(g)>.08)g.move=m=null
    }
  }
  if(g.flight?.mode==='tether'){g.move=null;return}
  if(g.grounded){
    g.turned=false
    if(m?.pose==='FlipLoad')return
    if(absorbing(g)||settlingFlip(g))return
    const chord=loadingJump(g)&&g.time-g.jumpMotion.start<=.092&&i.roll
    if(chord||!loadingJump(g)&&i.jump&&(i.roll||i.rollHeld)){
      g.jumpMotion=null
      const v=Math.min(g.speed,6.55)
      moveStart(g,'FlipLoad',{vx:g.p.vx,vz:g.p.vz,speed:v})
      g.jumpBuffer=0;return
    }
    if(m?.pose==='FlipLand'&&(i.jump||i.roll||i.hook||i.strike||g.jumpBuffer>0||m.age>.214&&Math.hypot(i.r,i.f)>.1))g.move=null
  }else{
    // A distinct press just after letting go is an air trick. Keep that
    // edge through the first wrist-release keys, never reuse drop itself.
    const f=g.flight?.mode==='sail'?g.flight:null
    const trick=i.jump||i.roll
    if(f&&f.age<=.094&&trick&&!g.turned)f.flipWanted=true
    if((trick||f?.flipWanted)&&mayFlip(g)){
      if(f)f.flipWanted=false
      fly(g,g.arc?airTime(g):clamp(airTime(g)-.038,.46,track.Flip.duration),true)
    }
  }
}
export function afterMotion(g,i){
  const m=g.move
  if(g.traverse||g.act||g.fight||g.dead||g.finished||g.flight?.mode==='tether'){
    g.move=null
    return
  }
  if(g.grounded){
    if(g.turned){
      g.turned=false
      if(flip(m)){
        g.landing=0
        moveStart(g,'FlipLand')
      }
    }else if(drift(m))g.move=null
    return
  }
  if(flip(m))return
  if(g.flight?.mode==='sail'&&g.flight.age>.286&&airTime(g)>.257&&Math.abs(i.r)>(drift(m)?.18:.32)){
    const pose=i.r<0?'DriftL':'DriftR'
    if(m?.pose!==pose)moveStart(g,pose)
  }else g.move=null
}
// A camera reversal can be a full half-turn in a single simulation tick.
// Accelerate the hips into it and brake before the target. Keep the chosen
// shoulder through the short ambiguity when a stick crosses directly aft.
function headingDelta(face,heading,speed){
  const delta=angleDelta(face,heading)
  // Both the route and the opening step must use the same shoulder.
  const moving=Math.abs(speed)>.46
  const side=moving?Math.sign(speed):1
  return Math.abs(delta)>Math.PI-(moving?.094:.018)&&side*delta<0?delta+side*2*Math.PI:delta
}
export function guideHeading(g,heading,dt){
  const p=g.p
  const speed=g.time-(p.axisTime??-1)<dt*1.5?p.axisSpeed:0
  const delta=headingDelta(p.face,heading,speed)
  const accel=g.grounded?136:102
  const rate=Math.min(g.grounded?10.52:8.8,Math.sqrt(2*accel*Math.abs(delta)))
  const goal=clamp(delta*25,-rate,rate)
  const dv=accel*dt
  const next=clamp(goal,speed-dv,speed+dv)
  const step=next*dt
  p.face+=next*delta>0&&Math.abs(step)>Math.abs(delta)?delta:step
  p.axisSpeed=next
  p.axisTime=g.time
}
export function travelMotion(g,dt,i,heading,amount,run){
  const p=g.p,moving=amount>.08
  const stepping=p.walkPivot||g.striding&&g.speed>.36||g.move?.pose==='Stop'
  p.walkPivot=false
  if(!moving)g.striding=false
  if(g.act||!g.grounded||g.traverse||g.fight||g.flight||g.jumpMotion||g.landing>0)return false
  let m=g.move
  if(m?.pose==='FlipLoad'){
    const brake=1-curve(m.age/.247)
    p.vx=m.vx*brake;p.vz=m.vz*brake
    return true
  }
  if(m?.pose==='FlipLand'){
    const rise=curve((m.t-.16)/.32)
    p.vx=mix(p.vx,Math.sin(heading)*run*amount*rise,.186)
    p.vz=mix(p.vz,-Math.cos(heading)*run*amount*rise,.186)
    return true
  }
  const wantsRun=amount*run>3.68
  if(m?.pose==='Stop'&&moving)g.move=m=null
  if((m?.pose==='Start'||m?.pose.startsWith('Turn'))&&(!moving||!wantsRun))g.move=m=null
  const spin=g.time-(p.axisTime??-1)<dt*1.5?p.axisSpeed:0
  const delta=headingDelta(p.face,heading,spin)
  if(m&&(m.pose==='Start'||m.pose.startsWith('Turn'))&&Math.abs(angleDelta(m.face+m.delta,heading))>.904){
    // Keyboard diagonals, camera movement and another change of mind are
    // all legal. A new step starts from the actual outgoing velocity.
    g.move=m=null
  }
  if(!m){
    const speed=g.speed
    const pivot=curve((Math.abs(delta)-1.64)/1.22)
    if(!moving&&speed>3.88){
      const a=local(g.section,p,g.time)
      const forward=(p.vx*g.section.sin-p.vz*g.section.cos)/speed
      const room=forward>0?g.section.l-a.v:a.v
      // Reserve part of the take for settling the back foot after the
      // root has come to rest. Keep the last toe inside the playable lip.
      const dur=78/120
      const limit=Math.max(0,room-.052)/Math.max(.001,Math.abs(forward)*speed)
      const cap=clamp((2*limit-dt)/(dur*.85),.051,.566)
      m=moveStart(g,'Stop',{vx:p.vx,vz:p.vz,brake:cap,dur,limit,incoming:speed})
    }else if(!g.striding&&speed<.48&&amount>.69&&wantsRun){
      const dur=10/24+Math.abs(delta)*.018+pivot*.084
      m=moveStart(g,'Start',{delta,dur,pivot})
    }else if(wantsRun&&speed>3.84&&Math.abs(delta)>.953&&
        p.vx*Math.sin(heading)-p.vz*Math.cos(heading)<speed*.675){
      const turn=delta<0?'TurnL':'TurnR'
      // The filmed 180 has two distinct loads. The braking leg checks
      // the run, then the other one opens and drives out in the new line.
      const dur=(53+6*pivot)/120
      m=moveStart(g,turn,{delta,dur,incoming:speed,pivot,vx:p.vx,vz:p.vz,spin})
    }
  }
  if(moving)g.striding=true
  if(!travel(m)){
    // A second steering input can agree with facing while the feet are
    // still moving across the old line. Limit that change of velocity too.
    const speed=run*amount,x=Math.sin(heading)*speed,z=-Math.cos(heading)*speed
    // A reversal can carry speed through zero for a tick, including
    // when changing gait. Keep the moving foot in its swing.
    p.walkPivot=stepping&&moving&&speed>.36
    if(moving&&(Math.abs(delta)>.706||Math.hypot(p.vx-x,p.vz-z)>5.24)){
      // A key change halfway through the first step can reverse velocity
      // before the hips move. Gather instead of braking a second time.
      guideHeading(g,heading,dt)
      const gain=.109+.891*curve((Math.PI-Math.abs(delta))/2.28)
      moveTowards(p,x*gain,z*gain,36*dt)
      return true
    }
    if(!moving&&g.time-(p.axisTime??-1)<dt*1.5&&p.axisSpeed)guideHeading(g,p.face,dt)
    return false
  }
  const t=m.t
  if(m.pose==='Stop'){
    const brake=Math.min(1-curve(t/(.85*m.brake)),m.limit/dt)
    m.limit=Math.max(0,m.limit-brake*dt)
    p.vx=m.vx*brake;p.vz=m.vz*brake
  }else if(m.pose==='Start'){
    guideHeading(g,heading,dt)
    const speed=amount*run*(.04+.96*curve((t-.228*m.pivot)/(1-.228*m.pivot)))
    moveTowards(p,Math.sin(heading)*speed,-Math.cos(heading)*speed,40*dt)
  }else{
    const u=m.pivot
    const aim=m.face+m.delta
    const change=angleDelta(aim,heading)
    const arc=curve((t-.036)/.848)
    const prev=p.face
    // A changing view steers the exit without replacing the whole yaw
    // curve in a single tick. Carry its velocity into the following gait.
    const adjust=m.extra||0
    m.extra=adjust+clamp((change*arc-adjust)*26*dt,-3.6*dt,3.6*dt)
    const carry=m.spin*.034*(1-Math.exp(-28*m.age))*(1-curve((t-.133)/.705))
    const target=m.face+m.delta*arc+m.extra+carry
    p.face=prev+clamp(angleDelta(prev,target),-11.52*dt,11.52*dt)
    p.axisSpeed=angleDelta(prev,p.face)/dt;p.axisTime=g.time
    const brake=1-curve(t/.248)
    // Push while the other foot still checks the old line. Waiting
    // for both legs to unload loses a short reversal entirely.
    const exit=curve((t-mix(.675,.214,u))/mix(.322,.614,u))
    const push=.925+.075*curve((t-.7)/.29)
    const turn=1.9*(1-brake)*(1-exit)*(1-u)
    const course=m.face+(m.delta+change)*curve((t-.019)/.795)
    const out=run*amount*exit*push
    const vx=m.vx*brake+Math.sin(course)*turn+Math.sin(heading)*out
    const vz=m.vz*brake-Math.cos(course)*turn-Math.cos(heading)*out
    moveTowards(p,vx,vz,52*dt)
  }
  return true
}
function moveTowards(p,x,z,distance){
  const dx=x-p.vx,dz=z-p.vz
  const t=clamp(distance/Math.max(.0001,Math.hypot(dx,dz)))
  p.vx+=dx*t;p.vz+=dz*t
}
