import {AIR_G,linePlant,pressPlant,releasePose} from './line-jump.js'
import {settleJump} from './jump.js'
// The player owns both ends of a crossing. A hook press casts the line,
// a release edge cuts it. A held hook can oscillate indefinitely.
// The spool and pendulum live entirely in fixed-step simulation time.
import {clamp,curve,mix,ease,dist,facing,turn,angleDelta,ringPosition,ground,local,vec,limits} from './route.js'
import {silkLevel} from './route.js'
import {RELEASE,track} from './choreography.js'
import {sampleSource,sourceSeconds} from './source-clock.js'
import {tryTumble,tryAwning,WALL} from './parkour.js'
const copy=({x,y,z})=>({x,y,z})
const HANG=1.55, CAST=8/24
// The winch is tuned in metres of lift. Scale the velocity by the square
// root of the acceleration ratio to preserve clearance under heavier gravity.
const WINCH_G=15, PACE=Math.sqrt(AIR_G/WINCH_G)
export function lineExtent(f,age){
  if(f.leg)return clamp((age/f.cast-.054)/.728)
  return clamp((age-f.fire)/(f.cast-f.fire))
}
export function swingPhase(f,pose){
  if(pose==='Hook')return sampleSource('Hook',sourceSeconds('Hook')*clamp((f.age-(f.load||0))/(f.grab-(f.load||0))))
  if(pose==='Release'){
    const t=clamp(f.age/(f.uncoil||track.Release.duration))
    return sampleSource('Release',sourceSeconds('Release')*t*(.6+.4*t))
  }
  // Blend from the wrist catch into actual angle and momentum. The
  // sling can reverse, so a looping time fraction would get out of sync.
  const age=f.age-f.grab
  // Use angular velocity near the crest. The horizontal coordinate stalls
  // here even while shoulders, wrists and legs are still moving.
  const outer=Math.min(f.t,.71)
  const original=.15*clamp((f.age-f.cast)/.66)+.85*clamp((outer-.012)/.904)
  const theta=clamp(Math.atan2(f.omega,Math.sqrt(13.6/f.radius)*f.angle)*2/Math.PI)
  const crest=1-theta*(.09+.31*theta)
  const arc=mix(original,crest,curve((f.t-.505)/.205))
  return mix(sampleSource('Swing',age),arc,curve(age/(f.leg?.39:.665)))
}
const tangent=(p,face)=>p.vx*Math.sin(face)-p.vz*Math.cos(face)
const lateral=(p,face)=>p.vx*Math.cos(face)+p.vz*Math.sin(face)
const pressed=i=>i.strike||i.hook
const up=(f,i)=>i.jump&&f.age>.082||(f.button==='strike'?i.strikeReleased:i.hookReleased)
export function relayReady(g){
  const f=g.flight,s=g.section
  if(!s.relay||f?.leg!==0||f.mode!=='sail'||f.age<.12)return false
  const eye=ringPosition(s,g.next,g.time,true)
  return dist(g.p,eye)<19.4&&g.p.y>eye.y-12&&dist(g.p,eye)>4.4
}
export function castLine(g,i,leg=0){
  const s=g.section,n=g.next,p=g.p,a=ringPosition(s,n,g.time,leg===1)
  if(!a||!n||g.dead||g.traverse||g.fight)return false
  const inFace=facing(p,a)
  if(Math.abs(angleDelta(i.angle??p.face,inFace))>1.25)return false
  const button=i.strike?'strike':'hook'
  const relay=s.relay&&!leg
  const aim=relay?ringPosition(s,n,g.time,true):ground(n,0,n.start??4,g.time)
  const outFace=facing(a,aim)
  const f={mode:'tether',button,age:0,t:0,leg,inFace,outFace,entry:copy(p),span:dist(p,a),from:copy(p),
    relay:!!relay,angle:-1.5,omega:.1,lean:0,drift:0,driftV:0,boost:false,manual:false,repeats:0,
    cast:leg?.14:CAST,fire:leg?0:3/24,grab:leg?.265:track.Hook.duration,
    ready:false,pu:0,oldFace:p.face,releaseT:0,exitGap:dist(a,aim)}
  // An early second ring can interrupt the flip or its settling pose.
  f.flipping=!!(leg&&g.turned)
  linePlant(g,f)
  g.flight=f
  g.hookBuffer=0;g.jumpBuffer=0;g.jumped=true
  g.arc=null;g.wallPush=g.slideNext=false;g.move=null
  g.turned=false
  g.act=null;g.coyote=0;g.landing=0;g.stamina=0
  g.flame=Math.max(1,g.flame-12)
  g.emit('hook',{where:copy(a)})
  if(leg)g.emit('chain')
  // Space on the cast belongs to takeoff. A true button release is
  // honored even if both edges arrived between simulation samples.
  if(f.button==='strike'?i.strikeReleased:i.hookReleased)letGo(g,i)
  return true
}
// Both sides of the spool handoff see the same deck. Applying this
// only once the rope was taut used to teleport a falling runner upward.
function clearLip(g,f,p,dt){
  const s=g.section,b=local(s,p,g.time)
  if(b.v>s.l+5.2||Math.abs(b.u)>=s.w*.5||f.entry.y<s.y-(s.kind==='ropeway'?2.15:s.fold||1)-.21)return
  const edge=ground(s,b.u,Math.min(s.l,b.v),g.time,b.y).y
  const d=b.v-s.l
  const lip=edge+.18-.18*Math.max(0,d)**2
  const release=curve((d-.48)/4.72)
  const across=curve((s.w*.5-Math.abs(b.u))/1.85)
  if(!f.ready){
    // A falling cast made while a foot could still strike the deck slides
    // over the edge, with the bending knee paying for the last few cm.
    const w=curve((f.age-f.load)/(f.cast-f.load))
    const y=mix(edge,lip,w)
    if(p.y<y&&d<.48){
      const before=p.y-p.vy*dt
      p.y=mix(p.y,Math.max(p.y,Math.min(y,before+dt*2.8)),across)
      p.vy=Math.max(p.vy,(p.y-before)/dt)
    }
    return
  }
  const round=lip+.5*(p.y-lip+Math.sqrt((p.y-lip)**2+.14))
  const delta=mix(round,p.y,release)-p.y
  p.y+=across*delta*curve((f.age-f.cast)/.2)
}
function closeSpool(f,p,a){
  f.inFace=facing(p,a)
  const reach=dist(p,a)
  const down=a.y-p.y-HANG
  f.radius=Math.max(1.2,Math.hypot(reach,down))
  f.angle=-Math.atan2(reach,down)
  const s=Math.sin(f.angle),c=Math.cos(f.angle),v=tangent(p,f.inFace)
  f.omega=clamp((v*c+p.vy*s)/f.radius,-.42,.85)
  f.reel=clamp(v*s-p.vy*c,-9,1.3)
  f.initial=f.radius
  f.startAngle=f.angle
  f.ready=true
  f.t=clamp(.5+f.angle/3.02)
}
function swingStep(g,f,a,dt,i){
  const p=g.p,s=g.section,old=copy(p)
  const prior=f.omega
  const length=clamp(f.initial*.64,8.1,10.35)
  // Damped winch takes up slack under load without changing the wrist target.
  const rest=length-1.42*curve((f.angle+.22)/1.15)
  const accel=11.6*(rest-f.radius)-5.2*f.reel
  f.reel=clamp(f.reel+dt*clamp(accel,-30,30),-7.7,4.5)
  f.radius+=dt*f.reel
  const v=f.omega,r=f.radius
  const direction=Math.sign(v)||1
  const pump=(.034+.23*Math.max(0,i.f))*Math.cos(f.angle)**2
  const drag=(.104+.59*Math.max(0,-i.f))
  const limit=Math.sign(f.angle)*Math.max(0,Math.abs(f.angle)-1.27)
  const torque=-13.6*Math.sin(f.angle)/r+direction*pump-drag*v-.46*v*f.reel/r
    -(f.age>f.cast+.45?limit*13.8:0)
  f.omega=clamp(v+torque*dt,-2.16,2.16)
  f.angle+=f.omega*dt
  if(prior*f.omega<=0)f.extreme=Math.abs(f.angle)
  if(prior>0&&f.omega<=0){f.repeats++;f.cued=false}
  f.t=clamp(.5+f.angle/3.02)
  const t=f.t
  // Bend around a corner rather than intersecting the ship's stem. A soft
  // split of signed arc length leaves the tangent continuous at the nadir.
  const x=r*Math.sin(f.angle)
  const delta=angleDelta(f.inFace,f.outFace)
  const bend=Math.abs(Math.sin(delta*.5))
  const fillet=bend*3.38*curve((f.age-f.cast)/.64)
  const go=.5*(x+Math.sqrt(x*x+fillet*fillet))
  const back=x-go
  const incoming=vec(f.inFace),outgoing=vec(f.outFace)
  const heading=f.inFace+delta*curve((x+5.7)/10.4)
  const side=curve((f.age-f.cast)/.75)
  const bow=s.id===0?curve((x+10.8)/11.9)*curve((f.age-f.cast)/.62):0
  const bias=f.drift*side
  p.x=a.x+incoming.x*back+outgoing.x*go+Math.cos(heading)*bias
  p.z=a.z+incoming.z*back+outgoing.z*go+Math.sin(heading)*bias
  if(bow)p.z=mix(p.z,a.z+5.72+bias*.32,bow)
  p.y=a.y-r*Math.cos(f.angle)-HANG
  clearLip(g,f,p,dt)
  p.vx=(p.x-old.x)/dt;p.vz=(p.z-old.z)/dt;p.vy=(p.y-old.y)/dt
  p.face=turn(p.face,heading,7.6,dt)
  if(!f.cued&&f.omega>0&&t>=RELEASE[0]&&t<=RELEASE[1]){
    f.cued=true;g.emit('releaseCue',{where:copy(p)})
  }
}
function letGo(g,i){
  const f=g.flight,p=g.p,s=g.section
  const t=f.t
  const dy=p.y-ground(g.next,0,g.next.start??4,g.time).y
  f.cancelledStep=!!f.plant
  if(!f.cancelledStep){g.grounded=false;g.jumpMotion=null}
  f.emitted=f.ready?1:lineExtent(f,f.age)
  f.manual=true;f.releaseT=t;f.mode='sail';f.age=0;f.t=0;f.exit=copy(p)
  f.boost=f.ready&&t>=RELEASE[0]&&t<=RELEASE[1]&&f.omega>.26
  if(f.boost){
    g.perfect++;g.flame=Math.min(100,g.flame+12)
    g.emit('perfectRelease',{where:copy(p)})
  }
  // An upward kick from the recoiling silk is available on the upswing.
  // No endpoint lerp. Timing and momentum determine where the player falls.
  if(f.ready&&f.omega>0&&t>.47){
    const gain=curve((t-.50)/.225)*curve((1.066-t)/.125)*curve(f.omega/.62)
    const current=tangent(p,f.outFace),side=lateral(p,f.outFace)
    const forward=Math.max(0,current)
    const silk=g.next.landing==='silk'&&!f.relay
    const high=f.relay||g.next.y-s.y>2
    // The last barge rises under a lower eye. Keep the sail loaded for
    // another beat so its forward stalls can be cleared on either tack.
    const lift=(silk?17.6:g.next.kind==='ship'&&!f.relay?17.64:high?16.48:15.72)+(.8-t)*5.4+(p.vy-10)*.275+.35*(i.f-.7)
    // A short reel on a relay starts lower and has farther to climb.
    const preload=(f.leg?.97:.19)*curve((.71-t)/.04)
    p.vy+=gain*clamp(lift+preload-p.vy,0,12+preload)
    // Only a loaded line can impart this impulse. On roomy launches trade
    // extra height for forward drive. Keep the rise early in the
    // release window and on the first leg of a two-ring crossing.
    const rate=mix(1,PACE,curve(gain/.36))
    const margin=p.vy*p.vy/(2*WINCH_G)+Math.min(0,dy)
    const redirect=f.relay?0:.086*curve((margin-.28)/5.74)*gain*curve((t-.656)/.056)
    p.vy*=rate*(1-redirect)
    const drive=forward*(s.id===0?.284:.405)+Math.max(0,f.exitGap-9)*.427+.32-(s.id===0?.9:0)
    const speed=mix(current,drive*(1+redirect),gain)*rate
    const lateralV=(side*(1-.82*gain)+f.lean*.93)*rate
    f.gust=gain;f.rate=rate*(1+redirect)
    p.vx=Math.sin(f.outFace)*speed+Math.cos(f.outFace)*lateralV
    p.vz=-Math.cos(f.outFace)*speed+Math.sin(f.outFace)*lateralV
  }
  f.sailTime=clamp((p.vy+Math.sqrt(Math.max(0,p.vy*p.vy+2*AIR_G*dy)))/AIR_G,.55,2.65)
  f.apex=p.vy/AIR_G
  f.initialV=copy({x:p.vx,y:p.vy,z:p.vz})
  f.uncoil=clamp(f.sailTime*.48,.20,track.Release.duration)
  if(!f.cancelledStep)releasePose(g,f,0)
  g.emit('release',{where:copy(p),boost:f.boost})
}
function land(g,s,a,y,speed,i){
  const p=g.p,f=g.flight,hit=-p.vy/PACE
  p.y=y;p.vy=0;g.grounded=true;g.flight=null;g.landing=.28;g.coyote=.115;g.jumped=false
  const next=s===g.next
  if(next)g.enter(s.id)
  else g.invuln=.18
  g.emit('land',{where:copy(p),impact:clamp(hit/12)})
  const v=clamp(speed,0,8.6)
  p.vx=Math.sin(s.yaw)*v;p.vz=-Math.cos(s.yaw)*v
  g.boost=next&&f.boost?1.26:0
  g.jumpMotion=null
  if(next)tryTumble(g,hit,local(s,p,g.time))
  if(!g.traverse&&g.move?.pose!=='Flip'){
    settleJump(g,f.lead)
    g.jumpMotion.lineImpact=curve((hit-5.7)/6.3)
  }
  return true
}
// A strip of silk and both awnings meet a central service aisle. The same
// lateral collision holds during the last few metres of a free descent and
// after touchdown, so passing a post can't snap a character across a stall.
export function deckEdge(p,s,a,entering=false){
  if(s.kind!=='ship'||a.v<0||a.v>s.l)return false
  const deck=limits(s,a.v)
  const first=s.landing==='silk'?14.8:5.2
  if(a.v<first-.6||a.v>s.l-8.9||a.y>4.13)return false
  if(a.y>2.55&&silkLevel(s,a.u,a.v)!=null)return false
  if(a.y>2.55&&Math.abs(a.u)>2.29)return false
  if(a.y>2.52&&a.v<first-.024&&Math.abs(a.u)>1.8)return false
  const radius=deck+.59*curve((a.y-.12)/3.8)
  const ideal=clamp(a.u,-radius,radius),dx=clamp(ideal-a.u,-.041,.041),u=a.u+dx
  if(Math.abs(dx)<1e-6)return false
  if(entering&&Math.abs(ideal-a.u)>.49)return false
  p.x+=dx*s.cos;p.z+=dx*s.sin
  const tangent=p.vx*s.cos+p.vz*s.sin
  if(tangent*dx<0){p.vx-=s.cos*tangent;p.vz-=s.sin*tangent}
  a.u=u
  return true
}
// A heel can catch the outer strip of a silk awning. Give the body a
// fraction of a step to shift over that boot. Outside the reach of a boot
// the folded sail slips down the side of the hull.
function grazeWing(p,s,b,dt){
  const x=Math.abs(b.u),dir=Math.sign(b.u)
  if(x<5.18||b.v<5.16||b.v>s.l-8.85)return
  const top=silkLevel(s,dir*5.30,b.v)
  if(top==null)return
  let shift=0
  if(x<=5.492&&b.y>top-.08&&b.y<top+1.41){
    shift=Math.max(-3.2*dt,Math.min(0,5.26-x))
  }else if(b.y<top-.08&&x<5.72){
    shift=Math.min(4.75*dt,5.72-x)
    const side=dir*lateral(p,s.yaw)
    if(side<.54){
      p.vx+=s.cos*dir*(.54-side);p.vz+=s.sin*dir*(.54-side)
    }
  }
  p.x+=s.cos*dir*shift;p.z+=s.sin*dir*shift
  b.u+=dir*shift
}
function sail(g,f,dt,i){
  const p=g.p,n=g.next,s=g.section
  if(relayReady(g)&&pressed(i)&&castLine(g,i,1))return
  f.t=clamp(f.age/f.sailTime)
  const old=p.y
  const forward=tangent(p,f.outFace),side=lateral(p,f.outFace)
  const rate=f.rate||1,t=f.age*rate
  const dv=rate*rate*clamp(i.f,-1,1)*(i.f>0?.69:4.85)
  const vx=forward+dv*dt
  const billow=s.id===0&&f.gust?5.8*f.gust*curve((t-.245)/.36)*(1-curve((t-1.10)/.42)):0
  const vz=ease(side,(i.r*4.2+billow)*rate,3.35,dt*rate)
  p.vx=Math.sin(f.outFace)*vx+Math.cos(f.outFace)*vz
  p.vz=-Math.cos(f.outFace)*vx+Math.sin(f.outFace)*vz
  p.x+=dt*p.vx;p.z+=dt*p.vz
  p.y+=dt*(p.vy-.5*AIR_G*dt);p.vy-=AIR_G*dt
  p.face=turn(p.face,f.outFace+.195*i.r,5.05,dt)
  releasePose(g,f,dt)
  if(p.vy<0){
    for(const a of [s,n]){
      const u=local(a,p,g.time)
      if(a.kind==='ship')grazeWing(p,a,u,dt)
      if(u.v<-.04||u.v>a.l+.04||Math.abs(u.u)>a.w*.5-.11)continue
      if(a===n&&tryAwning(g,a,u,i))return
      deckEdge(p,a,u,true)
      const floor=ground(a,u.u,u.v,g.time,u.y+.215).y
      if(old>=floor-.12&&p.y<=floor+.007){
        // A missed landing behind the gunwale is a fall. The deck clamp
        // cannot rescue a miss by teleporting through a stall or the hull.
        if(Math.abs(u.u)>limits(a,u.v,u.y)+.009)continue
        if(a.wall&&u.v>a.wall[0]-.23&&u.v<a.wall[1]+.23&&u.u>WALL-.26&&u.u<WALL+1.09)continue
        return land(g,a,u,floor,tangent(p,a.yaw),i)
      }
    }
    if(p.y<s.y-16||f.age>4.6){
      g.flight=null;g.crash()
    }
  }
}
export function advanceSwing(g,dt,i){
  const f=g.flight,p=g.p,s=g.section
  f.age+=dt
  f.lean=ease(f.lean,i.r,5.2,dt)
  if(f.mode==='sail')return sail(g,f,dt,i)
  if(pressed(i))f.button=i.strike?'strike':'hook'
  if(up(f,i))return letGo(g,i)
  f.driftV+=dt*(i.r*6.5-1.65*f.driftV-.9*f.drift)
  f.drift=clamp(f.drift+dt*f.driftV,-3.6,3.6)
  const a=ringPosition(s,g.next,g.time,!!f.leg)
  if(!f.ready){
    p.face=turn(p.face,f.inFace,7.9,dt)
    if(f.plant){pressPlant(g,f,dt);return}
    p.x+=p.vx*dt;p.z+=p.vz*dt;p.vy-=17.2*dt;p.y+=p.vy*dt
    clearLip(g,f,p,dt)
    f.t=.075*clamp((f.age-f.load)/(f.cast-f.load))
    if(f.age>=f.cast-1e-7)closeSpool(f,p,a)
  }else swingStep(g,f,a,dt,i)
}
