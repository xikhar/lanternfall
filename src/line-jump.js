// Share the same running takeoff, apex, reaching boot and contact frame
// between a manual tether and an ordinary jump. Rope time is independent.
// Feet can finish the current stride while the hand is already aiming.
import {clamp,curve,local,ground,mix,limits} from './route.js'
import {jumpStage,strideLead} from './jump.js'
import {sourceSeconds} from './source-clock.js'

// The reel, launch and land all share this acceleration. Keep the
// vertical velocity, foot prediction and pose clock on one parabola.
export const AIR_G=24
export function linePlant(g,f){
  const p=g.p,s=g.section,m=g.jumpMotion,a=local(s,p,g.time)
  const old=g.arc||g.flight
  f.lead=old?.lead??m?.lead??strideLead(g)
  f.load=0
  if(g.grounded){
    // Tip presses are as late in the plant as the remaining support allows.
    const duration=sourceSeconds('JumpLoad'),slide=!!g.act?.slide
    const c=Math.max(.7,Math.cos(f.inFace-s.yaw))
    const time=(s.l-a.v-.063)/(c*Math.max(g.speed,6.18))
    const max=m?.load&&!m.standing?m.dur-m.age:duration
    const steps=clamp(Math.floor(Math.min(time,max,slide?duration:g.speed>2.6?5/24:7/24)*120+.001),0,40)
    if(steps>=3){
      f.load=steps/120
      const along=p.vx*Math.sin(f.inFace)-p.vz*Math.cos(f.inFace)
      f.approach={vx:p.vx,vz:p.vz,speed:clamp(along,6.18,slide?6.45:8.4)}
      let take=m
      if(!m?.load||m.standing){
        take=jumpStage(g,'JumpLoad'+f.lead,false,duration-f.load)
        take.load=true;take.lead=f.lead;take.runup=f.load;take.start=g.time
        // A running cast needs time to get the free foot down before the
        // knee can take weight. Trim the last support along with the
        // approach, instead of skipping straight to the planted key.
        if(f.load>=.158)take.t=Math.min(.157,take.t)
        if(slide){take.sliding=true;take.fade=.244}
      }
      take.tether=true
      f.begin=take.t
      f.fire+=f.load;f.cast+=f.load;f.grab+=f.load
      f.plant=take
      return
    }
    leavePlant(g,f)
  }else{
    // A second ring or a rescue after jumping must never give extra lift.
    // Keep whichever knee and phase the player was actually showing.
    if(m&&/^(Leap|Fall)L?$/.test(m.pose)){
      f.entryPose=m.pose;f.entryPhase=m.t
    }else{
      f.entryPose=(p.vy>=0?'Leap':'Fall')+f.lead
      f.entryPhase=p.vy>=0?clamp(1-p.vy/7.4,.08,.9):clamp(-p.vy/11,.1,.9)
    }
    g.jumpMotion=null
  }
}
function leavePlant(g,f){
  const p=g.p
  const v=Math.max(6.18,p.vx*Math.sin(f.inFace)-p.vz*Math.cos(f.inFace))
  p.vx=Math.sin(f.inFace)*v;p.vz=-Math.cos(f.inFace)*v
  p.vy=5.75
  f.plant=null;g.grounded=false
  f.entryPose='Leap'+f.lead;f.entryPhase=0
  g.jumpMotion=null
  g.emit('jump',{where:{x:p.x,y:p.y,z:p.z},kind:g.section.kind,side:f.lead?'R':'L'})
}
export function pressPlant(g,f,dt){
  const p=g.p,s=g.section,m=f.plant,h=f.approach
  g.carry(dt)
  const t=curve(f.age/f.load),speed=h.speed
  p.vx=mix(h.vx,Math.sin(f.inFace)*speed,t)
  p.vz=mix(h.vz,-Math.cos(f.inFace)*speed,t)
  p.x+=p.vx*dt;p.z+=p.vz*dt
  const q=local(s,p,g.time)
  // Keep support under the final step where the court balustrade
  // narrows. A tap here must leave the courier on this side of the rail.
  const width=Math.min(limits(s,q.v,q.y),s.w*.5-.06)
  const push=clamp(q.u,-width,width)-q.u
  if(push){
    p.x+=push*s.cos;p.z+=push*s.sin
    const side=p.vx*s.cos+p.vz*s.sin
    if(push*side<0){p.vx-=side*s.cos;p.vz-=side*s.sin}
    q.u+=push
  }
  p.y=ground(s,q.u,q.v,g.time,q.y).y
  m.t=mix(f.begin,1,clamp(f.age/f.load));m.age=m.dur*m.t
  if(f.age>=f.load-1e-7)leavePlant(g,f)
}
// A falling player may be reaching a roof, a moving sail or the original
// platform after a cancelled cast. Measure time to that actual surface.
export function descentTime(g,f,normal){
  const {p,section:s,next:n}=g
  if(p.vy>=0)return normal
  let eta=normal
  for(const deck of [s,n]){
    const q=local(deck,p,g.time)
    const v=q.v+Math.min(.52,Math.max(0,normal))*(p.vx*deck.sin-p.vz*deck.cos)
    if(v<-.36||v>deck.l+.36||Math.abs(q.u)>deck.w*.5+.18)continue
    const gap=p.y-ground(deck,q.u,v,g.time,q.y+.25).y
    if(gap<-.25)continue
    eta=(p.vy+Math.sqrt(p.vy*p.vy+2*AIR_G*Math.max(0,gap)))/AIR_G
    if(deck===n)break
  }
  return Math.max(0,eta)
}
export function openingPose(f){
  const t=Math.max(0,f.age-f.load)
  const name=f.entryPose
  return {name,phase:clamp(f.entryPhase+t/sourceSeconds(name))}
}
export function releasePose(g,f,dt){
  if(g.move?.pose==='Flip')return
  const up=f.apex
  const rising=f.age<up
  const pose=(rising?'Leap':'Fall')+f.lead
  let m=g.jumpMotion
  if(m?.pose!==pose){
    m=jumpStage(g,pose,false)
    m.silk=true
    m.fall=!rising
  }
  if(rising){
    // The ring release in tether-drop f65–90 passes through a compressed
    // tuck, a long running split, then a brief suspension at the crest.
    const u=clamp(f.age/up)
    m.t=u+u*(1-u)*(.52-.2*u)
  }else{
    const start=Math.max(0,up)
    const down=Math.max(.18,f.sailTime-start)
    const t=clamp((f.age-start)/down)
    const eta=descentTime(g,f,f.sailTime-f.age)
    const aim=mix(t,1-clamp(eta/down),curve(t/.47))
    const prev=m.t||0
    m.t=clamp(aim,prev,Math.min(1,prev+dt*3.5))
  }
  m.age=m.t*m.dur
}
