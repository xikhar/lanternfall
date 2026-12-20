import {courtStages} from './lens.js'
import paths from './stage-paths.js'
import {Vector3} from 'three'
import {silkBeats,sequences,houses,PARRY_TIME} from './choreography.js'
import {bladeContact,hasDuel,segment} from './contact.js'
import {clamp,curve,dist,facing,angleDelta,local,world,mix,limits} from './route.js'
import {position,groundBeat,change,forward} from './strikes.js'

export const takeNames=Object.keys(paths)
const shaft=new Vector3(),tip=new Vector3()
function sample(p,n){
  const x=clamp(p.frame,0,120),t=x%1,table=paths[p.pose]
  const i=Math.floor(x),v=table[i][n],w=table[Math.min(120,i+1)][n]
  return (v+(w-v)*t)*.0001
}
function frame(p,n,target,old){
  const x=sample(p,n),y=sample(p,n+1),z=sample(p,n+2)
  const a=p.origin.x+x*p.c-z*p.s
  const b=p.origin.z+x*p.s+z*p.c
  const dir=p.face+sample(p,n+3)
  const w=old?curve((p.clock??p.age)/p.blend):1
  target.x=old?mix(old.x,a,w):a
  target.y=old?mix(old.y,p.origin.y+y,w):p.origin.y+y
  target.z=old?mix(old.z,b,w):b
  target.face=old?old.face+angleDelta(old.face,dir)*w:dir
}
export function stageFrame(p){
  frame(p,8,p.camera,null)
  p.camera.pitch=sample(p,12)
  p.camera.fov=sample(p,13)
  return p.camera
}
export function pairedPose(pair,hero,keeper){
  frame(pair,0,hero,pair.heroStart)
  frame(pair,4,keeper,pair.rivalStart)
  stageFrame(pair)
}
export function makeTake(pose,origin,face,start=0){
  const {threat}=sequences[pose]
  return {pose,age:start/24,clock:0,dur:5,duration:5,frame:start,t:start/120,face,
    origin,c:Math.cos(face),s:Math.sin(face),camera:{},cursor:silkBeats[pose].filter(n=>n<start).length,
    read:!!threat,threat,start,rate:1,ground:false,damage:0}
}
// Fit both complete root trajectories to the room at the current heading.
// A fixed inset would pull the fighters several metres away from a rail even
// when the choreography carries both of them back toward the middle.
function fitTake(g,name,start){
  const stage=g.section,h=local(stage,g.p,g.time),k=local(stage,g.keeper,g.time)
  const facingNow=facing(g.p,g.keeper),table=paths[name]
  // Let the keeper give ground towards the open gate. Only turn as far
  // as the two can step together before the first bind. A reversed duel
  // must stay reversed so the opponents never switch places through one
  // another when a counter starts in the corner.
  const blocking=courtStages[name]
  const turn=blocking?clamp(angleDelta(facingNow,stage.yaw+blocking.yaw),-1.19,1.19):0
  let best
  for(const da of [0,.16,-.16,.32,-.32,.48,-.48,.66,-.66,.84,-.84,-turn]){
    if(Math.abs(turn+da)>1.26)continue
    const face=facingNow+turn+da,angle=face-stage.yaw,c=Math.cos(angle),s=Math.sin(angle)
    const first=table[start]
    const hu=(first[0]*c-first[2]*s)*.0001,hv=(-first[0]*s-first[2]*c)*.0001
    const ku=(first[4]*c-first[6]*s)*.0001,kv=(-first[4]*s-first[6]*c)*.0001
    const u=(h.u+k.u-hu-ku)*.5,v=(h.v+k.v-hv-kv)*.5
    let low=1.085,high=stage.l-3.215
    for(const row of table)for(let n=0;n<=4;n+=4){
      const dv=(-row[n]*s-row[n+2]*c)*.0001
      low=Math.max(low,1.085-dv);high=Math.min(high,stage.l-3.215-dv)
    }
    // At the far end the sides of the platform converge on a gate.
    // Moving a few centimetres back may save a long sideways slide.
    const edge=clamp(v,low,high)
    for(let z=edge;z>=Math.max(low,edge-4)-.001;z-=.1){
      let left=-Infinity,right=Infinity
      for(const row of table)for(let n=0;n<=4;n+=4){
        const du=(row[n]*c-row[n+2]*s)*.0001,dv=(-row[n]*s-row[n+2]*c)*.0001
        const w=limits(stage,z+dv)-.006
        left=Math.max(left,-w-du);right=Math.min(right,w-du)
      }
      const x=clamp(u,left,right)
      const hero=Math.hypot(x+hu-h.u,z+hv-h.v),rival=Math.hypot(x+ku-k.u,z+kv-k.v)
      const score=hero*hero+rival*rival+(blocking?15.6:.84)*da*da
      if(!best||score<best.score)best={face,score,span:Math.max(hero,rival),origin:world(stage,x,z,g.time)}
      if(x===u||z<stage.l-10||Math.abs(z-v)**2>best.score)break
    }
    if(best.span<.48)break
  }
  return best
}
function beginTake(g,name,start=0){
  const hero=g.p,k=g.keeper
  const {face,origin,span}=fitTake(g,name,start)
  const q=g.pair=makeTake(name,origin,face,start)
  g.jumpMotion=null
  q.approach=0
  q.blend=Math.max(q.read?.241:.258,span/3.28)
  q.heroStart={...position(hero),face:hero.face}
  q.rivalStart={...position(k),face:k.face}
  stageFrame(q)
  change(k,'paired',5)
  k.reaction=0
  g.act={name:q.read?'read':'silk',pose:name,dur:5,age:q.age,face,hit:false}
  g.recoil=null;g.queued=null;g.jumpBuffer=g.dodgeBuffer=g.defendBuffer=g.attackBuffer=g.counter=0
  if(!q.read){
    g.bloom=Math.max(0,g.bloom-1)
    k.lastDuet=g.parries
  }
  g.chainTime=0;g.waves.length=0
  g.emit('silk',{pose:name,where:position(hero),face,duration:5,start,style:k.style,read:q.read})
  return true
}
export function requestTake(g,q){
  const hero=g.p,k=g.keeper
  if(!g.counter||!q.parry||q.manualBurst||!g.grounded||dist(hero,k)>3.36||g.pair)return false
  const name=k.style?'Silk'+houses[k.style].name:q.leap||q.f>.45?'SilkPlunge':Math.abs(q.r)>.35?'SilkWhirl':'SilkChain'
  return hasDuel(name)&&beginTake(g,name)
}
export function enemyTake(g,contact){
  const k=g.keeper,name='Read'+houses[k.style].name
  if(g.pair||!hasDuel(name))return false
  const recent=k.lastTurn&&g.time-k.lastTurn<14
  const start=recent?silkBeats[name].at(-1)-6:0
  k.lastTurn=g.time;k.answers=(k.answers||0)+1
  beginTake(g,name,start)
  g.emit('repel',{where:contact.point,contact,pose:name,style:k.style,face:k.face,heavy:k.style===2})
  return true
}
function release(g,cancel,deal){
  const q=g.pair,k=g.keeper,p=g.p
  g.pair=null;g.act=null
  change(k,'seek',q.read?.18:.34)
  g.spacing={from:dist(p,k),age:0,high:Math.max(0,k.y-g.section.y)}
  k.poise=k.school.break
  g.grounded=p.y<=g.section.y+.005
  if(g.grounded)p.y=g.section.y
  p.vy=Math.min(1,p.vy)
  p.vx=p.vz=k.vx=k.vz=0
  g.chainTime=0;g.invuln=q.read?0:.2;g.jumpBuffer=g.defendBuffer=g.dodgeBuffer=0
  if(cancel&&!q.read){
    const h=Math.max(0,p.y-g.section.y)
    g.dodgeBuffer=.156+(p.vy+Math.sqrt(p.vy*p.vy+40.96*h))/20.48
    g.stamina=0
  }
  if(!cancel&&q.finish)deal(g,q.finish,false)
  g.emit('silkEnd',{pose:q.pose,cancel})
}
// Both the live take and the studio play the original intervals. A short
// return can enter at a later bind mark without accelerating the footage.
function mark(g,q,deal){
  const k=g.keeper,p=g.p,beats=silkBeats[q.pose],seq=sequences[q.pose]
  while(q.cursor<beats.length&&q.frame+.0001>=beats[q.cursor]){
    const j=q.cursor++,at=beats[j],hand=seq.hands?.[j]||'R'
    const contact=bladeContact(p,k,q.pose,at/120,hand)
    const power=seq.power?.[j]||0
    const heavy=j===beats.length-1||power>15
    if(power){
      const damage=Math.min(power,k.hp-1)
      deal(g,damage,false)
      if(k.hp<=1)q.finish=1
      q.damage+=damage;g.act.hit=true
    }
    g.emit(q.read||seq.style?'pairHit':'clash',{pose:q.pose,where:contact?.point||position(p),frame:at,contact,
      strike:j,heavy,face:p.face,damage:power,power,style:k.style,rival:q.read,hand,body:!!seq.body?.[at]})
  }
}
// Spend the last few frames on the actual defense. A late right press buys
// time for the elbow to lift, never another input window. An unopposed
// return, a normal timed guard and Studio all stay on the original clock.
function guardBeat(q,dt){
  const left=(q.threat-q.frame)/24
  if(q.guardStart==null){
    if(left>.217||!(q.brace||q.guard!=null&&q.guard<=PARRY_TIME))return
    q.guardStart=q.clock
    q.guardEnd=q.clock+Math.max(.125,left)
    q.guardProgress=0
    q.guardFrame=q.frame
  }
  if(q.step||q.jump!=null)return
  const span=q.guardEnd-q.guardStart
  const t=clamp((q.clock-q.guardStart+dt)/span)
  q.guardProgress=t
  // End at the exact return frame, inclusive of the last short step.
  q.rate=(q.threat-q.guardFrame)/(24*span)
}
export function playTake(g,dt,i,deal,answer=null){
  const q=g.pair,k=g.keeper,p=g.p
  const cancel=!q.read&&i.roll&&q.age>.26&&q.age<4.8
  if(cancel||q.age>=5-1e-6&&!q.preview){
    if(cancel)g.evadeSide=i.r
    release(g,cancel,deal)
    return
  }
  const previous=position(p)
  const intro=(q.approach||0)<q.blend
  if(q.read&&!q.preview&&!intro){
    q.brace=!!i.parryHeld&&!i.strike&&g.guardLoad+(k.style>=2?.69:.30)<1
    const left=(q.threat-q.frame)/24-dt*q.rate
    if(left<=.58){
      if(i.roll&&!i.strike&&!i.parry)q.step={r:i.r,left}
      if(i.jump&&!i.strike&&[1,2].includes(k.style))q.jump=left
      if(i.parry&&!i.strike&&!i.roll&&q.guard==null)q.guard=left
    }
    guardBeat(q,dt)
  }
  q.clock+=dt
  if(intro)q.approach=Math.min(q.blend,q.approach+dt)
  else q.age=Math.min(q.read&&!q.preview?q.threat/24:q.duration,q.age+dt*q.rate)
  q.frame=q.age*24
  q.t=q.frame/120
  g.act.age=Math.min(4.9999,q.age)
  pairedPose(q,p,k)
  const step=1/Math.max(1/480,dt)
  p.vx=(p.x-previous.x)*step;p.vy=(p.y-previous.y)*step;p.vz=(p.z-previous.z)*step
  g.grounded=p.y<=g.section.y+.008
  if(q.approach<q.blend)return
  if(q.pose==='SilkWhirl'&&q.frame>55&&!q.swept){
    q.swept=true
    g.emit('enemySlash',{where:position(k),pose:q.pose,technique:q.pose,face:k.face,style:0,strike:2,frame:55})
  }
  mark(g,q,deal)
  groundBeat(g,p,q,dt)
  if(!q.read||q.resolved)return
  const remaining=(q.threat-q.frame)/24
  if(!q.told&&remaining<=10/24+1e-7){
    q.told=true
    g.emit('tell',{where:position(k),pose:q.pose,read:true,style:k.style,frame:q.threat-10})
  }
  if(remaining>1e-7)return
  q.resolved=true
  const detail=sequences[q.pose]
  if(segment('keeper',q.pose,q.t,k,shaft,tip)){
    if(k.style===2){
      const where=position(tip.lerp(shaft,.14));where.y=g.section.y+.025
      g.emit('groundHit',{where,pose:q.pose,style:k.style,face:k.face,heavy:true,frame:q.threat})
    }
    q.point=position(tip)
  }
  if(!answer||q.preview)return
  release(g,true,deal)
  answer(g,q,i,detail)
}
