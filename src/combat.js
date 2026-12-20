import {freshGuard,mayQueue,followsBeat,commit,settle,remember,canTurn} from './fencing.js'
import {requestTake,playTake,enemyTake} from './silk.js'
import {advanceBladeJump,bladePose} from './jump.js'
import {clamp,curve,ease,local,vec,dist,facing,turn,angleDelta} from './route.js'
import {track,moves,PARRY_TIME,STRIKE_TIME,LUNGE_TIME} from './choreography.js'
import {sourceRanges} from './source-clock.js'
import {actionTime} from './performance.js'
import {position,phase,forward,confine,moveRoot,sweep,groundBeat,change,keeperStep} from './strikes.js'
export {spawnKeeper,confine} from './strikes.js'
export {PARRY_TIME,STRIKE_TIME,LUNGE_TIME}

const chain=['cut','return','finish']
const BLADE_GRAVITY=20.48
const reactions=new Set(['dodge','hurt','parry','brace'])
const film=sourceRanges.PetalStorm
const stormFrame=t=>film.start+t*(film.end-film.start)
function secondsToCourt(g){
  const h=Math.max(0,g.p.y-g.section.y),v=g.p.vy
  return (v+Math.sqrt(v*v+2*BLADE_GRAVITY*h))/BLADE_GRAVITY
}
function pause(g,duration){
  g.pauseHit=Math.max(g.pauseHit,duration)
}
export function action(g,name,dur,face=g.p.face,contact=null,pose=moves[name],extra={}){
  if(g.jumpMotion?.blade)g.jumpMotion=null
  const a=g.act={name,pose,age:0,dur:dur??track[pose]?.duration??.38,source:track[pose]?.source,face,hit:false,delivered:0,...extra}
  g.emit(name,{where:position(g.p),face,contact,pose,move:name,duration:a.dur,style:g.keeper?.style,heavy:track[pose]?.heavy,...extra})
  return a
}
function stagger(k,seconds,meters){
  k.vx=k.vz=0;k.stagger=meters;k.hits=0
  k.attack.active=false
  change(k,'stun',seconds)
}
export function hitKeeper(g,n,broken=false){
  const k=g.keeper
  if(!k||k.hp<=0)return
  k.hp=Math.max(0,k.hp-n)
  k.flash=Math.max(k.flash,n>0?.148:.043)
  if(k.hp===0){
    g.fight=false;g.counter=0;g.bloom=0;g.waves=[]
    g.attackBuffer=g.hookBuffer=g.jumpBuffer=g.defendBuffer=0
    g.queued=null;g.chainTime=0;g.guardLoad=0
    g.wins++;g.flame=100
    k.y=g.section.y;k.vx=k.vz=0
    change(k,'defeat',1.7)
    g.emit('win',{where:position(k),style:k.style})
    g.save();pause(g,.116)
  }else if(broken){
    stagger(k,1.09+.06*k.style,.52)
    pause(g,.072)
  }
}
function receive(g,a,contact=null,strike=0){
  const p=g.p,k=g.keeper,b=g.act
  const wave=!contact
  if(g.invuln>0||b?.name==='bloom'||b?.name==='storm'||g.pair)return
  if(b?.name==='dodge'&&phase(b)>.047&&phase(b)<.78)return
  if(b?.name==='whirl'&&!b.expected&&phase(b)>.195&&phase(b)<.455&&!wave)return
  const fromFront=Math.abs(angleDelta(p.face,facing(p,k)))<1.44
  const data={where:position(p),face:p.face,contact,pose:a.pose,move:a.name,technique:a.pose,heavy:a.heavy,style:k.style,strike}
  if(fromFront&&!wave&&b?.name==='parry'&&b.age<PARRY_TIME){
    g.parries++;g.bloom=clamp(g.bloom+1,0,3)
    g.flame=Math.min(100,g.flame+6)
    g.guardLoad=0;g.counter=.79;g.invuln=.335
    b.confirmed=true
    g.queued=null;g.attackBuffer=g.dodgeBuffer=g.jumpBuffer=0
    g.emit('perfect',{...data,power:1})
    g.parryWait=0
    k.overhead=0;freshGuard(g)
    stagger(k,1.19,.177)
    pause(g,.081)
    return
  }
  const block=fromFront&&!wave&&(b?.name==='brace'||b?.name==='parry'&&g.holdingGuard)
  if(block){
    g.guardLoad+=a.heavy?.69:.30
    if(g.guardLoad<1){
      g.invuln=.095
      g.emit('block',{...data,defending:true,damage:0})
      g.recoil={angle:k.face,age:0,length:a.heavy?.43:.16}
      pause(g,a.heavy?.055:.032)
      return
    }
    g.guardLoad=0
  }
  const hurt=wave?14:Math.round((a.power??track[a.pose]?.power??17)*(block?.68:1))
  g.flame=Math.max(0,g.flame-hurt)
  g.invuln=wave?.51:.37
  pause(g,a.heavy?.074:.047)
  g.queued=null;g.counter=g.attackBuffer=g.chainTime=0
  const hit=action(g,'hurt',a.heavy?.465:.38,p.face,contact,'Hurt',{...data,guardBreak:block,damage:hurt,power:hurt})
  hit.pose='Hurt';hit.name='hurt';hit.kick=vec(k.face)
  hit.face=p.face
  g.recoil={angle:k.face,age:0,length:a.heavy?1.12:.68}
  if(g.flame<=0)g.crash('The flame went out')
}
// A keeper's return is live. The free hand can still turn the edge at the
// last instant. A premature guard absorbs it at the normal posture cost.
function answer(g,q,i,detail){
  const k=g.keeper,p=g.p
  k.closedUntil=g.time+1.83
  g.holdingGuard=!!i.parryHeld
  g.parryWait=g.stamina=0
  g.posture=.37;g.breath=g.noise=0
  k.read=0;k.line=null
  if(q.step){
    const plant=g.grounded?0:secondsToCourt(g)
    g.evadeSide=q.step.r;g.dodgeBuffer=plant+.19
    g.invuln=plant+.24
    g.emit('evade',{where:position(p),pose:q.pose,style:k.style})
    return
  }
  if(q.jump!=null){
    if(g.grounded)leap(g)
    else {g.jumped=true;p.vy=Math.max(2.4,p.vy);bladePose(g,'BladeHop')}
    g.invuln=.22
    g.emit('evade',{where:position(p),pose:q.pose,style:k.style})
    return
  }
  if(q.guard!=null&&q.guard<=PARRY_TIME){
    action(g,'parry',undefined,facing(p,k)).age=.047
  }else if(g.holdingGuard&&!i.strike){
    action(g,'brace',1e6,p.face)
  }
  const contact={zone:k.style===1?'Legs':k.style===2?'Chest':'Head',clip:q.pose,phase:q.t,
    source:'keeper',hand:'R',point:q.point||position(p),normal:vec(k.face)}
  receive(g,{name:'counter',pose:q.pose,power:detail.damage,heavy:k.style>=2},contact)
}
function waves(g,dt){
  for(let j=g.waves.length-1;j>=0;j--){
    const w=g.waves[j]
    w.r+=dt*w.v
    const d=dist(g.p,w)
    if(!w.hit&&Math.abs(w.r-d)<.41){
      w.hit=true
      if(g.p.y-g.section.y<.52)receive(g,{name:'wave',pose:'Wave',heavy:w.heavy})
    }
    if(w.r>20)g.waves.splice(j,1)
  }
}
function push(g,i){
  const a=g.act
  g.holdingGuard=!!i.parryHeld
  const manualBurst=!!i.burst&&g.bloom>0&&(g.grounded&&g.jumpMotion?.pose!=='BladeLoad'||g.counter>0)
  if(i.parry&&!g.parryWait&&!i.strike&&!i.hook&&!manualBurst)g.defendBuffer=.165
  // The hand may roll from the mouse to Shift in either order. Only
  // reinterpret a cut before the weapon has begun to travel.
  if(i.roll&&a&&!a.expected&&a.age<=.09&&['cut','return','finish','rising'].includes(a.name)&&!a.hit){
    g.act=null;g.chainTime=0
    g.posture=a.prior??g.posture
    g.queued={spin:true,burst:false,parry:false,f:i.f,r:i.r,leap:false}
    g.attackBuffer=.15
  }
  if(i.roll){g.dodgeBuffer=.14;g.evadeSide=i.r}
  if(i.jump)g.jumpBuffer=.18
  if(i.strike||i.hook||manualBurst){
    if(g.breath>0&&!g.counter||!mayQueue(g))return
    const spin=i.roll||i.rollHeld||a?.name==='dodge'&&a.age<.34
    const parry=i.parry||i.parryHeld
    // An immediate guarded cut belongs to the paired counter. Spending
    // petals then requires the dedicated button. An old hold never spends.
    const burst=manualBurst||!g.counter&&parry&&i.strike&&g.bloom>0
    g.queued={spin,burst,parry,f:i.f,r:i.r,leap:i.jump||i.jumpHeld,manualBurst,beat:followsBeat(a)}
    g.attackBuffer=.215
  }
  if(g.attackBuffer<=0)g.queued=null
}
function startAttack(g,q,dt){
  const p=g.p,k=g.keeper,to=facing(p,k)
  let pose,name
  const flight=g.grounded?0:secondsToCourt(g)
  if(!g.grounded){
    name='plunge'
    // When the feet will plant before even the short overhead can hit,
    // take that cut straight to the ground. Keep the same guard read.
    if(flight<=actionTime(track.Finish,track.Finish.hit[0]))pose='Finish'
  }else if(q.burst&&g.bloom>0)name=g.bloom>=2?'storm':'bloom'
  else if(g.counter>0)name='riposte'
  else if(q.spin){
    if(Math.abs(q.r)>.23){name='whirl';pose=q.r<0?'WhirlL':'Whirl'}
    else name='rush'
  }else if(g.chainTime>0&&g.prevMove==='rising')name='cross'
  else if(q.f<-.41)name='rising'
  else{
    const c=g.chainTime>0&&chain.includes(g.prevMove)?(g.chain+1)%3:0
    g.chain=c;name=chain[c]
  }
  const stop=k.style===1?1.08:k.style===2?1.54:k.style===3?1.62:1.28
  const extra={stop}
  if(name==='storm'||name==='bloom'){
    extra.count=extra.power=g.bloom
    if(name==='storm')extra.frame=film.start
    g.bloom=g.jumpBuffer=0
  }
  const a=action(g,name,undefined,to,null,pose??moves[name],extra)
  a.prior=g.posture;commit(g,a,q)
  if(name==='riposte'){
    // A late answer to Iron Bell can begin just outside the filmed lunge.
    // Commit to one slightly longer step from the distance at the press.
    const {reach,root}=track.Riposte
    a.extraStep=clamp(dist(p,k)-reach-root[0][3],0,.125)
  }
  if(name==='plunge'){
    k.overhead=g.time<(k.watchSky||0)?k.overhead+1:1
    k.watchSky=g.time+1.98
    if(k.overhead>1&&k.state==='seek'&&k.style>0){
      k.side*=-1;k.retreat=1.08
      change(k,'retreat',.39)
    }
    const clip=track[a.pose]
    if(a.pose==='Plunge'){
      // Leave vertical speed continuous. The first physics step runs
      // before the action clock advances, so include it in the heel ETA.
      const heel=actionTime(a,clip.land)+dt
      if(flight>=heel){
        // Early cut. Accelerate just enough to reach the filmed plant.
        a.gravity=2*(p.y-g.section.y+p.vy*heel)/(heel*heel)
      }else a.age=heel-flight
    }else if(flight>actionTime(a,clip.plants.L[0][1])){
      // After the left foot lifts, enter the lunge far enough along for
      // the right boot to meet the paving as the jump ends.
      a.age=Math.max(0,actionTime(a,clip.plants.R[1][0])+dt-flight)
    }
    // Let the arms settle before the first active blade sample.
    if(a.age)a.fade=Math.min(.181,actionTime(a,clip.hit[0])-a.age-.05)
    g.grounded=false;g.landing=0
  }
  if(name==='whirl'||name==='rush')g.stamina=Math.max(g.stamina,.37)
  g.attackBuffer=g.counter=g.defendBuffer=g.dodgeBuffer=0;g.queued=null
  g.prevMove=name;g.chainTime=a.dur-a.age+.49
}
function leap(g){
  const p=g.p
  g.grounded=false;g.jumpAge=0;g.jumped=true;g.jumpBuffer=g.coyote=g.landing=0
  p.vy=track.BladeHop.duration*BLADE_GRAVITY*.5
  bladePose(g,'BladeHop')
  g.emit('jump',{where:position(p)})
}
function decide(g,i,dt){
  const p=g.p,k=g.keeper
  let a=g.act
  const q=g.queued
  const t=a?phase(a):1
  const vis=a?.name
  const brace=vis==='brace'
  if(g.jumpMotion?.pose==='BladeLoad'){
    if(g.jumpMotion.t>=1)leap(g)
    return
  }
  if(g.jumpMotion?.pose==='BladeLand'&&g.jumpMotion.t<.35&&!g.counter)return
  // Moth's hook can be turned in the air. Receive the follow-up now and
  // play it on the landing foot instead of changing it into a plunge.
  if(q&&g.counter>0&&!g.grounded){
    g.attackBuffer=Math.max(.12,g.attackBuffer)
    return
  }
  if(q&&requestTake(g,q))return
  if(brace&&!i.parryHeld)g.act=a=null
  const canMove=!a||brace||a.confirmed
  const canDefend=canMove||vis!=='hurt'&&t>(a?.stretched?.941:vis==='parry'?.85:.708)
  const canCut=canMove||vis==='dodge'&&q?.spin&&t>.17||vis==='parry'&&q?.burst||t>=(vis==='hurt'?.96:.982)
  if(g.jumpBuffer>0&&g.grounded&&!q?.manualBurst&&canDefend&&(vis!=='plunge'||t>.96)&&!g.leapWait){
    if(vis!=='hurt'){
      g.act=null;g.jumpBuffer=0
      bladePose(g,'BladeLoad')
      return
    }
  }
  if(g.dodgeBuffer>0&&g.stamina<=0&&g.grounded&&canDefend&&!q?.spin){
    const side=Math.abs(i.r)>.23?i.r:g.evadeSide||0
    g.evadeSide=0
    const clip=side<0?'StepL':side>0?'Step':'StepBack'
    const face=facing(p,k)
    action(g,'dodge',undefined,face,null,clip,{side:Math.sign(side)})
    g.stamina=.52;g.dodgeBuffer=0;g.attackBuffer=0;g.queued=null;g.jumpBuffer=g.defendBuffer=0
    return
  }
  // Preserve a buffered jump + strike over the landing beat instead of
  // consuming the strike as a standing cut on the recovery frame.
  const waitForLift=q?.leap&&!q.manualBurst&&g.jumpBuffer>0&&g.grounded&&!!g.leapWait
  if(q&&canCut&&!waitForLift&&(g.grounded||g.jumpAge>.078||p.vy<0)&&(!a||a.name!=='hurt'||t>.96)){
    if(!q.manualBurst||g.bloom>0){startAttack(g,q,dt);return}
    g.queued=null
  }
  if(g.defendBuffer>0&&canDefend&&g.grounded){
    action(g,'parry',undefined,facing(p,k))
    g.parryWait=.691
    g.defendBuffer=0;return
  }
  if(i.parryHeld&&!g.act&&g.grounded)action(g,'brace',1e6,p.face)
}
function traverseCourt(g,i,dt){
  const p=g.p,k=g.keeper,a=g.act,s=g.section,t=a?phase(a):0
  const m=clamp(Math.hypot(i.f,i.r)),to=facing(p,k)
  const heading=to+Math.atan2(i.r,i.f)
  const locomotion=!a||a.name==='brace'
  const base=a?.name==='brace'?2.04:4.86
  let effort=m*base
  if(!locomotion)effort=a.name==='parry'?.33*m:0
  const near=dist(p,k),forwardness=Math.cos(angleDelta(heading,to))
  const space=k.style===3?2.24:1.87
  if(forwardness>0)effort*=1-clamp((space-near)/.64)*forwardness
  const landing=g.jumpMotion?.pose==='BladeLand',load=g.jumpMotion?.pose==='BladeLoad'
  if(load)effort*=.245
  if(landing)effort*=curve((g.jumpMotion.t-.36)/.64)
  const response=landing||load?34:g.grounded?(locomotion?14.38:28):4.42
  p.vx=ease(p.vx,Math.sin(heading)*effort,response,dt)
  p.vz=ease(p.vz,-Math.cos(heading)*effort,response,dt)
  p.x+=p.vx*dt;p.z+=p.vz*dt
  if(a){
    if((t<.24||a.name==='storm'&&!a.hit)&&a.name!=='dodge'&&a.name!=='hurt')a.face=turn(a.face,to,12,dt)
    if(a.name!=='hurt')moveRoot(p,a,dt,k)
    if(a.extraStep){
      // Extend only while the lead foot is in flight. The ordinary sweep
      // still has to reach the keeper and the usual stopping space applies.
      const [[,lift],[plant]]=track.Riposte.plants.R
      const progress=curve((t-lift)/(plant-lift))-curve((phase(a,-dt)-lift)/(plant-lift))
      if(progress>0)forward(p,a.face,Math.min(progress*a.extraStep,Math.max(0,dist(p,k)-a.stop)))
    }
    if(a.name==='dodge')p.face=turn(p.face,to,10,dt)
    else if(a.name==='whirl')p.face=turn(p.face,to,6.2,dt)
    else p.face=turn(p.face,locomotion||t>.677?to:a.face,21,dt)
  }else p.face=turn(p.face,to,14,dt)
  if(g.recoil){
    const r=g.recoil
    forward(p,r.angle,(curve((r.age+dt)/.21)-curve(r.age/.21))*r.length)
    r.age+=dt
    if(r.age>=.21)g.recoil=null
  }
  if(!g.grounded){
    if(!a&&!g.jumpMotion)bladePose(g,'BladeHop')
    if(g.jumpMotion?.pose==='BladeHop'&&g.jumpMotion.age===0)return confine(s,p,g.time,true)
    g.jumpAge+=dt
    const gravity=a?.gravity??BLADE_GRAVITY
    p.y+=dt*(p.vy-.5*gravity*dt);p.vy-=gravity*dt
    if(p.y<=s.y+.001&&p.vy<0){
      p.y=s.y;p.vy=0;g.grounded=true;g.jumped=false;g.landing=0
      if(!a)bladePose(g,'BladeLand')
      const plunge=a?.name==='plunge'
      if(plunge)g.leapWait=a.dur-a.age+.115
      g.emit('land',{where:position(p),impact:plunge?1:.52})
    }
  }
  confine(s,p,g.time,true)
}
function strike(g,a,contact,j){
  const p=g.p,k=g.keeper
  const info=track[a.pose]
  const open=k.state==='stun'&&k.duration>.74
  remember(g,a)
  if(canTurn(g,a)&&enemyTake(g,contact))return
  const highGuard=a.name==='plunge'&&k.overhead>=2&&!open&&k.state!=='recover'
  const learned=highGuard||a.expected&&k.state!=='stun'&&k.state!=='recover'
  const guard=learned||k.state==='aim'&&phase(k.attack)<(k.style===2?.46:.34)
  const armored=k.style===2&&k.attack.active
  const power=Math.round((info.power||7)*(a.clean?1.12:a.stretched?.6:1))
  const heavy=info.heavy
  k.poise-=learned?.075:guard?(heavy?.43:.29):open?0:heavy?1.2:.64
  const guardBreak=!learned&&k.poise<=0&&k.state!=='stun'&&!(armored&&phase(k.attack)<.66)
  const blocked=guard&&!guardBreak
  const damage=Math.max(1,Math.round(power*(blocked?(learned?.08:.22):open?1.25:armored?.65:1)))
  hitKeeper(g,damage,guardBreak)
  g.emit(blocked?'block':'hit',{where:position(k),pose:a.pose,contact,move:a.name,strike:j,face:p.face,
    style:k.style,damage,power,guardBreak,heavy})
  pause(g,blocked?.021:heavy?.062:.036)
  if(!blocked)g.flame=clamp(g.flame+1.3,0,100)
  if(k.hp<=0)return
  if(blocked&&learned){
    k.poise=Math.max(k.poise,.28)
    g.recoil={angle:k.face,age:0,length:heavy?.42:.24}
    if(!k.attack.active){
      k.elapsed=Math.max(k.elapsed,k.duration)
      k.retreat=1.1
    }
  }
  if(guardBreak){k.poise=k.school.break;k.reaction=.08}
  else if(!blocked&&!k.attack.active&&k.state!=='stun'&&k.state!=='bow'){
    // Only interrupt neutral or recovering opponents. A true parry or break
    // is required to cancel a committed swing or an armoured heavy attack.
    if(!k.reaction){
      k.reaction=.68
      stagger(k,.27,heavy?.421:.155)
    }
  }
}
function petalStorm(g,a){
  const k=g.keeper,info=track[a.pose]
  const t=phase(a)
  for(const [j,[,at]] of info.hits.entries()){
    if(a.delivered&(1<<j)||t+1e-7<at)continue
    a.delivered|=1<<j
    if(dist(g.p,k)>info.reach)continue
    // The rising cut arrests the keeper, leaving the kill to the sweep.
    // Banking petals adds four damage per petal over a quick discharge.
    const power=a.count
    const damage=j?Math.min(k.hp,10+12*power):Math.min(Math.max(0,k.hp-1),4+5*power)
    const frame=Math.round(stormFrame(at))
    a.hit=true
    g.emit(j?'burstHit':'petalCross',{where:position(k),face:g.p.face,style:k.style,
      pose:a.pose,frame,move:a.name,strike:j,power,damage,heavy:!!j})
    hitKeeper(g,damage,!!j)
    if(!j)stagger(k,.84,.14)
  }
}
// Finish the parry recoil, then give the rising cut one step of room.
// A keeper caught in a swing checks the weapon before taking that step.
// Leave space for the long hammer and spear in front of their guards.
function meetStorm(g,dt){
  const k=g.keeper,p=g.p,a=g.act
  if(k.attack.active){
    const arc=track[k.attack.pose].air
    // Interrupt the blade, but finish a dive on its original trajectory.
    if(arc&&k.y>g.section.y){
      const [start,end,h]=arc
      const span=(end-start)*k.attack.duration
      const left=end*k.attack.duration-k.attack.age
      a.landing={span,left,height:h*k.scale}
    }
    stagger(k,.32+(a.landing?.left||0),.16)
  }
  if(k.state==='stun'||k.state==='bow'){
    keeperStep(g,dt,receive)
    if(a.landing){
      const {left,span,height}=a.landing
      const t=clamp((left-a.age-dt)/span)
      k.y=g.section.y+4*t*(1-t)*height
      if(!t)a.landing=null
    }
    return
  }
  if(k.state!=='retreat')change(k,'retreat',a.dur-a.age)
  const gap=k.style===2?2.82:k.style===3?2.68:k.style===1?2.12:2.29
  const to=facing(k,p)
  k.face=turn(k.face,to,10,dt)
  const go=clamp((dist(k,p)-gap)*4.6,-1.92,2.28)*curve((84-a.frame)/7)
  k.vx=ease(k.vx,Math.sin(to)*go,17,dt)
  k.vz=ease(k.vz,-Math.cos(to)*go,17,dt)
  k.x+=dt*k.vx;k.z+=dt*k.vz
}
function heroStep(g,i,dt){
  advanceBladeJump(g,dt)
  if(g.act?.name!=='storm'){push(g,i);decide(g,i,dt)}
  if(g.pair)return
  traverseCourt(g,i,dt)
  const a=g.act,k=g.keeper,p=g.p
  if(!a||reactions.has(a.name))return
  groundBeat(g,p,a,dt)
  if(k.state==='bow')return
  if(a.name==='storm')return petalStorm(g,a)
  if(a.name==='bloom'){
    if(!a.hit&&phase(a)>=track.Blossom.hit[0]){
      a.hit=true
      if(dist(p,k)<track.Blossom.reach){
        const damage=14+13*a.count
        hitKeeper(g,damage,true)
        g.emit('burstHit',{where:position(k),pose:a.pose,style:k.style,power:a.count,damage,move:a.name})
      }
    }
  }else sweep(a,p,k,dt,k.state==='aim',(contact,j)=>strike(g,a,contact,j))
}
export function duelStep(g,i,dt){
  const k=g.keeper,p=g.p,s=g.section
  if(!k)return
  k.elapsed+=dt
  for(const key of ['flash','retreat','reaction'])k[key]=Math.max(0,k[key]-dt)
  for(const key of ['counter','attackBuffer','dodgeBuffer','defendBuffer','leapWait','parryWait'])g[key]=Math.max(0,(g[key]||0)-dt)
  // Keep the camera on the same clock through a lethal sweep's follow-through.
  if(g.act?.name==='storm')g.act.frame=stormFrame(phase(g.act))
  if(k.state==='defeat')return
  if(k.state==='wait'){
    if(!g.act?.slide&&(local(s,p,g.time).v>2.7||dist(p,k)<10.5)){
      g.fight=true;g.guardLoad=0;g.queued=null;g.recoil=null;g.spacing=null
      g.jumpMotion=g.arc=null;g.wallPush=g.slideNext=false
      freshGuard(g)
      change(k,'bow',1.31)
      g.emit('duel',{style:k.style})
    }
    return
  }
  if(!g.fight)return
  if(g.pair){playTake(g,dt,i,hitKeeper,answer);return}
  settle(g,dt)
  if(g.act?.name!=='brace')g.guardLoad=Math.max(0,g.guardLoad-dt*.53)
  waves(g,dt)
  if(g.dead)return
  heroStep(g,i,dt)
  if(g.pair){playTake(g,dt,i,hitKeeper,answer);return}
  if(!g.fight)return
  if(g.act?.name==='storm'&&!g.act.delivered)meetStorm(g,dt)
  else keeperStep(g,dt,receive)
  const d=dist(p,k),radius=k.style===1?1.04:k.style===2?1.38:k.style===3?1.595:1.165
  let min=radius
  if(g.spacing){
    const q=g.spacing
    q.age+=dt
    min-=Math.max(0,radius-q.from)*(1-curve(q.age/.237))
    if(q.high>0&&!k.attack.active)k.y=g.section.y+q.high*(1-curve(q.age/.221))
    if(q.age>=.237)g.spacing=null
  }
  if(d<min){
    const a=facing(p,k)
    const weight=k.attack.active?.77:g.act&&!reactions.has(g.act.name)?.28:.5
    forward(p,a,-(min-d)*weight)
    forward(k,a,(min-d)*(1-weight))
  }
  confine(s,k,g.time,true)
  confine(s,p,g.time,true)
}
