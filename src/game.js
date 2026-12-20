import {prepareMotion,travelMotion,guideHeading,afterMotion,freeFlip,settlingFlip} from './movement.js'
import {readyJump,loadingJump,absorbing,leaveJump,airborne,touchdown,jumpSpeed} from './jump.js'
import {relayReady,castLine,advanceSwing,deckEdge} from './swing.js'
import {path, ground, height, local, world, motion, limits, ringPosition, dist, facing, vec, mix, clamp, curve, ease, turn, angleDelta, PI, fork, hazardU, cranePoint} from './route.js'
import {spawnKeeper, duelStep, action} from './combat.js'
import {moves,track} from './choreography.js'
import {approach,solid,tryCatch,tryTumble,traverse,evasion,steerDodge,slideVelocity,slidePhase} from './parkour.js'

export const DT=1/120
export function neutral(yaw=0){
  return {f:0,r:0,angle:yaw,jump:false,hook:false,strike:false,parry:false,roll:false,burst:false}
}
const copy=p=>({x:p.x,y:p.y,z:p.z})
const snapshotKeys=['index','time','elapsed','falls','parries','wins','perfect','flame']
export class Game {
  constructor(routes=path(),saved=null){
    this.route=routes
    this.events=[]
    this.saveHandler=null
    this.reset(saved)
  }
  reset(saved=null){
    for(const k of snapshotKeys)this[k]=0
    this.flame=100
    this.played=false;this.finished=false;this.hitStop=0;this.pauseHit=0
    this.revisit=false
    this.frozen=0;this.sceneAge=0;this.endingTime=0;this.pulse=0
    this.seals=new Set()
    this.opened=new Set()
    if(saved?.version===1 && this.route[saved.index]){
      for(const k of snapshotKeys)if(Number.isFinite(saved[k]))this[k]=saved[k]
      this.opened=new Set(Array.isArray(saved.opened)?saved.opened:[])
      this.seals=new Set(Array.isArray(saved.seals)?saved.seals:[])
      this.played=true
      this.revisit=!!saved.revisit
    }
    this.spawn()
    this.events.length=0
  }
  emit(type,detail={}){
    this.events.push({type,...detail})
  }
  get section(){return this.route[this.index]}
  get next(){return this.route[this.index+1]}
  get anchor(){
    if(this.keeper&&this.keeper.hp>0)return null
    return ringPosition(this.section,this.next,this.time,this.flight?.leg===1||this.relayReady)
  }
  get relayReady(){return relayReady(this)}
  get atBell(){
    if(this.section.exit!=='finish'||!this.grounded)return false
    const a=local(this.section,this.p,this.time)
    return a.v>=this.section.l-10.24&&Math.abs(a.u)<=3
  }
  get aiming(){
    const s=this.section,a=this.anchor
    if(!a||this.finished||this.dead||this.traverse)return false
    if(this.flight)return this.relayReady
    const {u,v}=local(s,this.p,this.time)
    return Math.abs(u)<s.w/2+.37&&v>=s.l-(s.zone||6.6)&&v<s.l+11&&this.p.y>s.y-11
  }
  save(){
    const data={version:1,opened:[...this.opened],seals:[...this.seals],revisit:this.revisit}
    for(const k of snapshotKeys)data[k]=this[k]
    if(this.keeper?.hp===0&&!this.opened.has(this.index)){
      this.opened.add(this.index)
      data.opened=[...this.opened]
    }
    this.saveHandler?.(data)
    return data
  }
  spawn(){
    const s=this.section
    const v=s.start??Math.min(2,s.l*.3)
    this.p={...ground(s,0,v,this.time),face:s.yaw,vx:0,vy:0,vz:0}
    this.grounded=true;this.dead=0
    this.traverse=this.move=null;this.turned=this.striding=false;this.jumped=false;this.pauseHit=0
    leaveJump(this);this.wallPush=this.slideNext=false
    this.strideHint=null
    this.jumpBuffer=0;this.hookBuffer=0;this.attackBuffer=0;this.coyote=.12
    this.latched=false;this.flight=null;this.landing=0;this.invuln=.1
    this.stamina=0;this.jumpAge=0;this.foot=0;this.lastGround=s.y
    this.slowTime=0;this.boost=0;this.chain=0;this.chainTime=0;this.act=null
    this.bloom=0;this.waves=[];this.fight=false;this.tripped=new Set()
    this.queued=this.recoil=this.prevMove=this.pair=null
    this.wield=false;this.forge=null;this.spacing=null;this.posture=0;this.breath=0;this.noise=0
    this.parryWait=this.leapWait=this.guardLoad=this.counter=this.dodgeBuffer=this.defendBuffer=0
    this.keeper=s.duel&&!this.opened.has(this.index)?spawnKeeper(s,this.time):null
    this.sceneAge=0;this.missed=false;this.pulse=0
    this.emit('spawn')
  }
  enter(index){
    const old=this.section
    this.index=index;this.sceneAge=0;this.missed=false
    const s=this.section
    this.keeper=s.duel&&!this.opened.has(index)?spawnKeeper(s,this.time):null
    this.fight=false;this.waves=[];this.bloom=0;this.act=null;this.tripped=new Set()
    this.emit('section',{index,from:old.id})
    this.save()
  }
  crash(reason='Lost in the mist'){
    if(this.dead||this.finished)return
    this.falls++
    leaveJump(this)
    this.dead=1.12
    this.emit('fall',{reason})
  }
  carry(dt){
    const s=this.section,p=this.p
    if(!s.motion||!this.grounded)return
    const a=motion(s,this.time-dt),b=motion(s,this.time)
    p.x+=b.x-a.x;p.z+=b.z-a.z;p.y+=b.y-a.y
  }
  walk(dt,i){
    if(this.fight||this.act?.name==='storm')return
    const p=this.p,s=this.section,n=this.next
    this.carry(dt)
    const was=this.grounded
    const a=local(s,p,this.time)
    const loading=this.move?.pose==='FlipLoad',turning=freeFlip(this)
    const braced=settlingFlip(this)
    if(i.jump&&!loading&&!turning&&!loadingJump(this))this.jumpBuffer=.18
    if(this.act?.slide){
      const k=this.act
      if(i.jump)k.spring=true
      if(k.spring&&(k.station==null||a.v>k.station+.67)){
        // The heel must come back under the body before a jumping takeoff.
        this.jumpBuffer=.14
        k.age+=.92*dt
        if(slidePhase(this,k)>.81)this.act=null
      }
    }
    if(!this.fight&&this.aiming&&(i.hook||i.strike)&&castLine(this,i))return
    if(!braced&&!loading&&!loadingJump(this)&&!absorbing(this)&&approach(this,i,a))return
    if(!loading&&!turning&&!braced)readyJump(this,dt,i,a)
    const m=Math.hypot(i.f,i.r),moving=m>.08
    const heading=moving?i.angle+Math.atan2(i.r,i.f):p.face
    if(!braced&&!loading&&!loadingJump(this)&&!absorbing(this)&&!this.fight&&!this.act&&(i.roll||this.slideNext)&&this.grounded&&this.stamina<=0){
      this.jumpMotion=null;this.slideNext=false
      const where=evasion(this,a,heading)
      action(this,'dodge',where.duration,heading,null,'Slide',where)
      this.stamina=where.duration+.083
      this.landing=0
    }
    const roll=this.act?.name==='dodge'
    const run=i.parryHeld&&this.grounded?1.73:this.boost>0?8.45:6.55
    const speed=this.act?.slide?slideVelocity(this,heading,run*clamp(m),dt):roll?10.6:(this.act?.name==='hurt'?0:this.act?1.55:jumpSpeed(this,run))*clamp(m)
    const dir=vec(roll?this.act.face:heading)
    const response=this.act?.slide?78:roll?32:this.grounded?(moving?15:19):moving?6.8:1.25
    const directed=travelMotion(this,dt,i,heading,clamp(m),run)
    if(!directed){
      if(!this.act&&moving&&!turning)guideHeading(this,heading,dt)
      p.vx=ease(p.vx,dir.x*speed,response,dt)
      p.vz=ease(p.vz,dir.z*speed,response,dt)
    }
    if(!directed&&!this.fight&&this.grounded&&moving&&!roll&&Math.abs(i.r)<.08&&i.f>.5&&Math.abs(angleDelta(i.angle,s.yaw))<.2){
      // Pull gently to the crest of the roof and the straight lane through the stalls.
      const lane=s.kind==='split'&&a.v<s.l-4?(a.u<-.28?-1:1)*3.1*curve((a.v-1)/5)*curve((s.l-a.v-1)/6):0
      const correct=clamp((lane-a.u)*(s.kind==='roof'||s.kind==='split'?4.5:2.45),-3.32,3.32)
      p.vx+=s.cos*correct*dt*14;p.vz+=s.sin*correct*dt*14
    }
    if(s.kind==='ship'&&a.y>=2.58&&Math.abs(a.u)>2.02&&moving&&!roll&&i.f>.15){
      // A forward run across a side awning descends diagonally toward the
      // aisle. Active lateral input can still take the high route.
      const gain=curve((Math.abs(a.u)-2.02)/.51)*(1-curve(Math.abs(i.r)/.59))
      const side=p.vx*s.cos+p.vz*s.sin
      const push=(-Math.sign(a.u)*Math.min(4.68,speed*.73)-side)*gain*clamp(14.75*dt)
      p.vx+=s.cos*push;p.vz+=s.sin*push
    }
    const oldY=p.y
    p.x+=p.vx*dt;p.z+=p.vz*dt
    if(roll)steerDodge(this,dt)
    if(this.act?.kick&&this.act.age<.164){
      const weight=(curve(this.act.age/.164)-curve((this.act.age-dt)/.164))*.85
      p.x+=this.act.kick.x*weight;p.z+=this.act.kick.z*weight
    }
    airborne(this,dt)
    this.grounded=false
    const lane=local(s,p,this.time)
    if(s.wall||s.vaults)solid(this,i,a,lane)
    if(s.exit==='finish'&&lane.v>s.l-7.27){
      p.x-=s.sin*(lane.v-s.l+7.27);p.z+=s.cos*(lane.v-s.l+7.27)
      const fwd=p.vx*s.sin-p.vz*s.cos
      if(fwd>0){p.vx-=s.sin*fwd;p.vz+=s.cos*fwd}
    }
    if(!was&&p.vy<=0)deckEdge(p,s,lane)
    const wall=!was&&s.kind==='ship'&&lane.y>.08?5.32:limits(s,lane.v,lane.y)
    if(lane.v>=0&&lane.v<=s.l&&Math.abs(lane.u)>wall){
      const dx=clamp(lane.u,-wall,wall)-lane.u
      p.x+=dx*s.cos;p.z+=dx*s.sin
      const tangent=p.vx*s.cos+p.vz*s.sin
      if(tangent*dx<0){p.vx-=s.cos*tangent;p.vz-=s.sin*tangent}
    }
    if(this.speed<.4&&moving&&Math.abs(lane.u)>=wall-.0001){
      if(this.move?.pose==='Start'||this.move?.pose.startsWith('Turn'))this.move=null
      this.striding=true
    }
    let land=null
    for(const c of [s,n,this.route[s.id-1]]){
      if(!c||s.id<c.id&&(s.exit==='grapple'||this.fight))continue
      if(c.id<s.id&&(c.exit==='grapple'||this.fight))continue
      const b=local(c,p,this.time)
      if(b.v<-.01||b.v>c.l+.01||Math.abs(b.u)>c.w*.5+.06)continue
      // A boot spans the hairline at the start of a fork. The widening
      // gap between the two bridges still needs an actual lane choice.
      if(c.kind==='split'&&Math.abs(b.u)+.095<1.16*fork(b.v,c.l))continue
      const floor=ground(c,b.u,b.v,this.time,b.y).y
      const close=was&&p.vy<=0&&floor<oldY+.255&&floor>=oldY-.24
      if((close||p.y<=floor+.004&&p.vy<=0&&oldY>=floor-.14)&&(!land||floor>land.y))land={c,y:floor}
    }
    if(land){
      this.grounded=true;this.coyote=.115;this.jumped=false
      const impact=-p.vy
      if(!was&&p.vy<-4){
        this.landing=.29
        this.emit('land',{where:copy(p),impact:clamp(-p.vy/12)})
      }
      p.y=land.y;this.lastGround=p.y;p.vy=0
      if(land.c.id!==this.index)this.enter(land.c.id)
      const b=local(land.c,p,this.time)
      if(!was){
        tryTumble(this,impact,b)
        touchdown(this)
      }
      const edge=limits(land.c,b.v,b.y)
      if(Math.abs(b.u)>edge){
        const correction=clamp(b.u,-edge,edge)-b.u
        p.x+=correction*land.c.cos;p.z+=correction*land.c.sin
      }
      if(moving&&!roll){
        this.foot+=Math.hypot(p.vx,p.vz)*dt
        if(this.foot>1.83){this.foot-=1.83;this.emit('foot',{where:copy(p),kind:land.c.kind})}
      }
    }else{
      this.jumpAge+=dt
      if(this.jumpMotion?.recover)this.jumpMotion=null
      if(this.act?.slide)this.act=null
      if(tryCatch(this,i))return
      if(p.y<s.y-17)this.crash()
    }
  }
  collect(s){
    if(!s?.seals)return
    const p=this.p
    for(let j=0;j<s.seals.length;j++){
      const key=s.id+'-'+j
      if(this.seals.has(key))continue
      const q=cranePoint(s,j,this.time)
      if(dist(p,q)<1.01&&Math.abs(p.y+.96-q.y)<(this.traverse?.pose==='WallRun'?2.05:1.38)){
        this.seals.add(key)
        this.emit('seal',{where:q})
        this.flame=Math.min(100,this.flame+14)
        this.save()
      }
    }
  }
  challenges(i,dt){
    const s=this.section,p=this.p,a=local(s,p,this.time)
    if(s.exit==='finish'&&this.atBell&&(i.strike||i.hook)){
      this.finished=true
      this.endingTime=0
      p.vx=p.vy=p.vz=0
      p.face=s.yaw;this.emit('victory',{victory:true})
      this.save()
      return
    }
    this.collect(s)
    if(this.invuln>0)return
    for(const [j,h] of (s.hazards||[]).entries()){
      const [mode,v,side]=h
      if(this.tripped.has(j)||Math.abs(a.v-v)>.43||side&&a.u*side<0)continue
      const jump=a.y-height(s,a.u,a.v,a.y)
      // The leading shoulder meets the banner 43 cm before the root.
      // On the fitted slide the head clears the brass bells from the
      // first compressed pose until the start of the pushing stride.
      const drop=mode==='high'&&this.act?.slide?slidePhase(this,this.act):0
      const pass=mode==='low'?jump>.57:mode==='high'?drop>=.10&&drop<.691:
        (Math.abs(a.u-hazardU(s,h,this.time))>.99||this.act?.name==='dodge')
      this.tripped.add(j)
      if(pass){
        this.emit('clear',{where:copy(p),mode})
        this.boost=Math.max(this.boost,.46)
        this.flame=Math.min(100,this.flame+6)
      }else{
        this.flame=Math.max(0,this.flame-24)
        this.pulse=.49;this.invuln=.9
        this.boost=0
        action(this,'hurt',.39)
        this.emit('hazard',{where:copy(p),mode})
        if(this.flame<=0)this.crash('The flame went out')
      }
    }
  }
  tick(dt,i){
    if(this.finished){this.endingTime+=dt;this.time+=dt;return}
    this.time+=dt
    this.sceneAge+=dt
    this.pulse=Math.max(0,this.pulse-dt)
    if(Math.hypot(i.r,i.f)>.08||i.jump||i.hook||i.roll||i.strike)this.played=true
    if(this.played)this.elapsed+=dt
    if(this.dead>0){
      this.dead-=dt
      if(this.dead<=0){this.spawn();this.flame=100}
      return
    }
    for(const k of ['coyote','hookBuffer','jumpBuffer','landing','boost','invuln','chainTime','stamina'])this[k]=Math.max(0,this[k]-dt)
    if(this.act&&!this.pair){
      this.act.age+=dt
      if(this.act.age>=this.act.dur)this.act=null
    }
    // A tap cut during the last plant never left the ground. Resolve it
    // before the next input sample, including a fresh cast on this tick.
    if(this.flight?.cancelledStep){
      this.flight=null;this.jumped=false;this.jumpMotion=null;this.coyote=.115
      this.striding=this.speed>1.6
    }
    prepareMotion(this,dt,i)
    if(this.flight){
      const approach=this.flight.mode==='sail'&&this.next
      advanceSwing(this,dt,i)
      // An outstretched hand can reach the bird a step before either boot
      // meets a rising awning. Test the same volume throughout the descent.
      if(approach&&!this.dead)this.collect(approach)
    }
    else{
      if(this.traverse)traverse(this,dt,i)
      else this.walk(dt,i)
      if(!this.flight&&!this.dead)this.challenges(i,dt)
      if(this.keeper&&!this.traverse)duelStep(this,i,dt)
      if(!this.fight&&this.grounded)this.flame=Math.min(100,this.flame+dt*1.55)
    }
    afterMotion(this,i)
    this.presentBlade(dt)
  }
  // A salute rides the running hips or uses the complete standing clip.
  // Travel and combat input always take precedence over the presentation.
  presentBlade(dt){
    const handsBusy=!!this.act||!!this.jumpMotion||!this.grounded||this.flight||this.traverse||this.move?.pose==='FlipLoad'
    if(this.forge){
      this.forge.age+=dt
      if(handsBusy||this.forge.age>=this.forge.dur)this.forge=null
    }
    if(this.wield===this.fight)return
    if(handsBusy){
      if(this.fight&&track[this.act?.pose]?.blade)this.wield=true
      else if(!this.fight&&!track[this.act?.pose]?.blade)this.wield=false
      return
    }
    const pose=this.fight?'Draw':'Dismiss',duration=track[pose].duration
    this.wield=this.fight
    this.forge={pose,dur:duration,age:0}
    const {x,y,z}=this.p
    this.emit(this.fight?'drawEdge':'dismiss',{where:{x,y,z},pose,duration})
  }
  get speed(){return Math.hypot(this.p.vx,this.p.vz)}
  get anim(){
    if(this.finished)return this.endingTime<1.84?'Bow':'Idle'
    if(this.move&&!this.fight&&!this.traverse&&!this.act)return this.move.pose
    if(this.flight){
      const f=this.flight
      if(f.plant)return f.plant.pose
      return f.mode==='sail'?(f.age<f.uncoil?'Release':this.jumpMotion?.pose||'Fall'+f.lead):
        !f.ready||f.age<f.grab?'Hook':f.repeats?'SwingHold':'Swing'
    }
    if(this.traverse)return this.traverse.pose
    if(this.act){
      if(this.act.name==='brace'&&this.speed>.45)return 'WalkBlade'
      return this.act.slide?'Slide':this.act.pose||moves[this.act.name]
    }
    if(this.jumpMotion)return this.jumpMotion.pose
    if(!this.grounded)return this.fight?'BladeHop':'Fall'
    if(this.landing>0)return 'Land'
    if(this.speed>.36)return this.speed>3.7?'Run':'Walk'
    if(this.p.walkPivot&&!this.fight&&!this.forge)return 'Walk'
    return this.forge?.pose||(this.fight?'Guard':'Idle')
  }
  get enemyAnim(){
    const k=this.keeper
    if(!k)return 'Idle'
    if(this.pair)return this.pair.pose
    if(k.attack.active)return k.attack.pose
    if(k.state==='stun')return k.guardPose.slice(0,-5)+(k.duration>.45?'Stun':'Flinch')
    return {wait:k.guardPose,bow:'Bow',recover:k.guardPose,seek:'Walk',retreat:'Walk',defeat:'Defeat'}[k.state]||k.guardPose
  }
}
