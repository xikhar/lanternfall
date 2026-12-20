// Fixed-step traversal. Path coordinates follow their support even when it is
// rolling in the waves. Rendering, IK, camera and events read this same phase.
import {local,world,ground,height,limits,clamp,mix,curve,hazardU,PI,angleDelta,turn,marketPlan} from './route.js'
import {advanceTrack,track} from './choreography.js'
import {sampleSource,sourceSeconds,movingClock} from './source-clock.js'

export const RAIL=.70, WALL=2.36
export const vaultHalf=s=>Math.min(4.04,s.kind==='ship'?1.90:s.w*.5-.28)
// The drop starts on the runner's current stride. The heel then takes
// weight, friction bleeds off the impulse and a folded left leg stands up.
// Keep the head low through the last pendant even on a diagonal entry.
export function evasion(g,a,heading){
  const s=g.section,yaw=angleDelta(s.yaw,heading),along=Math.cos(yaw)
  const incoming=Math.max(0,g.p.vx*Math.sin(heading)-g.p.vz*Math.cos(heading))
  const move={slide:true,kind:s.kind,incoming,duration:track.Slide.duration,
    peak:clamp(4.85+.44*incoming,4.85,8.64)}
  if(along<.55)return move
  for(const [j,h] of (s.hazards||[]).entries()){
    const [mode,v,side]=h,d=v-a.v
    if(g.tripped.has(j)||mode==='low'||d<0||d>(mode==='high'?5.34:4.64)||side&&a.u*side<0)continue
    move.peak=Math.max(move.peak,7.54)
    move.entry=d
    if(mode==='high'){
      move.station=v
      move.fade=clamp((d-.21)/9.8,.109,.148)
      // Keep the heel moving until the trailing shoulder crosses an early
      // banner. A far input carries more momentum into the glide.
      move.peak=clamp(Math.max(move.peak,(d+.31)/(.629*along)),7.54,9.27)
      move.duration=clamp(((d+.79)/along+Math.max(0,6-incoming)*.053)/(move.peak*.568),
        track.Slide.duration,1.35)
      return move
    }
    const eta=d/(move.peak*along)+Math.max(0,move.peak-incoming)*.0087
    const center=hazardU(s,h,g.time+eta)
    const landing=a.u+Math.tan(yaw)*d
    if(Math.abs(landing-center)>1.14)return move
    const bank=limits(s,v)
    const lo=side===1?1.64:-bank,hi=side===-1?-1.64:bank
    let dir=landing>center?1:-1
    if(center+dir*1.19<lo||center+dir*1.19>hi)dir*=-1
    const dx=clamp(center+dir*1.19,lo,hi)-landing
    return {...move,dodgeX:dx,until:clamp(eta,.148,.52),side:dir}
  }
  return move
}
const slideClock=movingClock('Slide')
export function slidePhase(g,act){
  const x=clamp(act.age/act.dur)
  const time=x*slideClock.seconds
  if(act.station==null)return sampleSource(slideClock,time)
  const eta=clamp((act.entry-.39)/Math.max(5.2,act.incoming),.128,.159)
  const lead=Math.max(0,11/24-eta*slideClock.seconds/act.dur)
  const phase=sampleSource(slideClock,time+lead*curve(act.age/eta)*(1-curve((time-.46)/1.25)))
  const d=act.station-local(g.section,g.p,g.time).v
  const cover=.63+.048*x+.322*curve((-d-.55)/1.38)
  return clamp(Math.min(phase,cover))
}
export function slideVelocity(g,heading,drive,dt){
  const a=g.act,p=g.p,t=slidePhase(g,a)
  const rise=curve((t-.878)/.122)
  const heel=mix(a.incoming,a.peak,curve((a.age+.006)/.148))
  const drag=a.station==null?.206:clamp(.222+(a.entry-2.5)*.097,.212,.514)
  const skid=mix(heel,3.52,curve((t-drag)/(.714-drag)))
  // A little steering while the heel scrapes. The full stick takes over
  // as soon as the plant comes underneath the pelvis.
  if(drive>.1){
    const turnRate=.85+10.9*rise
    a.face+=clamp(angleDelta(a.face,heading),-turnRate*dt,turnRate*dt)
  }
  p.face=turn(p.face,a.face,20,dt)
  return mix(skid,drive,rise)
}
const palmPath=[
  [.17,-.37,-.30],[.23,-.456,-.371],[.36,-.53,-.387],[.54,-.54,-.369],
  [.66,-.515,-.337],[.72,-.48,-.275],[.773,-.424,-.173],[.847,-.38,-.12]
]
function slidePalm(t){
  let i=1
  while(i<palmPath.length-1&&t>palmPath[i][0])i++
  const a=palmPath[i-1],b=palmPath[i],u=clamp((t-a[0])/(b[0]-a[0]))
  return {x:mix(a[1],b[1],u),z:mix(a[2],b[2],u)}
}
export function steerDodge(g,dt){
  const a=g.act,s=g.section,p=g.p
  if(!a?.dodgeX)return
  const fraction=curve(a.age/a.until)-curve((a.age-dt)/a.until)
  const dx=a.dodgeX*fraction
  p.x+=s.cos*dx;p.z+=s.sin*dx
}
const towards=(p,s)=>p.vx*s.sin-p.vz*s.cos
const copy=p=>({x:p.x,y:p.y,z:p.z})
const phase=(u,l,h)=>curve((u-l)/(h-l))
const pullHeights=[1.75,1.60,1.41,1.21,1.02,.85,.66,.49,.25,.05,0]
const pullReach=[.23,.26,.276,.272,.246,.202,.144]
function keyed(list,t){
  const u=Math.min(list.length-1,t*10)
  const i=Math.min(list.length-2,Math.floor(u))
  return mix(list[i],list[i+1],u-i)
}
function lip(s,u,edge){
  if(edge!=null)return height(s,u,edge,4)+.027
  if(s.kind!=='roof')return height(s,u,.034)+.027
  const q=Math.abs(u)/(s.w*.05)
  const x=Math.floor(q)*s.w*.05
  return mix(height(s,x,0),height(s,x+s.w*.05,0),q%1)+.137
}
const catchV=k=>k.edge??(k.s.kind==='roof'?-.07:.034)
function holdHeight(k,t){
  const {u,s}=k
  const l=lip(s,u-.21,k.edge),r=lip(s,u+.21,k.edge)
  // A hand each side of the glazed ridge is lower than its central cap.
  // Use the upper hand at full extension and lower the chest to the second
  // hand when the elbows bend, before transferring weight onto the knee.
  return mix(Math.max(l,r),Math.min(l,r),phase(t,.084,.393))
}
function begin(g,pose,s,a,opt={}){
  const p=g.p
  g.jumpMotion=g.arc=null;g.wallPush=g.slideNext=false
  const move=g.traverse={pose,s,age:0,t:0,dur:track[pose].duration,u:a.u,v:a.v,y:a.y,face:p.face,...opt}
  g.grounded=false;g.coyote=0;g.jumped=false;g.jumpAge=0;g.landing=0
  g.jumpBuffer=g.hookBuffer=g.attackBuffer=0;g.act=null
  const cue=track[pose].markers[0]
  g.emit(cue.event,{where:pose==='Ledge'?handPoint(move,'R',g.time):copy(p),kind:s.kind,pose,phase:0})
  return move
}
function vaultStation(start,bar,end,t){
  const before=t<.42
  const alpha=before?t/.42:(t-.42)/.58
  return before?mix(start,bar-.15,1.52*alpha-.52*alpha*alpha):mix(bar-.15,end,.58*alpha+.42*alpha*alpha)
}
function compression(t){return .041*phase(t,.365,.48)*(1-phase(t,.48,.61))}
// Replay the in-place motion in the fitting room with the equivalent hand
// locations of a straight flat approach. The subject faces +z here.
export function previewHold(pose,t){
  if(pose==='Slide'){
    const {x,z}=slidePalm(t)
    return {pose,t,override:{L:{x:-x,y:.006,z}}}
  }
  let x=.21,y=1.75,z=.23
  if(pose==='Vault'){
    x=.34;y=RAIL+compression(t);z=-vaultStation(-1.82,0,1.94,t)
  }else if(pose==='Mantle'){
    z=keyed(pullReach,t)-1.17*phase(t,.595,1)
    y=keyed(pullHeights,t)+.027*phase(t,.53,.876)
  }else if(pose==='WallRun'){
    x=.458;y=1.225;z=.114
  }
  return {pose,t,age:1,override:{L:{x,y,z},R:{x:-x,y,z}}}
}
// Targets are expressed in world space. The IK pass rotates each chain within
// its reach and retains the FK wrist orientation made in Blender.
export function handPoint(k,side,time){
  const {pose,s,u,t}=k
  if(pose==='Slide'){
    const {x,z}=slidePalm(t),a=local(s,k.p,time),phi=k.p.face-s.yaw
    const dx=x*Math.cos(phi)+z*Math.sin(phi),dz=z*Math.cos(phi)-x*Math.sin(phi)
    const palm=ground(s,a.u+dx,a.v+dz,time,a.y)
    palm.y=clamp(palm.y-k.p.y,-.194,.193)+k.p.y+.006
    return palm
  }
  if(pose==='Vault')return world(s,k.x+.34,k.bar,time,height(s,0,k.bar)+RAIL)
  if(pose==='Ledge'||pose==='Mantle'){
    const x=u+(side==='L'?-.21:.21)
    return world(s,x,catchV(k),time,lip(s,x,k.edge))
  }
  if(pose==='WallRun'){
    const v=mix(k.v,k.end,t)
    return world(s,WALL-.042,clamp(v+.114,s.wall[0]+.04,s.wall[1]-.04),time,wallLift(k,t)+1.225)
  }
  return null
}
export function wallReady(g,a=local(g.section,g.p,g.time)){
  const s=g.section
  return !!s.wall&&a.u>-.65&&a.u<WALL&&a.v>=s.wall[0]-3.16&&a.v<s.wall[0]+1.61&&g.grounded&&!g.act
}
export function wallLift(k,t){
  const v=mix(k.v,k.end,t)
  const base=mix(k.y,height(k.s,0,k.end),t)
  const face=height(k.s,WALL-.5,v)
  return mix(base,face+1.30+.385*Math.sin(PI*t),phase(t,-.03,.32)*(1-phase(t,.59,1)))
}
export function approach(g,i,a){
  const s=g.section,p=g.p
  if(g.fight||!g.grounded||g.act)return false
  if(wallReady(g,a)&&i.jump&&i.f>.17&&(i.r>.23||a.u>.8)){
    const end=s.wall[1]+1.12
    begin(g,'WallRun',s,a,{end,dur:clamp((end-a.v)/10,.76,1.06)})
    return true
  }
  if(!s.vaults)return false
  for(const bar of s.vaults){
    const d=bar-a.v
    if(d<.23||d>1.82||Math.abs(a.u)>vaultHalf(s)+.12||i.f<.1)continue
    if(towards(p,s)<2.8&&!i.jump&&d>.62)continue
    const x=clamp(a.u,-vaultHalf(s)+.25,vaultHalf(s)-.49)
    begin(g,'Vault',s,a,{bar,x,end:bar+1.94})
    return true
  }
  return false
}
// Block non-vaulting bodies at the front face of the rail. The same test
// operates in reverse. Airborne boots can clear the timber unaided.
export function solid(g,i,old,a){
  const p=g.p,s=g.section,t=g.time
  if(s.vaults)for(const bar of s.vaults){
    if(Math.abs(a.u)>vaultHalf(s)+.21||Math.abs(a.v-bar)>.32)continue
    if(a.y>=height(s,a.u,bar)+RAIL-.025)continue
    const side=old.v>bar?1:-1
    const correction=bar+side*.321-a.v
    const vel=towards(p,s)
    p.x+=correction*s.sin;p.z-=correction*s.cos
    if(vel*correction<0){p.vx-=vel*s.sin;p.vz+=vel*s.cos}
    a.v+=correction
  }
  if(!s.wall)return
  const [from,to]=s.wall
  if(a.v<from-.22||a.v>to+.22||a.u<WALL-.25||a.u>WALL+1.08)return
  // The posts have a rounded lead-in. A glancing run slides onto the near side.
  const dx=a.u>WALL+.5?WALL+1.09-a.u:WALL-.26-a.u
  const dz=old.v<from?from-.221-a.v:to+.221-a.v
  if(Math.abs(dz)<Math.abs(dx)){
    const speed=towards(p,s)
    p.x+=s.sin*dz;p.z-=s.cos*dz;a.v+=dz
    if(speed*dz<0){p.vx-=s.sin*speed;p.vz+=s.cos*speed}
  }else{
    const speed=p.vx*s.cos+p.vz*s.sin
    p.x+=s.cos*dx;p.z+=s.sin*dx;a.u+=dx
    if(speed*dx<0){p.vx-=s.cos*speed;p.vz-=s.sin*speed}
  }
}
export function tryCatch(g,i){
  const s=g.section,p=g.p,n=g.next
  if(!n||s.exit!=='jump'||!g.jumped||g.act||p.vy>-.45||i.f<-.25||towards(p,n)<1.42)return false
  const b=local(n,p,g.time)
  if(b.v<-.38||b.v>.054||Math.abs(b.u)>Math.min(limits(n,0),n.w/2-.54))return false
  const below=height(n,b.u,0)-b.y
  if(below<.136||below>1.83)return false
  begin(g,'Ledge',n,b)
  p.vx=p.vy=p.vz=0
  return true
}
// Catch the moving canvas lip when a descending runner reaches it too low
// for a boot plant. The silk roof and the market awnings start at different
// stations. Hands, supporting feet and the pull-up use the same moving lip.
export function tryAwning(g,s,b,i){
  if(s.kind!=='ship'||i.f<-.35||towards(g.p,s)<1.4)return false
  const full=s.landing==='silk',edge=full?6.5:marketPlan(s).start
  const x=Math.abs(b.u)
  if(b.v<edge-.215||b.v>edge+.067||(!full&&x<2.34)||x>5.32)return false
  const center=Math.sign(b.u)*clamp(x,full?0:2.56,5.10)
  const dt=Math.max(0,edge-b.v)/towards(g.p,s)
  const below=height(s,center,edge,4)-b.y-dt*g.p.vy
  if(below<.124||below>1.818)return false
  const f=g.flight
  g.flight=null
  begin(g,'Ledge',s,b,{edge,silk:true,u:center,startU:b.u,fall:f,vy:g.p.vy})
  g.p.vx=g.p.vy=g.p.vz=0
  return true
}
export function tryTumble(g,impact,a){
  const s=g.section
  if(impact<10.68||g.act||g.fight||g.speed<4.6||towards(g.p,s)<3.86)return
  // A long moving drop on the clear deck or terrace can be converted into a roll.
  const space=Math.min(s.l-2,...(s.vaults||[]).filter(v=>v>a.v).map(v=>v-1.85),
    ...(s.hazards||[]).filter(h=>h[1]>a.v).map(h=>h[1]-3.16))-a.v
  if(space<2.55||!['ship','terrace','bridge'].includes(s.kind))return
  const silk=s.kind==='ship'&&a.y>2.58
  if(silk&&(Math.abs(a.u)>2.12||a.v>11.55||s.landing!=='silk'))return
  const length=clamp(g.speed*.556,2.55,Math.min(4,space,silk?14.12-a.v:4))
  begin(g,'Tumble',s,a,{end:a.v+length,silk})
}
function release(g,k,i,amount=1){
  const s=k.s,p=g.p
  g.traverse=null;g.grounded=true;g.coyote=.115;g.jumpAge=0;g.landing=0
  if(g.index!==s.id)g.enter(s.id)
  const speed=(i.f>.2?6.55:1.65)*amount
  p.face=s.yaw;p.vx=s.sin*speed;p.vz=-s.cos*speed;p.vy=0
  if(k.pose!=='Tumble')g.emit('land',{where:copy(p),impact:k.pose==='Mantle'?.26:.49,kind:s.kind})
  if(k.pose==='WallRun')g.boost=.93
  g.lastGround=p.y
}
function placed(g,q,k,dt){
  const p=g.p
  p.vx=(q.x-p.x)/dt;p.vy=(q.y-p.y)/dt;p.vz=(q.z-p.z)/dt
  p.x=q.x;p.y=q.y;p.z=q.z
  p.face=turn(p.face,k.s.yaw,17,dt)
}
export function traverse(g,dt,i){
  const k=g.traverse,p=g.p,{pose,s,u,v,y}=k
  const clock=g.time
  if(pose==='Ledge'){
    k.age+=dt;k.t=(k.age/.74)%1
    const h=holdHeight(k,0)-1.75
    const settle=phase(k.age,0,.157)
    const lane=mix(k.startU??u,u,settle)
    const depth=mix(y,h,settle)+Math.max(k.vy||0,-3*Math.max(0,y-h)/.157)*k.age*(1-clamp(k.age/.157))**2
    placed(g,world(s,lane,mix(v,catchV(k)-.23,settle),clock,depth),k,dt)
    if(i.jump)k.climb=true
    if(i.f<-.5||i.roll){
      g.traverse=null;g.jumpAge=.7
      if(k.fall){g.flight=k.fall;g.flight.age=Math.min(g.flight.age,2.6)}
      p.vx=-s.sin;p.vz=s.cos;p.vy=-2
    }else if((k.climb&&k.age>.142||i.f>.2&&k.age>.352)){
      begin(g,'Mantle',s,local(s,p,clock),{edge:k.edge,silk:k.silk})
    }
    return
  }
  const t=advanceTrack(g,k,dt,mark=>{
    if(mark.event==='palm'||mark.event==='pull')return handPoint(k,'R',clock)
    if(pose==='WallRun')return world(s,WALL-.074,Math.max(s.wall[0]+.1,mix(v,k.end,k.t)),clock,wallLift(k,k.t)+.29)
    return copy(p)
  })
  let q
  if(pose==='Vault'){
    // Arrive at the rail on the palm key, then accelerate out of contact.
    const station=vaultStation(v,k.bar,k.end,t)
    const x=mix(u,k.x,phase(t,0,.284))
    q=ground(s,x,station,clock)
    q.y-=compression(t)
  }else if(pose==='WallRun'){
    const on=phase(t,0,.169)*(1-phase(t,.707,1))
    const x=mix(mix(u,0,phase(t,.57,.98)),WALL-.50,on)
    q=world(s,x,mix(v,k.end,t),clock,wallLift(k,t))
    if(t>.66&&i.jump)k.launch=true
  }else if(pose==='Mantle'){
    const station=catchV(k)-keyed(pullReach,t)+1.17*phase(t,.595,1)
    const floor=height(s,u,Math.max(k.edge||0,station))
    q=world(s,u,station,clock,mix(holdHeight(k,t),floor,phase(t,.53,.876))-keyed(pullHeights,t))
  }else{
    const station=mix(v,k.end,t+.025*Math.sin(t*2*PI))
    // The shoulder establishes the line, then the back foot can steer
    // out of it. An early lateral input should survive the roll.
    const wide=Math.min(k.silk?2.09:Infinity,limits(s,station))
    const weight=phase(t,.31,.62)*(1-phase(t,.87,1))
    const side=clamp((k.side||0)+i.r*weight*dt*2.04,-.69,.69)
    k.side=clamp(u+side,-Math.max(wide,Math.abs(u)),Math.max(wide,Math.abs(u)))-u
    q=ground(s,u+k.side,station,clock,k.silk?4:0)
  }
  placed(g,q,k,dt)
  if(t>=1){
    release(g,k,i,pose==='Mantle'?.64:1)
    if(k.launch){g.jumpBuffer=.112;g.wallPush=true}
  }
}
