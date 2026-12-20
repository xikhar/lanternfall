// The boot is attached to its support through preparation and recovery.
// The two airborne shots share the real apex. Only a missing foothold or
// a nearby obstacle can shorten the run-up, never an extra input edge.
import {clamp,local,height,curve,mix} from './route.js'
import {track} from './choreography.js'
import {sourceSeconds,sampleSource} from './source-clock.js'

// Pose time remains on the source film in Studio. While playing, compress
// each window separately so the toe, crest and support keys follow physics.
// Durations below are fixed simulation ticks. A full step gets 32 ticks of
// load, then 44 up and 42 down. The short hop has its own takeoff and fall.
const leap={load:32/120,rise:44/120,down:42/120,height:1.24}
const hop={load:35/120,rise:27/120,down:24/120,height:.5,land:76/120}

export function jumpStage(g,pose,standing,age=0,seconds){
  const source=sourceSeconds(pose)??track[pose].duration
  const dur=seconds??source,rate=source/dur
  return g.jumpMotion={pose,age,standing,dur,rate,t:sampleSource(pose,age*rate)??clamp(age/dur)}
}
function sample(m,dt){
  m.age=Math.min(m.dur,m.age+dt)
  m.t=m.age>=m.dur-1e-7?1:sampleSource(m.pose,m.age*m.rate)??clamp(m.age/m.dur)
}
export const loadingJump=g=>!!g.jumpMotion?.load
export const absorbing=g=>!!g.jumpMotion?.recover&&g.jumpMotion.t<(g.jumpMotion.standing?.364:.395)
export function leaveJump(g){
  g.arc=null;g.jumpMotion=null
}

function roomForStep(g,a,i){
  const s=g.section,forward=Math.cos(i.angle+Math.atan2(i.r,i.f)-s.yaw)
  const along=forward*clamp(Math.hypot(i.r,i.f))
  let time=g.speed<1.42?.192:sourceSeconds('JumpLoad')
  if(along<.28)return time
  const rate=Math.max(5.38,Math.min(8.45,g.speed))*along
  time=Math.min(time,(s.l-a.v-.055)/rate)
  // Clear a low silk or a beam with a moving boot. Enter the last plant
  // already in progress when Space was pressed on the final stride.
  for(const [j,[kind,v,side]] of (s.hazards||[]).entries()){
    if(kind!=='low'||g.tripped.has(j)||side&&a.u*side<0||v<=a.v)continue
    time=Math.min(time,(v-a.v-.47)/rate-.113)
  }
  for(const v of s.vaults||[])if(v>a.v)time=Math.min(time,(v-a.v-.36)/rate-.135)
  return Math.max(0,time)
}
function push(g,m){
  const p=g.p,standing=m.standing,a=local(g.section,p,g.time)
  const {rise,down,height:h}=standing?hop:leap
  const crossing=g.section.exit==='jump'&&g.section.l-a.v<4.8
  // Spend part of a short crossing on the last stride. This keeps an
  // early press catchable by hand and a lip press landable on both feet.
  const speed=crossing?clamp(6.65-4.28*m.runup,5.22,6.65):6.55
  const lead=m.lead||''
  g.arc={standing,age:0,rise,down,h,speed,lead,fresh:true}
  g.jumped=true;g.grounded=false;g.coyote=g.jumpAge=g.jumpBuffer=g.landing=0
  g.move=null
  p.vy=2*h/rise
  const shot=jumpStage(g,standing?'Hop':'Leap'+lead,standing,0,rise)
  shot.runup=m.runup
  if(!standing&&m.runup<.18)shot.fade=.175
  g.emit('jump',{where:{x:p.x,y:p.y,z:p.z},kind:g.section.kind,side:standing?undefined:lead?'R':'L'})
}
// Both Space and the manual hook use the last visibly planted foot.
export function strideLead(g){
  const hint=g.strideHint
  const phase=hint&&g.time-hint.time<.084?(hint.phase+hint.hz*(g.time-hint.time))%1:.5
  return phase>.79||phase<.24?'L':''
}
export function readyJump(g,dt,i,a){
  let m=g.jumpMotion
  if(m?.recover){
    sample(m,dt)
    if(absorbing(g)){
      if(i.roll)m.slide=true
      if(i.jump)m.again=true
      return
    }
    if(m.slide)g.slideNext=true
    if(m.again)g.jumpBuffer=.145
    if(m.t>=1||m.slide||i.roll||g.jumpBuffer>0||m.standing&&Math.hypot(i.f,i.r)>.12){
      g.jumpMotion=m=null
    }
  }
  if(m?.load){
    // The intent belongs to this push until the foot has left the ground.
    g.jumpBuffer=0
    sample(m,dt)
    if(m.t===1||!g.grounded)push(g,m)
    return
  }
  if(!(g.jumpBuffer>0&&g.coyote>0)||g.act||g.arc)return
  const standing=g.grounded&&Math.hypot(i.r,i.f)<.17&&g.speed<2.1
  const lead=standing?'':strideLead(g)
  const pose=standing?'HopLoad':'JumpLoad'+lead
  const {load}=standing?hop:leap
  const runup=!g.grounded||g.wallPush?0:standing?load:Math.min(load,roomForStep(g,a,i))
  g.move=null;g.wallPush=false;g.jumpBuffer=g.landing=0
  if(runup<dt*.999){push(g,{standing,runup:0,lead});return}
  m=jumpStage(g,pose,standing,load-runup,load)
  m.load=true;m.runup=runup;m.start=g.time;m.lead=lead
}
export function jumpSpeed(g,speed){
  const m=g.jumpMotion
  if(g.arc)return speed*(g.arc.standing?.52:g.arc.speed/6.55)
  if(m?.standing)return 0
  if(m?.load)return Math.min(speed,g.section.exit==='jump'?5.38:6.24)
  if(m?.recover)return Math.min(speed,mix(5.38,6.55,curve((m.t-.4)/.6)))
  return speed
}
export function jumpAirTime(g){
  const q=g.arc
  if(!q||q.age>q.rise+q.down)return
  return q.rise+q.down-q.age
}
export function airborne(g,dt){
  const p=g.p,q=g.arc
  if(!q){
    p.vy-=21.6*dt;p.y+=p.vy*dt
    return
  }
  // The release tick is the shared film sample on the toe, not the
  // next sample already above it. Start integrating on the next tick.
  if(q.fresh){q.fresh=false;return}
  // Integrate exactly across the apex. On a drop, gravity continues below
  // the starting support until the player reaches another surface.
  const up=clamp(q.rise-q.age,0,dt)
  const falling=clamp(q.rise+q.down-q.age-up,0,dt-up)
  const step=(seconds,gravity)=>{
    p.y+=seconds*(p.vy-gravity*.5*seconds)
    p.vy-=seconds*gravity
  }
  if(up>0)step(up,2*q.h/(q.rise*q.rise))
  if(falling>0)step(falling,2*q.h/(q.down*q.down))
  if(dt>up+falling)step(dt-up-falling,21.6)
  q.age+=dt
  if(g.move?.pose==='Flip'||g.act)return
  let m=g.jumpMotion
  if(!m)return
  if(q.age+1e-7>=q.rise&&!m.fall){
    m=jumpStage(g,q.standing?'HopFall':'Fall'+q.lead,q.standing,Math.max(0,q.age-q.rise),q.down)
    m.fall=true
  }else sample(m,dt)
  if(!m.fall||m.t<.16)return
  // Match the reaching boot to the next actual support on a step up or
  // down. On a flat deck this is the retimed source phase.
  let s=g.section,a=local(s,p,g.time)
  if(g.next&&a.v>s.l&&s.exit!=='grapple'){s=g.next;a=local(s,p,g.time)}
  if(a.v<-.24||a.v>s.l+.24)return
  const gap=Math.max(0,a.y-height(s,a.u,a.v,a.y)),d=2*q.h/(q.down*q.down)
  const eta=(p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+2*d*gap)))/d
  const next=clamp(1-eta/m.dur)
  const reveal=curve((m.age/m.dur-.16)/.52)
  const prev=q.lastPhase||0
  m.t=clamp(mix(m.t,next,reveal),prev,Math.min(1,prev?prev+dt*3/m.dur:1))
  q.lastPhase=m.t
}
export function touchdown(g){
  const q=g.arc
  g.arc=null
  if(!q||g.turned||g.act||g.traverse){g.jumpMotion=null;return}
  settleJump(g,q.lead,q.standing)
}
export function settleJump(g,lead='',standing=false){
  g.landing=0
  const m=jumpStage(g,standing?'HopLand':'JumpLand'+lead,standing,0,standing?hop.land:undefined)
  m.recover=true
}

// A weapon stays in guard in the air. A converted keeper sweep may
// already have lifted the courier, so it joins a later part of the arc.
export function bladePose(g,pose){
  const m=jumpStage(g,pose,false)
  m.blade=true
  if(pose==='BladeHop'){
    const v=g.p.vy,h=Math.max(0,g.p.y-g.section.y)
    m.dur=Math.max(.08,(v+Math.sqrt(v*v+40.96*h))/20.48)
    if(m.dur<.53){m.entry=.18;m.t=m.entry;m.fade=.148}
  }
  return m
}
export function advanceBladeJump(g,dt){
  const m=g.jumpMotion
  if(!m?.blade)return
  sample(m,dt)
  if(m.entry)m.t=mix(m.entry,1,m.t)
  if(m.pose==='BladeLand'&&m.t>=1)g.jumpMotion=null
}
