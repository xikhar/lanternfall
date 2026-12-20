// Distances and attack timing are tied to the same measured rig motion used
// by the game. The arena solver uses metres and seconds at a fixed 120 Hz.
import {track,houses,groundHits} from './choreography.js'
import {clamp,curve,angleDelta,ease,facing,dist,turn,local,limits,world,ground} from './route.js'
import {bodyContact} from './contact.js'
import {actionPhase} from './performance.js'

export const position=p=>({x:p.x,y:p.y,z:p.z})
export const phase=actionPhase
export const within=(before,after,t)=>before<t&&after>=t
export const forward=(p,face,d,r=0)=>{
  const sx=Math.sin(face),cz=Math.cos(face)
  p.x+=sx*d+cz*r;p.z+=sx*r-cz*d
}
export function confine(s,p,t,stage=false){
  const a=local(s,p,t)
  const v=stage?clamp(a.v,1.08,s.l-3.21):a.v
  const u=clamp(a.u,-limits(s,v),limits(s,v))
  const b=world(s,u,v,t)
  p.x=b.x;p.z=b.z
}
export function moveRoot(body,a,dt,other){
  const info=track[a.pose],before=phase(a,-dt),after=phase(a)
  if(!info?.root?.length)return
  let f=0,r=0
  for(const [l,h,dx,dz] of info.root){
    const w=curve((after-l)/(h-l))-curve((before-l)/(h-l))
    r+=dx*w;f+=dz*w
  }
  const scale=body.scale||1
  const front=Math.cos(angleDelta(a.face,facing(body,other)))
  const room=Math.max(0,dist(body,other)-(a.stop??1.27))
  forward(body,a.face,front>.51?Math.min(f*scale,room):f*scale,r*scale)
}
export function sweep(a,who,to,dt,receiver,callback){
  const info=track[a.pose]
  if(!info?.hits)return
  const t=phase(a),prior=phase(a,-dt)
  for(const [j,[start,center,finish,hand]] of info.hits.entries()){
    if(a.delivered&(1<<j)||t<start||prior>finish)continue
    const contact=bodyContact(who,to,who.style==null?'courier':'keeper',a.pose,
      Math.min(finish,t),Math.max(start,prior),receiver,hand)
    if(contact){
      a.delivered|=1<<j;a.hit=true
      callback(contact,j,center)
      if(a.active===false)break
    }
  }
}
export function groundBeat(g,body,a,dt){
  const t=phase(a),name=a.pose
  const [at,offset]=groundHits[name]||[]
  if(at==null||a.ground||t+1e-7<at)return
  a.ground=true
  const where=position(body);where.y=g.section.y+.034
  forward(where,a.face,offset,name==='HeronVault'?-.167:name==='SilkIron'?.144:0)
  g.emit('groundHit',{where,pose:name,face:a.face,style:body.style,heavy:true,frame:a.frame!=null?at*120:undefined})
  if(a.wave)g.waves.push({...where,hit:false,r:.12,v:name==='IronSmash'?7.54:9.3,heavy:true})
}
const schools=[
  {hp:134,pace:4.46,pace2:5.73,break:2.1,
   patterns:[['ReedCounter','ReedThrust'],['ReedThrust','ReedCounter','ReedCounter']]},
  {hp:180,pace:5.6,pace2:7.74,break:1.8,
   patterns:[['MothRight','MothLeft','MothLeap','MothLeft'],['MothLeap','MothRight','MothLeft','MothLeap','MothRight']]},
  {hp:254,pace:2.81,pace2:4.45,break:3.35,
   patterns:[['IronSweep','IronSmash','IronSweep'],['IronSmash','IronSweep','IronSmash']]},
  {hp:283,pace:4.06,pace2:5.38,break:2.5,
   patterns:[['HeronThrust','HeronSpin','HeronVault','HeronThrust'],['HeronVault','HeronSpin','HeronThrust','HeronSpin']]}
]
// Range to move into before starting each attack. Sampled at the start,
// including space for the forward push. A long weapon has a blind spot.
const reach={
  ReedCounter:2.02,ReedThrust:2.41,
  MothRight:1.52,MothLeft:1.5,MothLeap:1.83,
  IronSweep:2.16,IronSmash:2.34,
  HeronThrust:3.05,HeronSpin:2.39,HeronVault:3.32
}
export function spawnKeeper(s,t){
  const style=s.duel-1,school=schools[style],house=houses[style]
  const k={...ground(s,style?1.35:0,style?13.4:s.l*.645,t),face:s.yaw+Math.PI,hp:school.hp,max:school.hp,
    style,school,title:house.title,scale:house.scale,guardPose:house.guard,
    state:'wait',elapsed:0,duration:1,index:0,next:0,level:s.duel,
    attack:{},hits:0,second:false,guard:0,poise:school.break,stagger:0,flash:0,
    read:0,readUntil:0,line:null,vx:0,vz:0,pressure:0,rhythm:0,side:1,retreat:0,reaction:0}
  return k
}
export function change(k,state,duration=1){
  k.state=state;k.duration=duration;k.elapsed=0
  k.motionId=(k.motionId??0)+1
  if(!['aim','slash','recover'].includes(state))k.attack.active=false
}
function aim(g,k,name){
  const info=track[name]
  const duration=info.duration*(k.second?.937:1)
  const wind=info.hits[0][1]*duration
  const wave=(name==='IronSmash'||name==='HeronVault')
  const lunge=info.root.reduce((t,r)=>t+Math.max(0,r[3])*k.scale,0)
  const heavy=info.heavy,style=k.style
  // Preserve the current body heading at the decision boundary. Turn into
  // the attack over the opening steps, then commit to that strike line.
  k.attack={name,pose:name,technique:name,active:true,age:0,duration,wind,heavy,wave,style,
    hits:info.hits,reach:k.scale*info.reach,lunge,hit:false,delivered:0,face:k.face,
    stop:style===3?1.92:style===2?1.53:style===1?1.02:1.26,
    nextHit:wind,signal:0}
  k.index++;k.pressure=0;k.reaction=0;k.vx=k.vz=0
  change(k,'aim',Math.max(.04,wind-.145))
  g.emit('wind',{where:position(k),face:k.face,style,pose:name,technique:name,heavy,wave,duration})
}
function attackStep(g,k,dt,damage){
  const a=k.attack,p=g.p
  const info=track[a.pose]
  const before=phase(a)
  a.age=Math.min(a.duration,a.age+dt)
  const q=phase(a)
  if(q<.24)k.face=a.face=turn(k.face,facing(k,p),12.8,dt)
  moveRoot(k,a,dt,p)
  if(info.air){
    const [start,end,h]=info.air
    const t=clamp((q-start)/(end-start))
    k.y=g.section.y+4*t*(1-t)*h*k.scale
  }
  const last=a.hits.at(-1)
  const end=last[2]*a.duration
  if(k.state==='aim'&&a.age>=k.duration)change(k,'slash',Math.max(.095,end-k.duration))
  if(k.state==='slash'&&a.age>end)change(k,'recover',a.duration-end)
  a.nextHit=99
  for(let j=0;j<a.hits.length;j++){
    const [first,at,until,hand]=a.hits[j]
    if(q<=until&&!(a.delivered&(1<<j)))a.nextHit=Math.min(a.nextHit,(at-q)*a.duration)
    if(j>=a.signal&&q>=Math.min(first,at-.098/a.duration)){
      a.signal++
      g.emit('enemySlash',{where:position(k),style:k.style,duration:a.duration,face:a.face,pose:a.pose,
        technique:a.pose,heavy:a.heavy,wave:a.wave,hand,strike:j})
    }
  }
  sweep(a,k,p,dt,g.act?.name==='parry'||g.act?.name==='brace',(contact,j)=>damage(g,a,contact,j))
  if(!a.active)return
  groundBeat(g,k,a,dt)
  if(q>=1){
    a.active=false;a.nextHit=99
    k.y=g.section.y
    k.hits=0
    const fast=k.style===1&&a.pose!=='MothLeap'
    const rest=(k.second?.22:.39)+(k.style===2?.23:0)
    if(fast&&k.index%3)change(k,'seek',.041)
    else if(k.style===3||k.style===1&&a.pose==='MothLeap'){
      k.side*=-1
      change(k,'retreat',k.style===3?.47:.39)
    }else change(k,'seek',rest)
  }
}
function advance(k,to,speed,right,dt){
  const s=Math.sin(to),c=Math.cos(to)
  k.vx=ease(k.vx,s*speed+c*right,16.8,dt)
  k.vz=ease(k.vz,-c*speed+s*right,16.8,dt)
  k.x+=dt*k.vx;k.z+=dt*k.vz
}
export function keeperStep(g,dt,damage){
  const k=g.keeper,p=g.p,s=g.section
  const d=dist(p,k),to=facing(k,p)
  if(k.hp<=0)return
  if(k.attack.active){attackStep(g,k,dt,damage);return}
  k.face=turn(k.face,to,10,dt)
  if(k.state==='bow'){
    if(k.elapsed>=k.duration)change(k,'seek',.35)
    return
  }
  if(k.state==='stun'){
    const t=clamp(k.elapsed/k.duration),prev=clamp((k.elapsed-dt)/k.duration)
    forward(k,k.face,-k.stagger*(curve(t/.36)-curve(prev/.36)))
    k.y=ease(k.y,s.y,17,dt)
    if(k.elapsed>=k.duration){k.y=s.y;if(k.duration>.74)k.poise=k.school.break;change(k,'seek',.17)}
    return
  }
  if(!k.second&&k.hp<=k.max*.48){
    k.second=true;k.side=-1;k.poise=k.school.break;k.index=0
    if(k.style>=1){g.emit('surge',{where:position(k),style:k.style});change(k,'retreat',.42)}
  }
  if(k.state==='retreat'){
    advance(k,to,-(k.style===1?2.55:1.78),k.side*(k.style===1?2.98:1.44),dt)
    if(k.elapsed>=k.duration)change(k,'seek',.12)
    return
  }
  const plan=k.school.patterns[Number(k.second)]
  let technique=plan[k.index%plan.length]
  if(k.style===3&&d<1.72&&k.index%3===1)technique='HeronSpin'
  if(k.style===1&&d>2.25&&k.index%3===2)technique='MothLeap'
  const preferred=reach[technique]
  const ready=k.elapsed>=k.duration
  if(d<=preferred+.044&&ready){
    if(k.style===3&&d<1.855&&k.retreat<=0){
      k.retreat=1.55;k.side*=-1;change(k,'retreat',.44);return
    }
    aim(g,k,technique);return
  }
  const speed=d>6?k.school.pace2:k.school.pace
  const distance=d-preferred+.14
  const go=clamp(distance*(d>preferred?4.12:2.88),-2.48,speed)
  const orbit=k.style===1?2.45:k.style===2?.46:k.style===3?1.49:1.01
  const r=ready?0:k.side*orbit*curve((8-d)/3.55)
  advance(k,to,go,r,dt)
}
