// A block is timed against the collision capsule. The visual crossing is
// solved from the posed weapons, including the carry from the previous pose.
// Paired takes keep their authored contacts. A successful defense against
// the keeper's final return adds a short, input-driven guard on top.
import {Vector3 as V,Quaternion as Q,Matrix4} from 'three'
import {bodyContact,segment} from './contact.js'
import {houses,track,PARRY_TIME} from './choreography.js'
import {clamp,curve} from './route.js'

const cache=new WeakMap()
const neutral=new Q()
const barrel=new Matrix4()
const spinLimit=1.15,spinCos=Math.cos(spinLimit/2)
function makeState(){
  return {attack:null,side:'R',passed:false,rest:0,
    hero:new Q(),keeper:new Q(),releaseH:new Q(),releaseK:new Q(),
    bestH:new Q(),bestK:new Q(),guard:new V(),edge:new V(),cost:Infinity}
}

// Points along the striking surfaces in grip space. The outer arc on the
// crescent and striking faces of the maul do not lie on the grip axis.
function profile(style,left){
  const result=[]
  const sample=(x,y,z=0)=>result.push(new V(x,y,z))
  for(let j=0;j<=20;j++){
    const t=j/20
    if(style===0)sample(0,.153+t*1.02)
    if(style===1){
      const u=.063+.91*t
      const mid=(.036+.637*u)*(1-u)
      const w=.054*Math.sin(Math.PI*u)
      for(const s of [-1,1])sample((left?-1:1)*(mid+w*s),.145+.635*u)
    }
    if(style===2){
      const a=2*Math.PI*t
      for(const z of [-.29,0,.29])sample(.165*Math.cos(a),1.095+.169*Math.sin(a),z)
      sample(0,.57+.35*t)
    }
    if(style===3)sample(0,.63+1.48*t)
  }
  return result
}
const profiles=[profile(0),profile(1),profile(2),profile(3),profile(1,true)]
const sh=new V(),sk=new V(),axis=new V(),grip=new V(),direction=new V()
const offset=new V(),base=new V(),tip=new V(),intercept=new V(),origin=new V()
const expected=new Q(),turnH=new Q(),turnK=new Q(),localQ=new Q(),parentQ=new Q()
const nextH=new V(),nextT=new V()
const h=new V(),k=new V(),u=new V(),v=new V(),a=new V(),b=new V(),c=new V(),goal=new V()

// Rotate from the shoulders so the authored elbow bend, fist and wrist
// remain intact. A two-handed opponent retains the solved shaft pose.
function consider(s,along,free,d,swivel=0,steel=false){
  h.copy(grip).addScaledVector(direction,along)
  u.subVectors(h,sh)
  v.subVectors(k,sk)
  const r=u.length(),w=v.length()
  if(r<.12||w<.12)return
  if(free){
    // The common points reachable without extending either arm sit on
    // the circle where the two spheres about the shoulders intersect.
    const x=(r*r-w*w+d*d)/(2*d),r2=r*r-x*x
    if(r2<0)return
    c.copy(sh).addScaledVector(axis,x)
    goal.lerpVectors(h,k,r*r/(r*r+w*w)).sub(c)
    goal.addScaledVector(axis,-axis.dot(goal))
    if(goal.lengthSq()<1e-10)return
    goal.setLength(Math.sqrt(r2)).add(c)
    turnK.setFromUnitVectors(v.divideScalar(w),b.subVectors(goal,sk).normalize())
  }else{
    goal.copy(k)
    if(swivel){
      turnK.setFromAxisAngle(staffAxis,swivel)
      goal.sub(sk).applyQuaternion(turnK).add(sk)
    }else turnK.identity()
  }
  const gap=goal.distanceTo(sh)-r
  turnH.setFromUnitVectors(u.divideScalar(r),a.subVectors(goal,sh).normalize())
  const ah=1-turnH.w*turnH.w,ak=1-turnK.w*turnK.w
  // Discourage switching from one valid crossing to another between
  // adjacent ticks. The middle third of the guard is preferable to the tip.
  // On a long pass the wooden socket can be hidden by the courier's
  // head. Favour the exposed spearhead if it only takes a small turn.
  const prior=Math.abs(s.hero.dot(turnH))
  const exposed=steel&&turnH.w>=spinCos&&prior>=s.smooth
  const cost=ah+ak+.16*(1-prior+1-Math.abs(s.keeper.dot(turnK)))+
    1.35*gap*gap+.0025*(along-.58)**2-(exposed?.046:0)
  // The long sweep can leave a lower-cost orientation just beyond the
  // tip. Prefer an actual crossing before comparing those fallback poses.
  const exact=Math.abs(gap)<.00001
  if(s.spin&&exact!==s.exact){
    if(!exact)return
    s.exact=true
  }else if(cost>=s.cost)return
  s.along=along;s.swivel=swivel
  s.cost=cost;s.bestH.copy(turnH);s.bestK.copy(turnK)
  s.guard.copy(h);s.edge.copy(k)
}
function solve(s,g,hero,enemy,weapon,phase,ahead,event){
  const who=g.keeper,style=who.style,free=style<2
  s.exact=false;s.along=0;s.swivel=0
  s.cost=Infinity;s.bestH.identity();s.bestK.identity()
  hero.bone('RUpperArm').getWorldPosition(sh)
  enemy.bone(s.side+'UpperArm').getWorldPosition(sk)
  const d=axis.subVectors(sk,sh).length()
  if(d<.2)return
  axis.divideScalar(d)
  hero.sword.updateWorldMatrix(true,false)
  weapon.updateWorldMatrix(true,false)
  const m=weapon.matrixWorld
  grip.setFromMatrixPosition(hero.sword.matrixWorld)
  direction.setFromMatrixColumn(hero.sword.matrixWorld,1).normalize()
  // The receiving blade is rising rapidly. Aim from its sampled position
  // at the anticipated crossing, easing back to the rendered jian as the
  // two edges meet. A held brace is already in position.
  if(ahead>0&&g.act?.name==='parry'){
    const t=clamp((g.act.age+ahead)/track.Parry.duration)
    if(segment('courier','Parry',t,g.p,nextH,nextT)){
      const look=.95*curve(ahead/.015)
      grip.lerp(nextH,look)
      direction.lerp(nextT.sub(nextH).normalize(),look).normalize()
    }
  }
  // During the approach, aim toward the future blade line. Fade the
  // prediction into the actual posed edge in the final simulation steps.
  let predict=0
  if(ahead>0&&segment('keeper',who.attack.pose,phase,who,base,tip,s.side)){
    const y=houses[style].edge[0]
    origin.set(0,y,0).applyMatrix4(m)
    expected.setFromUnitVectors(u.setFromMatrixColumn(m,1).normalize(),v.subVectors(tip,base).normalize())
    predict=curve(ahead/.026)
  }
  const near=offset.subVectors(grip,sh).dot(direction)
  const perp=offset.lengthSq()-near*near
  const points=profiles[s.side==='L'?4:style]
  for(const p of points){
    k.copy(p).applyMatrix4(m)
    if(predict>0){
      intercept.subVectors(k,origin).applyQuaternion(expected).add(base)
      k.lerp(intercept,predict)
    }
    // A staff remains rigid between both hands. Find the guard length
    // whose arc passes through this point on the incoming shaft.
    const exact=Math.sqrt(Math.max(0,k.distanceToSquared(sh)-perp))-near
    const steel=s.spin&&p.y>houses[style].edge[0]+.10
    consider(s,clamp(exact,.148,1.165),free,d,0,steel)
    if(free)for(let j=0;j<14;j++)consider(s,.152+.077*j,true,d)
  }
  // At very low rates the spear can already have passed beyond the tip.
  // Roll it back about the rear shoulder and the fixed support hand. The
  // same axis is recomputed on recoil so neither palm slides on the pole.
  if(s.spin&&!s.exact&&event){
    staffPivot(enemy)
    const along=houses[0].edge[1]-.005
    const radius=h.copy(grip).addScaledVector(direction,along).distanceTo(sh)
    for(const p of points){
      k.copy(p).applyMatrix4(m)
      const swivel=turnIntoReach(v.subVectors(k,sk),u.subVectors(sh,sk),staffAxis,radius)
      consider(s,along,false,d,clamp(swivel,-.32,.32))
    }
  }
}

const staffAxis=new V()
function staffPivot(enemy){
  enemy.bone('RUpperArm').getWorldPosition(sk)
  return enemy.bone('LGrip').getWorldPosition(staffAxis).sub(sk).normalize()
}

// Rotate point p about unit axis n by the smallest angle that puts it
// within reach of center b. On the circle, (R p)·b = z+x cos(t)+y sin(t).
function turnIntoReach(p,b,n,reach){
  if(p.distanceToSquared(b)<=reach*reach)return 0
  const z=p.dot(n)*b.dot(n),x=p.dot(b)-z,y=c.crossVectors(n,p).dot(b)
  const radius=Math.hypot(x,y)
  if(radius<1e-6)return 0
  const limit=(p.lengthSq()+b.lengthSq()-reach*reach)*.5-z
  const angle=Math.atan2(y,x)
  return Math.sign(angle)*Math.max(0,Math.abs(angle)-Math.acos(clamp(limit/radius,-1,1)))
}

// Redirection can pull the support wrist past its reachable sphere.
// Pivot around the shoulder-to-contact line to bring the wrist back
// without losing the crossing or changing either arm segment length.
function settleGrip(hero,s){
  if(!hero.hilt||hero.hilt.weight<.999)return
  const left=hero.hands.chains[0]
  hero.bone('RUpperArm').getWorldPosition(sh)
  left.upper.getWorldPosition(a)
  left.lower.getWorldPosition(b)
  left.wrist.getWorldPosition(u)
  // Leave a little flex inside the hilt solver's 44 mm shoulder roll.
  const reach=a.distanceTo(b)+b.distanceTo(u)+.035
  const m=hero.sword.matrixWorld
  axis.setFromMatrixPosition(m).addScaledVector(v.setFromMatrixColumn(m,1).normalize(),s.along)
  axis.sub(sh).applyQuaternion(s.hero).normalize()
  const twist=turnIntoReach(u.sub(sh).applyQuaternion(s.hero),a.sub(sh),axis,reach)
  if(twist)s.hero.premultiply(localQ.setFromAxisAngle(axis,clamp(twist,-.32,.32))).normalize()
}

// HandContact.restore() runs before Flow.restore() and the next mixer
// sample. Save only untouched chains to preserve existing grip corrections.
// The additive contact decays separately from the animation's inertia.
function apply(actor,side,delta){
  if(delta.w>1-1e-10)return
  const hands=actor.hands,arm=hands.chains[side==='R'?1:0]
  if(!arm.weight){
    arm.start.copy(arm.upper.quaternion)
    arm.mid.copy(arm.lower.quaternion)
    arm.end.copy(arm.wrist.quaternion)
    arm.weight=1
  }
  hands.modified=true
  arm.upper.parent.getWorldQuaternion(parentQ)
  localQ.copy(parentQ).invert().multiply(delta).multiply(parentQ)
  arm.upper.quaternion.premultiply(localQ).normalize()
  arm.upper.updateWorldMatrix(false,true)
}
function advance(value,target,limit,step,gain){
  const angle=target.angleTo(neutral)
  target.slerp(neutral,1-gain*Math.min(1,limit/Math.max(1e-6,angle)))
  value.rotateTowards(target,step)
}
// The last threat of each Read take plays as an evasion until a valid
// defense is asked for. These four guards were fitted against the live
// courier rig, balancing entry and recoil angles with edge contact.
// Upper-arm orientation is relative to actor heading. Elbow and wrist
// use their parent bone. The final tuple is on the opposing weapon.
const responses={
  ReadReed:[
    [.830712,.217856,.284176,-.426262],[.032486,.059065,.640229,.765221],
    [-.205509,.014163,-.020933,.978329],[0,.64403,0]],
  ReadMoth:[
    [.859767,.346909,-.100290,-.361105],[-.249820,-.009616,.511095,.822362],
    [-.302686,-.071675,-.231074,.921872],[.08493,.20215,0]],
  ReadIron:[
    [.864579,.319766,.349368,-.167912],[-.058015,.102031,.609370,.784150],
    [-.334457,-.033504,-.122583,.933804],[-.131,1.14438,.293]],
  ReadHeron:[
    [.741128,.376615,-.074897,-.550710],[.143544,.086736,.466280,.868594],
    [-.121213,.220703,.011568,.967711],[0,1.74006,0]]
}
const replies=new WeakMap()
function meet(s,hero,enemy,event,dt){
  // The actor may still be finishing a turn. Move the target along the
  // blade to the arc of the real shoulder, preserving elbow and wrist.
  hero.bone('RUpperArm').getWorldPosition(sh)
  enemy.sword.updateWorldMatrix(true,false)
  hero.sword.updateWorldMatrix(true,false)
  k.fromArray(s.form[3]).applyMatrix4(enemy.sword.matrixWorld)
  grip.setFromMatrixPosition(hero.sword.matrixWorld)
  direction.setFromMatrixColumn(hero.sword.matrixWorld,1).normalize()
  const along=offset.subVectors(grip,sh).dot(direction)
  const root=Math.sqrt(Math.max(0,k.distanceToSquared(sh)-offset.lengthSq()+along*along))-along
  h.copy(grip).addScaledVector(direction,clamp(root,.145,1.178))
  const reach=h.sub(sh).length()
  turnH.setFromUnitVectors(h.normalize(),u.subVectors(k,sh).normalize())
  const angle=turnH.angleTo(neutral)
  // At low refresh rates the spear can already be leaving its thrust
  // when the first contact is drawn. Follow the extra elapsed arc.
  const limit=clamp(dt*8.6,.31,.55)
  if(angle>limit)turnH.slerp(neutral,1-limit/angle)
  const arm=hero.hands.chains[1]
  arm.upper.parent.getWorldQuaternion(parentQ)
  localQ.copy(parentQ).invert().multiply(turnH).multiply(parentQ)
  arm.upper.quaternion.premultiply(localQ).normalize()
  arm.upper.updateWorldMatrix(false,true)
  hero.root.getWorldQuaternion(parentQ)
  s.shoulder.premultiply(localQ.copy(parentQ).invert().multiply(turnH).multiply(parentQ))
  h.multiplyScalar(reach).applyQuaternion(turnH).add(sh)
  if(h.distanceToSquared(k)<.0036)event.bindPoint=h.clone().lerp(k,.5)
}
function answer(g,hero,enemy,dt,events){
  let s=replies.get(hero)
  const q=g.pair,form=responses[q?.pose]
  const hit=q?null:events.find(e=>(e.type==='perfect'||e.type==='block')&&responses[e.contact?.clip])
  if(!g.fight||!g.keeper||q&&(!form||q.preview||!q.read)||s&&(s.who!==g.keeper||q&&q!==s.pair)){
    if(s)replies.delete(hero)
    return false
  }
  if(!form&&!s&&!hit)return false
  const ready=q&&q.guardProgress!=null&&!q.step&&q.jump==null&&
    (q.guard!=null&&q.guard<=PARRY_TIME||q.brace)
  if(!s){
    if(!hit&&!ready)return false
    const guard=form||responses[hit.contact.clip]
    s={pair:q,who:g.keeper,form:guard,gain:0,tail:0,impact:false,
       shoulder:new Q().fromArray(guard[0]).normalize(),
       elbow:new Q().fromArray(guard[1]).normalize(),
       wrist:new Q().fromArray(guard[2]).normalize()}
    replies.set(hero,s)
  }
  if(hit){
    s.impact=true;s.gain=1;s.tail=.175
  }else if(ready){
    s.gain=curve(clamp(q.guardProgress))
  }else{
    if(!s.impact)s.gain=Math.max(0,s.gain-dt/.094)
    else{
      s.tail=Math.max(0,s.tail-dt)
      s.gain=curve(s.tail/.175)
    }
    if(s.gain<=0){replies.delete(hero);return false}
  }
  const arm=hero.hands.chains[1]
  if(!arm.weight){
    arm.start.copy(arm.upper.quaternion)
    arm.mid.copy(arm.lower.quaternion)
    arm.end.copy(arm.wrist.quaternion)
    arm.weight=1
  }
  hero.hands.modified=true
  hero.root.getWorldQuaternion(turnH)
  arm.upper.parent.getWorldQuaternion(parentQ)
  localQ.copy(parentQ).invert().multiply(turnH).multiply(s.shoulder)
  arm.upper.quaternion.slerp(localQ,s.gain)
  arm.lower.quaternion.slerp(s.elbow,s.gain)
  arm.wrist.quaternion.slerp(s.wrist,s.gain)
  arm.upper.updateWorldMatrix(false,true)
  if(hit)meet(s,hero,enemy,hit,dt)
  hero.hilt?.bind(hero.name,hero.phase)
  return true
}

const paired=name=>track[name]?.paired||name?.startsWith('Silk')
export function bindParry(g,hero,enemy,dt,events){
  if(answer(g,hero,enemy,dt,events)){cache.delete(hero);return}
  const who=g.keeper,attack=who?.attack
  let s=cache.get(hero)
  if(!g.fight||!who||g.pair||!attack?.hits||paired(hero.name)||paired(enemy.name)){
    if(s)cache.delete(hero)
    return
  }
  const event=events.find(e=>(e.type==='perfect'||e.type==='block')&&e.contact?.clip===attack.pose)
  const defending=g.act?.name==='parry'||g.act?.name==='brace'
  let phase=event?.contact?.phase,side=event?.contact?.hand,ahead=0
  if(!event&&defending&&attack.active&&g.invuln<=0){
    const t=attack.age/attack.duration
    for(const [i,[first,,end,hand]] of attack.hits.entries()){
      if((attack.delivered&(1<<i))||t>end||(first-t)*attack.duration>.145)continue
      const hit=bodyContact(who,g.p,'keeper',attack.pose,Math.min(end,t+.145/attack.duration),Math.max(first,t),true,hand)
      if(!hit)continue
      phase=hit.phase;side=hand;ahead=(phase-t)*attack.duration
      break
    }
  }
  if(!s&&phase==null)return
  if(!s){s=makeState();cache.set(hero,s)}
  if(s.attack!==attack){
    s.attack=attack
    s.hero.identity();s.keeper.identity();s.rest=0
  }
  if(phase!=null){
    const weapon=side==='L'?enemy.regalia.offhand:enemy.sword
    if(!weapon)return
    if(side!==s.side)s.keeper.identity()
    s.side=side
    // The spinning spear passes through a wider arc between draws. Raise
    // the existing guard a little faster without advancing either clip.
    s.spin=attack.pose==='HeronSpin'&&g.act?.name==='parry'
    const gain=event?1:curve(1-ahead/.178)*curve((g.act?.age||0)/(s.spin?.032:.048))
    const step=s.spin?Math.max(.17,dt*17.5):event?Math.max(.17,dt*10.15):dt*9.8
    if(s.spin)s.smooth=Math.cos(Math.min(step,.55)/2)
    solve(s,g,hero,enemy,weapon,phase,ahead,event)
    advance(s.hero,s.bestH,s.spin?spinLimit:.871,step,gain)
    advance(s.keeper,s.bestK,.56,step,gain)
    s.releaseH.copy(s.hero);s.releaseK.copy(s.keeper)
    s.passed=event?.type==='perfect'
    s.rest=s.passed?.165:.127
  }else if(s.rest>0){
    const span=s.passed?.165:.127
    s.rest=Math.max(0,s.rest-dt)
    const gain=curve(s.rest/span)
    s.hero.copy(neutral).slerp(s.releaseH,gain)
    if(s.swivel)s.keeper.setFromAxisAngle(staffPivot(enemy),s.swivel*gain)
    else s.keeper.copy(neutral).slerp(s.releaseK,gain)
  }else{
    cache.delete(hero)
    return
  }
  if(s.spin&&s.along)settleGrip(hero,s)
  apply(hero,'R',s.hero)
  apply(enemy,s.side,s.keeper)
  hero.hilt?.bind(hero.name,hero.phase)
  if(event&&Number.isFinite(s.cost)){
    if(who.style===2){
      // A sweep can catch the guard itself on the broad bell. Check the
      // full barrel in the maul's frame, including the bottom of the jian.
      barrel.copy(enemy.sword.matrixWorld).invert().multiply(hero.sword.matrixWorld)
      for(let y=.092;y<1.19;y+=.018){
        u.set(0,y,0).applyMatrix4(barrel)
        if(Math.abs(u.z)>.32||Math.hypot(u.x,u.y-1.095)>.18)continue
        event.bindPoint=new V(0,y,0).applyMatrix4(hero.sword.matrixWorld)
        return
      }
    }
    // Report the point on the final, rate-limited poses. A very late
    // defence may not have time to close. In that case the effects pass
    // can still search for a nearer point on the visible blades.
    s.guard.sub(sh).applyQuaternion(s.hero).add(sh)
    s.edge.sub(sk).applyQuaternion(s.keeper).add(sk)
    if(s.guard.distanceToSquared(s.edge)<.0081)event.bindPoint=s.guard.clone().lerp(s.edge,.5)
  }
}
