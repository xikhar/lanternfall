// Movement-specific accents. The rig supplies the live edge, choreography
// supplies the attack clock, and damage events alone create contact marks.
import * as T from 'three'
import {curve,clamp,mix,PI,TAU,seed} from './route.js'
import {PARRY_TIME,groundHits,moves,silkBeats,track} from './choreography.js'
import {actionPhase,actionTime} from './performance.js'
import {segment} from './contact.js'
import {StrokeBatch,SwordTrail} from './blade-batch.js'
import {duets} from './blade-duets.js'
import {stormEdge} from './blade-storm.js'

const color=n=>new T.Color(n)
const pearl=color(0xfff5d2),sun=color(0xffc354),flame=color(0xff7923)
const silver=color(0xccfcff),frost=color(0x74dafa),jade=color(0x4ee8d5)
const rose=color(0xff8db8),plum=color(0xda9aff),ember=color(0xff4c21)
export const keeperInk=[color(0xff4728),color(0xc679ff),flame,color(0x78bfff)]
const vec=()=>new T.Vector3()
const envelope=(t,a,b,rise=.09,fall=.1)=>curve((t-a)/rise)*curve((b-t)/fall)
const strokes={
  // Colour, start and end phase of the edge, gain, persistence, width.
  Cut:[silver,.24,.667,.94,.101,.77],
  Return:[silver,.246,.674,1.03,.108,.79],
  Finish:[pearl,.263,.719,1.31,.146,.876],
  Rush:[frost,.148,.65,.79,.128,.81],
  Plunge:[silver,.399,.715,1.29,.152,.894],
  Rising:[jade,.149,.693,1.51,.184,1.18],
  Whirl:[sun,.294,.746,.89,.214,1.064],
  Riposte:[rose,.099,.616,1.62,.18,1.14],
  Cross:[frost,.079,.826,1.41,.146,1.06],
  Blossom:[rose,.061,.618,.61,.179,.85],
  Parry:[silver,.014,.431,.91,.082,.74]
}
strokes.WhirlL=strokes.Whirl
export const attackInk=(pose,strike)=>pose==='Cross'&&strike?sun:strokes[pose]?.[0]||sun

export function weaponEdge(actor,base,tip,left=false){
  if(actor?.regalia?.edge?.(base,tip,left))return true
  if(!actor?.tip||!actor?.grip||left)return false
  actor.grip(base);actor.tip(tip)
  return true
}

export class Techniques {
  constructor(fx){
    this.fx=fx
    // A full charged turn spans 74 poses at 120 Hz with maximum persistence.
    this.courier=new SwordTrail(fx.root,'Courier · silk of the blade',80,196)
    this.right=new SwordTrail(fx.root,'Keeper · blade')
    this.left=new SwordTrail(fx.root,'Keeper · second crescent')
    this.silk=new StrokeBatch(fx.root)
    this.tip=vec()
    this.base=vec()
    this.axis=vec()
    this.cross=vec()
    this.side=vec()
    this.point=vec()
    this.startH=vec();this.startT=vec()
    this.endH=vec();this.endT=vec()
    this.nextH=vec();this.nextT=vec()
    this.marks=[]
  }
  clear(letEdgesFade=false){
    if(!letEdgesFade)this.courier.clear()
    this.right.clear();this.left.clear()
    this.silk.clear()
    this.marks.length=0
    this.surge=this.flashAttack=this.flashPair=this.recoil=null
  }
  rejected(pair,actor,contact){
    const {tip,base,axis}=this
    if(!pair?.read||!contact?.point||!weaponEdge(actor,base,tip))return
    axis.subVectors(tip,base)
    const at=clamp(this.point.copy(contact.point).sub(base).dot(axis)/Math.max(.001,axis.lengthSq()),.26,.96)
    const trail=this.courier
    const fade=trail.mesh.visible?trail.mesh.material.uniforms.gain.value:0
    this.recoil={pair,at,fade}
  }
  stitch(point,face,ink,life,size,tilt,basis,twist=0){
    const axis=basis?basis.drag.clone().applyAxisAngle(basis.normal,twist)
      :vec().set(Math.cos(face)*Math.cos(tilt),Math.sin(tilt),Math.sin(face)*Math.cos(tilt))
    const out=basis?.normal||vec().set(-Math.sin(face),0,Math.cos(face))
    const side=vec().crossVectors(out,axis)
    this.marks.push({point:point.clone(),axis,out,side,ink,life,size,born:this.fx.clock})
  }
  impact(pose,point,face,strike=0,received=false,style=0,basis=null){
    const ink=received?keeperInk[style]:attackInk(pose,strike)
    if(pose==='Wave')return
    if(pose==='Rush'||pose==='HeronThrust'||pose==='ReedThrust'){
      this.stitch(point,face,pearl,.153,.389,-.07,basis)
      return
    }
    if(pose==='Cross'){
      // Hang the first stroke for the interval between the two blows.
      const timings=track.Cross?.hits
      const action=this.fx.game?.act,clock=action?.pose===pose?action:track.Cross
      const hold=timings?.length>1?actionTime(clock,timings[1][1])-actionTime(clock,timings[0][1]):.296
      this.stitch(point,face,ink,.227+(strike?0:hold),.894,strike?-.82:.82,basis)
      return
    }
    const spin=pose==='Whirl'||pose==='WhirlL'||pose==='HeronSpin'||pose==='IronSweep'
    const lift=pose==='Riposte'||pose==='Rising'
    let angle=lift?1.19:spin?.065:pose==='Return'?.53:pose==='Cut'?.62:1.48
    if(pose?.startsWith('Moth'))angle=(pose==='MothLeft'||strike)?.79:-.79
    const size=received ? .477 : lift||spin ? .849 : .624
    this.stitch(point,face,ink,lift||spin?.215:.142,size,angle,basis)
    if(pose==='Riposte')this.stitch(point,face,pearl,.17,.633,-.78,basis,-1.41)
  }
  // Short cuts on the live point of impact. Their positions hold briefly
  // as the target recoils and the attacking blade clears the silhouette.
  drawMarks(time){
    const silk=this.silk
    for(let i=this.marks.length-1;i>=0;i--){
      const m=this.marks[i],t=(time-m.born)/m.life
      if(t>=1){this.marks.splice(i,1);continue}
      const {point:p,axis,out,side,ink,size}=m
      const alpha=1-curve(t)
      const reach=size*(.73+.44*curve(t*1.6))
      for(let j=0;j<2;j++){
        if(!silk.begin(15,j?.034:.079,ink,alpha*(j?.62:1.23)))continue
        for(let n=0;n<15;n++){
          const u=n/7-1,h=reach*u*(j?.817:1)
          const drift=.047*u*u+j*(.038+.059*t)
          this.point.copy(p).addScaledVector(axis,h).addScaledVector(side,drift)
            .addScaledVector(out,.013+.055*u*u)
          silk.point(this.point.x,this.point.y,this.point.z)
        }
      }
    }
  }
  // Draw along the thrust axis. A point moving parallel to itself has a
  // negligible swept area, so a normal sword ribbon cannot describe it.
  thrust(ink,power,t,reach){
    const {base,tip,axis,side,cross,silk}=this
    axis.subVectors(tip,base).normalize()
    if(Math.abs(axis.y)<.98)side.set(axis.z,0,-axis.x).normalize()
    else side.set(1,0,0)
    cross.crossVectors(axis,side).normalize()
    for(let i=0;i<3;i++){
      if(!silk.begin(29,i===2?.048:.066,i?ink:silver,power*(i===2?.45:1.15)))continue
      for(let j=0;j<29;j++){
        const u=j/28,a=u*5.93+10.5*t+2.53*i
        const r=(1-u)*(.22+.28*u)*(i===2?1.27:1)
        const x=r*Math.cos(a),y=r*Math.sin(a),z=mix(-reach,.052,u)
        silk.point(tip.x+axis.x*z+side.x*x+cross.x*y,tip.y+axis.y*z+side.y*x+cross.y*y,
          tip.z+axis.z*z+side.z*x+cross.z*y)
      }
    }
  }
  trace(trail,ink,power,width,outer=silver){
    if(!trail.mesh.visible)return
    const {point,silk}=this
    for(let i=0;i<2;i++){
      if(!silk.begin(48,i?.43*width:width,i?outer:ink,power*(i?.249:.693)))continue
      for(let j=0;j<48;j++){
        const u=j/47
        trail.edge(point,u,.917+u*(.032+.147*i))
        silk.point(point.x,point.y+u*(.1*i-.032),point.z)
      }
    }
  }
  fall(ink,power,p,phase){
    const {tip,silk}=this
    const c=Math.cos(p.face),s=Math.sin(p.face)
    const length=clamp((p.y+2.48-tip.y)/1.94)
    for(let i=-1;i<2;i++){
      if(!silk.begin(16,i?.062:.079,i?ink:pearl,power*length*(i?.69:.81)))continue
      for(let j=0;j<16;j++){
        const u=j/15
        const side=i*(.49*u+.054)*(.85+.175*Math.sin(phase*10+u*2))
        const depth=u*u*.79+.16*u
        silk.point(tip.x+c*side-s*depth,tip.y+u*1.62,tip.z+s*side+c*depth)
      }
    }
  }
  // At 24 Hz an extended blade can turn more than a radian between draws.
  // Reconstruct missing poses from the same baked arc used by collisions.
  // Correct both ends toward the live rig to retain root motion and IK.
  bridge(trail,token,p,pose,q,time,duration,hand='R',action=null){
    if(this.fx.preview)return
    trail.steps=1
    if(!trail.length||token!==trail.clip||!(duration>0)||!Number.isFinite(q))return
    const prev=trail.samples[trail.first],dt=time-prev.stamp
    if(dt<.019||dt>.087)return
    const role=trail===this.courier?'courier':'keeper'
    const {startH,startT,endH,endT,nextH,nextT}=this
    const begin=action?actionPhase(action,-dt):q-dt/duration
    if(!segment(role,pose,begin,p,startH,startT,hand))return
    segment(role,pose,q,p,endH,endT,hand)
    startH.sub(prev.h);startT.sub(prev.h).addScaledVector(prev.d,-prev.range)
    endH.sub(this.base);endT.sub(this.tip)
    const count=trail.steps=Math.ceil(dt*70)
    for(let i=1;i<count;i++){
      const u=i/count
      const phase=action?actionPhase(action,dt*(u-1)):mix(begin,q,u)
      segment(role,pose,phase,p,nextH,nextT,hand)
      nextH.addScaledVector(startH,u-1).addScaledVector(endH,-u)
      nextT.addScaledVector(startT,u-1).addScaledVector(endT,-u)
      trail.record(nextH,nextT,prev.stamp+dt*u)
    }
  }
  // One short spark per travelled distance, independent of presentation rate.
  shed(trail,ink,weight=1){
    if(this.fx.preview||trail.length<2)return
    const {tip,point}=this,fx=this.fx,rand=fx.rng
    const last=trail.samples[(trail.first+Math.min(trail.length-1,trail.steps))%trail.samples.length]
    if(fx.clock-last.stamp<.004)return
    point.copy(last.h).addScaledVector(last.d,last.range)
    const d=point.distanceTo(tip)
    if(d<.001||d>3.6)return
    const amount=d*weight*6.9+(trail.carry||0)
    trail.carry=amount%1
    const count=Math.min(15,Math.floor(amount))
    for(let i=0;i<count;i++){
      const u=(i+rand())/count
      const pos=vec().lerpVectors(point,tip,u)
      const vel=vec().subVectors(tip,point).multiplyScalar(1.17/d)
      vel.x+=(rand()-.5)*2;vel.y+=(rand()-.34)*2;vel.z+=(rand()-.5)*2
      pos.addScaledVector(vel,rand()*.082)
      fx.particles.push({mode:'spark',pos,vel,c:ink,hot:.7+rand()*.47,age:0,
        size:.013+rand()*.019,life:.098+rand()*.174,trail:.007+rand()*.022})
    }
  }
  hero(g,actor,time){
    const a=g.act,pose=a?.pose||moves[a?.name],stroke=strokes[pose]
    const {base,tip,fx,courier}=this
    if(!g.fight&&!a||!weaponEdge(actor,base,tip)){courier.draw(null,null,time);return}
    if(pose==='PetalStorm')return stormEdge(this,g,time)
    if(stroke){
      const q=actionPhase(a)
      const [,from,to,gain,span,width]=stroke
      const ink=attackInk(pose,q>.474)
      const cross=pose==='Cross',split=cross&&q>.4&&q<.467
      const on=q>=from&&q<=to&&!split
      const power=envelope(q,from,to,.097,.087)
      if(pose==='Plunge'&&q>.171&&q<.394){
        // A single highlight slides over the raised steel and dies just
        // before the descent. Keep the blade silhouette dark in between.
        const gleam=envelope(q,.171,.394,.09,.112)
        this.point.lerpVectors(base,tip,.407+.24*curve((q-.171)/.222))
        fx.light.add(this.point,silver,.79*gleam,.233,.19,-.51)
      }
      const token=on?(cross&&q>.47?pose:a):null
      if(on)this.bridge(courier,token,g.p,pose,q,time,a.dur,'R',a)
      const spin=pose.startsWith('Whirl'),bloom=pose==='Blossom'
      const weight=bloom?power*(1-.827*curve((q-.37)/.093)):spin?power:1
      courier.draw(base,tip,time,token,ink,gain*weight,span,width,pose==='Plunge'?1:.69,spin||bloom)
      if(on){
        if(pose==='Rush')this.thrust(ink,power,q,2.12)
        if(pose==='Plunge')this.fall(ink,power*.62*envelope(q,.37,.694,.11),g.p,q)
        if(spin)this.spinArc(courier,power*.73)
        if(bloom)this.trace(courier,ink,.81*weight,.105,rose)
        if(pose==='Riposte'||pose==='Rising')this.trace(courier,ink,power*.86,.076)
        if(pose!=='Parry'&&pose!=='Blossom'){
          this.shed(courier,ink,gain*(spin?.26:.53))
          if(pose!=='Plunge')fx.light.add(tip,ink,.43*power,.192,.172,q*4)
        }
      }
    }else courier.draw(null,null,time)
    // A sustained block warms the guard itself. The hot segment grows
    // from the pommel as consecutive blows load the courier's defence.
    if(pose==='Brace'&&g.guardLoad>0){
      const load=clamp(g.guardLoad)
      const heat=load*(.83+.17*Math.cos(time*23))
      const ink=load>.64?ember:sun
      this.point.lerpVectors(base,tip,.085+.29*load)
      fx.light.add(this.point,ink,.928*heat,.239,.202,.23)
      fx.light.add(base,ink,.617*heat,.304,.272,0,null,0)
      if(this.silk.begin(9,.072,ink,heat*.936)){
        for(let i=0;i<9;i++){
          this.point.lerpVectors(base,tip,.062+.34*load*i/8)
          this.silk.point(this.point.x,this.point.y,this.point.z)
        }
      }
    }
    const guarding=pose==='Parry'
    if(guarding&&g.fight&&!fx.bloom){
      const active=curve((PARRY_TIME-a.age)/.086)
      fx.light.add(tip,silver,.52*active,.174,.165,-.38)
    }else if(g.bloom>0&&g.fight&&!a){
      fx.light.add(tip,rose,.192,.113,.113,-.38)
    }
  }
  edgePoint(actor,k,left,u){
    const {point,base,tip}=this
    if(k.style===1){
      // The two cutting edges bow in opposite directions, up to .25 m
      // away from the straight line from the socket to the point.
      const blade=left?actor.regalia?.offhand:actor.sword
      const x=(.075+.782*u)*(1-u)*(left?-1:1)
      if(blade)return point.set(x,.145+.635*u,0).applyMatrix4(blade.matrixWorld)
    }
    return point.lerpVectors(base,tip,u)
  }
  // Catch the bevel first, then let a handful of hot filings spin away
  // from the working edge as the parry window opens.
  filings(p,weight,r=this.fx.rng){
    const {fx}=this
    for(let i=0;i<weight;i++){
      const angle=r()*TAU,speed=.59+1.81*r()
      const vel=vec().set(Math.sin(angle),.64+1.08*r(),Math.cos(angle)).multiplyScalar(speed)
      const pos=p.clone().addScaledVector(vel,.008+r()*.024)
      fx.particles.push({mode:'spark',pos,vel,c:i%3?sun:flame,hot:.62+.56*r(),age:0,
        size:.011+.011*r(),life:.121+.136*r(),trail:.009+.018*r()})
    }
  }
  capLight(actor,progress,cue,glow){
    const {point,silk,fx}=this
    if(!actor.sword)return
    const matrix=actor.sword.matrixWorld
    const phase=-.37+2.18*progress+.96*cue
    const ink=cue>.65?pearl:flame
    // Follow one short moving reflection on each rolled bronze lip. Their
    // raised edges are at local radius .134, .32 m to each side of the eye.
    for(const sign of [-1,1]){
      const z=.323*sign
      if(!silk.begin(13,.034,ink,glow*.79))continue
      for(let i=0;i<13;i++){
        const a=sign*(phase-.83+.85*i/12)
        point.set(.139*Math.cos(a),1.095+.139*Math.sin(a),z).applyMatrix4(matrix)
        silk.point(point.x,point.y,point.z)
      }
      point.set(.139*Math.cos(phase),1.095+.139*Math.sin(sign*phase),z).applyMatrix4(matrix)
      fx.light.add(point,ink,glow,.204+.16*cue,.143+.12*cue,-.37)
      fx.light.add(point,flame,.43*glow,.48,.36,0,null,0)
    }
  }
  windup(actor,k,alarm,left,ink){
    const {cue,progress,strike,q,hits}=alarm,{fx,silk,point}=this
    const fade=curve((hits[strike][2]-q)/.064)
    const warm=curve(progress*4)
    const bright=cue>.65
    const edge=bright?pearl:ink
    const glow=(.31+.32*progress+cue*.63)*fade*warm
    if(k.style===2)this.capLight(actor,progress,cue,glow)
    else{
      if(alarm.pose==='HeronVault'&&actor.sword){
        // At the top of the vault the point can rise above the chase
        // camera. The front hand's brass collar catches the same flash.
        point.set(.024,.642,0).applyMatrix4(actor.sword.matrixWorld)
        fx.light.add(point,pearl,.72*glow*cue,.231,.167,-.57)
      }
      const low=k.style===1&&this.tip.y-k.y<.48
      const where=.23+.42*curve(progress*1.36)+(low ? .132 : .33)*cue
      if(silk.begin(13,.037,edge,glow*.84)){
        for(let j=0;j<13;j++){
          this.edgePoint(actor,k,left,where-.21+.247*j/12)
          silk.point(point.x,point.y,point.z)
        }
      }
      this.edgePoint(actor,k,left,where)
      const extent=.176+.087*progress+.119*cue
      fx.light.add(point,edge,glow,extent,extent*.79,.468)
      fx.light.add(point,bright?sun:flame,.56*glow,extent*1.64,extent*1.17,0,null,0)
    }
    if(!this.fx.preview&&bright&&(this.flashAttack!==k.attack||this.flashHand!==strike)){
      this.flashAttack=k.attack;this.flashHand=strike
      this.filings(point,k.style===2?12:7)
    }
  }
  keeper(actor,k,alarm,time,left,p){
    const {tip,base,point,fx}=this
    const trail=left?this.left:this.right
    const idx=left?1:0
    const ready=k.state==='seek'&&k.elapsed>k.duration-.19&&Math.hypot(k.x-p.x,k.z-p.z)<4
    if((!alarm&&!ready&&this.surge==null)||!weaponEdge(actor,base,tip,left)){trail.draw(null,null,time);return}
    if(ready){
      const phase=curve((k.elapsed-k.duration+.19)/.19),power=.34*phase
      if(k.style===2)this.capLight(actor,phase*.32,0,power)
      else{
        this.edgePoint(actor,k,left,.17+.14*phase)
        fx.light.add(point,sun,power,.184,.128,.413)
      }
    }
    if(this.surge!=null){
      const t=(time-this.surge)/.399
      if(t>=1||k.state!=='retreat')this.surge=null
      else{
        // The keeper changes technique after retreating at half health.
        // A coloured reflection runs to the edge of each weapon.
        const u=curve(t),power=envelope(t,0,1,.26,.36)
        const ink=keeperInk[k.style]
        point.lerpVectors(base,tip,u)
        fx.light.add(point,ink,power,.386,.348,-.227)
        if(k.style===2)this.capLight(actor,u,power,power)
        else if(this.silk.begin(12,.069,ink,power*.794)){
          for(let i=0;i<12;i++){
            point.lerpVectors(base,tip,clamp(u+i*.031-.21))
            this.silk.point(point.x,point.y,point.z)
          }
        }
      }
    }
    if(!alarm){trail.draw(null,null,time);return}
    const {q,hits,pose,strike,active}=alarm
    const hand=left?'L':'R'
    const hit=hits.length===1?hits[0]:hits[idx]
    if(!hit||(hit[3]||'R')!==hand){trail.draw(null,null,time);return}
    const [start,at,end]=hit
    const style=k.style||0,ink=left?plum:keeperInk[style]
    const iron=style===2,bird=style===3
    if(active&&hit===hits[strike])this.windup(actor,k,alarm,left,ink)
    const from=start-(pose==='HeronSpin'?.224:iron?.099:.126)
    const to=end+(iron?.061:.052)
    const on=q>from&&q<to
    const weight=envelope(q,from,to,.095,.061)
    if(on)this.bridge(trail,k.attack,k,pose,q,time,k.attack.duration,hand)
    trail.draw(base,tip,time,on?k.attack:null,ink,iron?1.92:1.41,iron?.182:.132,iron?1.49:bird?1.36:1.09)
    if(!on)return
    if(pose.endsWith('Thrust'))this.thrust(ink,weight,q,bird?2.24:1.41)
    if(pose==='HeronSpin')this.trace(trail,ink,weight,.102)
    if(pose==='HeronVault'||pose==='IronSmash')this.fall(ink,weight*curve((q-at+.144)/.106),k,q)
    this.shed(trail,ink,iron?1.89:1.07)
  }
  spinArc(trail,power){
    const {point,silk}=this
    if(!trail.mesh.visible)return
    // The leading strand follows the real cutting edge in both directions.
    // As the courier turns, two dimmer threads peel away toward the hilt.
    for(let i=0;i<3;i++){
      if(!silk.begin(51,i?.053:.128,sun,power*(i===2?.14:i?.238:.81)))continue
      for(let j=0;j<51;j++){
        const t=j/50
        const r=.91+.055*t-i*(.049+.142*t)
        trail.edge(point,t,r)
        silk.point(point.x,point.y+t*(.035+.056*i),point.z)
      }
    }
  }
  // Paired takes play on a 24 fps source clock, with fractional poses between
  // keys. Retain a short silver edge for normal cuts, and reserve the longer
  // calligraphic strokes for the airborne cut and the two opposing spins.
  paired(pair,p,actor,time,hero){
    const {pose,frame:f}=pair
    const {tip,base,point,fx}=this
    const trail=hero?this.courier:this.right
    if(!weaponEdge(actor,base,tip)){trail.clear();return}
    const beats=silkBeats[pose]
    const whirl=pose==='SilkWhirl',plunge=pose==='SilkPlunge'
    const finish=beats.at(-1),landing=groundHits.SilkPlunge[0]*120
    const down=plunge&&hero&&f>=landing-11&&f<=landing+.8
    const turn=whirl&&hero&&f>=finish-15&&f<=finish+8
    const counter=whirl&&!hero&&f>=finish-31&&f<=finish-19
    const returning=plunge&&hero&&f>=finish-6&&f<=finish+5
    const beat=beats.findIndex(at=>at>0&&f>at-3.7&&f<at+3.5)
    const descent=down&&f>landing-4.54
    // A new contact redirects the edge. Starting a fresh ribbon at the
    // deflection keeps the overhead arc from folding across the face.
    const token=descent?'landing':(turn||counter||down||returning)?pair:beat>0?beats[beat]:null
    let ink=silver,power=hero?.53:.25,span=.072,width=.59
    if(hero&&f<8){
      const a=curve((8-f)/4)
      fx.light.add(tip,silver,a*.76,.189,.154,-.27)
    }
    if(plunge&&hero&&f>40&&f<55){
      const gain=envelope(f,40,55,5,5)
      point.lerpVectors(base,tip,.372+.268*curve((f-40)/15))
      fx.light.add(point,silver,gain*.98,.237,.172,-.52)
      fx.light.add(point,pearl,gain*.53,.184,.036,-.52)
    }
    if(turn){
      const t=f-finish
      const arc=envelope(t,-15,5.4,2.9,4.72)
      ink=sun;power=.764*arc;width=1.077;span=.201
    }else if(counter){
      power=.91;span=.16;width=.834
    }else if(descent){
      power=.52;span=.138;width=.68
    }else if(down){
      power=.94;span=.181;width=.84
    }else if(returning){
      power=.74;span=.162;width=.78
    }
    if(token!=null)this.bridge(trail,token,p,pose,pair.t,time,pair.dur)
    trail.draw(base,tip,time,token,ink,power,span,width,turn?1:.92,turn)
    if(down||returning||counter)this.trace(trail,silver,power*.39,.083)
    if(turn)this.spinArc(trail,power)
  }
  // The keeper can reverse the bind. During that last wind-up a travelling
  // reflection reaches the tip one frame before the live strike. The point
  // stays on the curved hook or the maul rim as the wrist turns.
  returnGlint(pair,actor,k){
    const f=pair.frame,remaining=pair.threat-f
    if(!(remaining>1&&remaining<10))return
    const progress=curve((10-remaining)/9)
    const cue=curve((7-remaining)/3.27)
    const glow=(.57+.68*cue)*envelope(remaining,1,10,1.01,2.74)
    const {fx,point,silk}=this
    if(k.style===2)this.capLight(actor,progress,cue,glow)
    else{
      const u=.19+.77*progress
      const ink=cue>.63?pearl:keeperInk[k.style]
      if(silk.begin(15,.036,ink,glow*.81)){
        for(let j=0;j<15;j++){
          this.edgePoint(actor,k,false,u-.17+.194*j/14)
          silk.point(point.x,point.y,point.z)
        }
      }
      this.edgePoint(actor,k,false,u)
      const r=.2+.11*cue
      fx.light.add(point,ink,glow,r,r*.82,-.4)
      fx.light.add(point,flame,.52*glow,r*1.7,r*1.19,0,null,0)
    }
    if(!fx.preview&&cue>.63&&this.flashPair!==pair){
      this.flashPair=pair
      this.filings(point,k.style===2?9:5,seed(2149+113*k.style+pair.threat))
    }
  }
  duet(pair,p,actor,time,hand){
    const score=duets[pair.pose],f=pair.frame
    const trail=this[hand],left=hand==='left',courier=hand==='courier'
    const {base,tip,point,fx}=this
    // On an intercepted attack, let the previous sweep wind down and
    // pull a single reflection back toward the grip during the entry.
    if(pair.approach<pair.blend){
      if(courier&&this.recoil?.pair===pair&&weaponEdge(actor,base,tip)){
        const t=clamp(pair.approach/.157)
        point.lerpVectors(base,tip,mix(this.recoil.at,.13,curve(t)))
        const shine=.84*curve((1-t)/.85)
        fx.light.add(point,pearl,shine,.194,.134,-.67)
        fx.light.add(point,sun,shine*.51,.313,.276,0,null,0)
        if(!fx.preview&&this.recoil.fade){
          // Include the stopped blade before letting its old trail expire.
          // Otherwise the end hangs in the air above the returning hand.
          const fade=curve(1-pair.approach/.083)
          if(fade>0)trail.record(base,tip,time)
          else this.recoil.fade=0
          trail.mesh.material.uniforms.gain.value=this.recoil.fade*fade
        }
      }
      trail.draw(null,null,time)
      return
    }
    const sweep=score[hand]?.find(a=>f>a[0]&&f<a[1])
    const cue=hand==='right'&&pair.read&&pair.threat-f<10&&pair.threat-f>1
    const glint=courier&&score.glint?.find(a=>f>=a[0]&&f<=a[1])
    if(!(sweep||cue||glint)||!weaponEdge(actor,base,tip,left)){
      trail.draw(null,null,time)
      return
    }
    if(cue)this.returnGlint(pair,actor,p)
    if(glint){
      const [from,to,start,end,gain]=glint
      const u=(f-from)/(to-from)
      point.lerpVectors(base,tip,mix(start,end,curve(u)))
      const power=envelope(u,0,1,.41,.46)*gain
      fx.light.add(point,silver,power,.214,.153,-.42)
      fx.light.add(point,pearl,.7*power,.172,.029,-.42)
    }
    if(!sweep){trail.draw(null,null,time);return}
    const [from,to,gain,span=.089,width=.693,thread=0]=sweep
    const ink=courier?silver:p.style===2?sun:p.style===1&&!thread?plum:silver
    const power=gain*envelope(f,from,to,1.65,1.18)
    this.bridge(trail,sweep,p,pair.pose,pair.t,time,pair.dur/(pair.rate||1),left?'L':'R')
    trail.draw(base,tip,time,sweep,ink,power,span,width,.94,-1)
    if(thread)this.trace(trail,ink,power*thread*.69,.064)
  }
  draw(g,hero,enemy,alarm,time){
    this.drawMarks(time)
    if(g.pair&&duets[g.pair.pose]){
      this.duet(g.pair,g.p,hero,time,'courier')
      this.duet(g.pair,g.keeper,enemy,time,'right')
      this.duet(g.pair,g.keeper,enemy,time,'left')
    }else if(g.pair){
      this.paired(g.pair,g.p,hero,time,true)
      this.paired(g.pair,g.keeper,enemy,time,false)
      this.left.draw(null,null,time)
    }else{
      this.hero(g,hero,time)
      this.keeper(enemy,g.keeper,alarm,time,false,g.p)
      this.keeper(enemy,g.keeper,alarm,time,true,g.p)
    }
    this.silk.flush()
  }
}
