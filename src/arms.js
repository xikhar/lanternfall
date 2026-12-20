import {GripTransition} from './pole-grip.js'
import {openGuard} from './heron.js'
import {Vector3 as V,Quaternion as Q} from 'three'
import {clamp,curve} from './route.js'
import {pinWeight} from './choreography.js'
import {handPoint} from './parkour.js'

const axis=new V(),pole=new V(),bend=new V(),dir=new V(),desired=new V(),reach=new V(),offset=new V()
const r0=new Q(),r1=new Q(),r2=new Q(),rest=new Q()
const cableLine=new V(),stack=new V(),mid=new V(),centerL=new V(),centerR=new V(),restGrip=new V()
function sphere(chain,origin){
  const c=chain
  c.upper.getWorldPosition(c.a);c.lower.getWorldPosition(c.b);c.wrist.getWorldPosition(c.c)
  c.palm.getWorldPosition(c.point)
  origin.subVectors(c.point,c.c).add(c.a)
  return c.a.distanceTo(c.b)+c.b.distanceTo(c.c)-.006
}
function reachAlong(origin,normal,center,r){
  const dot=restGrip.subVectors(center,origin).dot(normal)
  return dot+Math.sqrt(Math.max(0,r*r-restGrip.lengthSq()+dot*dot))
}
// A relay can start with a hand behind the body. Transport each joint
// from the arm that actually began this reach. A fresh shortest-path
// slerp on every sample can reverse at 180 degrees as the shoulder turns.
const delta=new Q()
function lift(out,origin,last,t,first){
  delta.copy(origin).invert().multiply(out).normalize()
  if((first?delta.w:last.dot(delta))<0)delta.set(-delta.x,-delta.y,-delta.z,-delta.w)
  last.copy(delta)
  const n=Math.hypot(delta.x,delta.y,delta.z)
  if(n<1e-7)return
  const theta=t*Math.atan2(n,delta.w),k=Math.sin(theta)/n
  out.copy(origin).multiply(delta.set(delta.x*k,delta.y*k,delta.z*k,Math.cos(theta)))
}
function collect(c,stroke,forward){
  const t=c.weight
  if(t>=1){plant(c,1,forward,true);return}
  const open=c.open??={a:new Q(),b:new Q(),w:new Q(),da:new Q(),db:new Q(),dw:new Q()}
  const first=open.stroke!==stroke
  if(first){
    open.a.copy(c.start);open.b.copy(c.mid);open.w.copy(c.end)
    if(stroke.flipping)open.a.premultiply(c.upper.parent.getWorldQuaternion(r0))
    open.stroke=stroke
  }
  // Use the moving goal for the elbow plane from the first frame.
  // Keep a small component of the outward sweep across the ribs.
  const pre=stroke.flipping?0.98:c.side==='L'?.785:.885
  plant(c,pre+(1-pre)*t,forward,true)
  if(stroke.flipping){
    c.upper.quaternion.premultiply(c.upper.parent.getWorldQuaternion(r0))
    lift(c.upper.quaternion,open.a,open.da,t,first)
    c.upper.quaternion.premultiply(r0.invert())
  }else lift(c.upper.quaternion,open.a,open.da,t,first)
  lift(c.lower.quaternion,open.b,open.db,t,first)
  lift(c.wrist.quaternion,open.w,open.dw,t,first)
  if(c.side==='L'){
    // Let the collecting elbow lead the free glove around the coat,
    // rather than disappearing behind the hip before the line takes load.
    dir.set(-forward.z,0,forward.x).applyQuaternion(c.upper.parent.getWorldQuaternion(r0).invert())
    c.upper.quaternion.premultiply(r1.setFromAxisAngle(dir,1.79*t*(1-t)))
  }
  c.upper.updateWorldMatrix(false,true)
  c.palm.getWorldPosition(c.point)
  c.error=c.target.distanceTo(c.point)
}
const EPS=.00012
function chain(actor,side){
  const [upper,lower,wrist,palm]=['UpperArm','Forearm','Hand','Palm'].map(n=>actor.bone(side+n))
  return {side,upper,lower,wrist,palm,weight:0,point:new V(),target:new V(),error:0,
    a:new V(),b:new V(),c:new V(),start:new Q(),mid:new Q(),end:new Q(),lastPole:new V(),valid:false}
}
// Match the two rigid arm lengths to the wrist goal. The authored forearm
// bend supplies the pole. Retaining wrist twist keeps the digit poses in
// the correct plane while the elbow accommodates the moving support.
function plant(c,gain,forward,line=false){
  const {upper,lower,wrist,palm,a,b,c:end,side}=c
  a.setFromMatrixPosition(upper.matrixWorld);b.setFromMatrixPosition(lower.matrixWorld)
  end.setFromMatrixPosition(wrist.matrixWorld)
  palm.getWorldPosition(c.point)
  offset.subVectors(c.point,end)
  const segment1=a.distanceTo(b),segment2=b.distanceTo(end)
  // Move the wrist by just the palm error, leaving the metacarpals untouched.
  desired.copy(c.target).sub(offset)
  reach.copy(end).lerp(desired,gain)
  if(line&&gain<1){
    // Carry a free hand around the ribcage on its way overhead. A straight
    // chord across the body passes close to the shoulder and whips the
    // elbow through the singularity before the palm reaches the cable.
    const sideward=side==='L'?-1:1
    const radius=segment1+segment2
    const sweep=gain*(1-gain)*radius
    reach.x+=sweep*(forward.x*.57-forward.z*sideward*.69)
    reach.z+=sweep*(forward.z*.57+forward.x*sideward*.69)
    reach.y-=sweep*.16
  }
  axis.subVectors(reach,a)
  const distance=clamp(axis.length(),Math.abs(segment1-segment2)+EPS,segment1+segment2-EPS)
  axis.normalize()
  const x=(segment1*segment1-segment2*segment2+distance*distance)/(2*distance)
  const height=Math.sqrt(Math.max(0,segment1*segment1-x*x))
  dir.subVectors(end,a).normalize()
  pole.subVectors(b,a)
  pole.addScaledVector(dir,-dir.dot(pole))
  if(pole.lengthSq()<.00048){
    if(c.valid)pole.copy(c.lastPole)
    else pole.set(-forward.z*(side==='R'?1:-1)-forward.x,-.4,forward.x*(side==='R'?1:-1)-forward.z)
  }else if(line)pole.applyQuaternion(r2.setFromUnitVectors(dir,axis))
  pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  if(c.valid&&gain>.45&&pole.dot(c.lastPole)<-.04)pole.negate()
  c.lastPole.copy(pole);c.valid=true
  bend.copy(a).addScaledVector(axis,x).addScaledVector(pole,height)
  reach.copy(a).addScaledVector(axis,distance)
  upper.getWorldQuaternion(r0);lower.getWorldQuaternion(r1);wrist.getWorldQuaternion(rest)
  r2.setFromUnitVectors(dir.subVectors(b,a).normalize(),desired.subVectors(bend,a).normalize())
  r0.premultiply(r2)
  r2.setFromUnitVectors(dir.subVectors(end,b).normalize(),desired.subVectors(reach,bend).normalize())
  r1.premultiply(r2)
  upper.quaternion.copy(upper.parent.getWorldQuaternion(r2).invert()).multiply(r0)
  lower.quaternion.copy(r0).invert().multiply(r1)
  wrist.quaternion.copy(r1).invert().multiply(rest)
  upper.updateWorldMatrix(false,true)
  palm.getWorldPosition(c.point)
  c.error=c.target.distanceTo(c.point)
}

export class HandContact{
  constructor(actor){
    this.actor=actor
    this.chains=[chain(actor,'L'),chain(actor,'R')]
    this.forward=new V()
    this.restSeat=new V()
    this.restRoll=new Q()
    this.seated=null
    this.pole=new GripTransition()
    this.modified=false
  }
  restore(){
    this.heronTransfer?.restore()
    if(this.seated){
      this.seated.position.copy(this.restSeat)
      this.seated.quaternion.copy(this.restRoll)
      this.seated=null
    }
    if(!this.modified)return
    for(const c of this.chains)if(c.weight>0){
      c.upper.quaternion.copy(c.start)
      c.lower.quaternion.copy(c.mid)
      c.wrist.quaternion.copy(c.end)
    }
    this.modified=false
  }
  reset(){
    this.restore()
    this.pole.reset()
    for(const c of this.chains){c.weight=0;c.valid=false;c.error=0;if(c.open)c.open.stroke=null}
  }
  // During an inverted catch, the shoulders are still following the old
  // somersault. Measure the new hook in world space before the trailing
  // motion is applied. Solving from the turning elbow instead can reverse
  // the bend axis just as the two forearm directions cross 180 degrees.
  orientCast(){
    for(const c of this.chains){
      const basis=c.hook??={upper:new Q(),lower:new Q(),wrist:new Q()}
      c.upper.getWorldQuaternion(basis.upper)
      basis.lower.copy(c.lower.quaternion)
      basis.wrist.copy(c.wrist.quaternion)
    }
  }
  cable(anchor,gain,two,stroke){
    if(gain<=0)return
    // Solve one shared point inside both arms' reach. Merely aiming the right
    // arm at full extension leaves the other hand well short on a crosswind.
    const [L,R]=this.chains,actor=this.actor
    const left=L.palm,right=R.palm
    L.palm=actor.bone('LGrip')
    R.palm=actor.bone('RGrip')
    // Turn the palms inward as the free hand joins the line. This keeps
    // the lower thumb beside the upper wrist at full extension. Rotate
    // about world up in each forearm's frame before measuring reach.
    const rise=axis.subVectors(anchor,mid.setFromMatrixPosition(actor.bone('Chest').matrixWorld)).normalize().y
    const tuck=.21+.39*curve((rise-.23)/.48)
    for(const c of this.chains){
      c.weight=c===L?two:gain
      if(!c.weight)continue
      c.start.copy(c.upper.quaternion);c.mid.copy(c.lower.quaternion);c.end.copy(c.wrist.quaternion)
      if(stroke.flipping&&stroke.age<stroke.grab&&c.hook){
        c.upper.quaternion.copy(c.upper.parent.getWorldQuaternion(r0).invert()).multiply(c.hook.upper)
        c.lower.quaternion.copy(c.hook.lower)
        c.wrist.quaternion.copy(c.hook.wrist)
      }
      if(two>0){
        axis.set(0,1,0).applyQuaternion(c.lower.getWorldQuaternion(r0).invert())
        c.wrist.quaternion.premultiply(r1.setFromAxisAngle(axis,(c===L?-tuck:.56)*two))
      }
    }
    const l=sphere(L,centerL),r=sphere(R,centerR)
    mid.lerpVectors(centerR,centerL,.5)
    cableLine.subVectors(anchor,mid).normalize()
    stack.copy(cableLine).multiplyScalar(.108)
    stack.x-=this.forward.z*.028;stack.z+=this.forward.x*.028
    centerL.add(stack)
    mid.lerpVectors(centerR,centerL,.44)
    cableLine.subVectors(anchor,mid).normalize()
    // Let the elbows take a bend as the tow eye passes the crown. A pure
    // ray from shoulder to anchor pulls both hands sideways through the
    // ponytail on a tight corner. Keep the hands high in front of the
    // brow while the shoulders and legs sweep through the change of load.
    const forward=this.forward
    const aim=cableLine.dot(forward)
    const high=curve((.91-aim)/1.04)
    const highY=.927+.073*curve(-aim)
    const front=clamp(aim*.45+.19,-.067,.78)
    dir.set(forward.x*front,highY,forward.z*front)
    cableLine.lerp(dir,high).normalize()
    const max=Math.min(reachAlong(mid,cableLine,centerR,r),reachAlong(mid,cableLine,centerL,l))
    R.target.copy(centerR).addScaledVector(dir.subVectors(anchor,centerR).normalize().lerp(cableLine,high).normalize(),r)
    R.target.lerp(mid.addScaledVector(cableLine,max-.003),two)
    L.target.copy(R.target).sub(stack)
    for(const c of this.chains)if(c.weight)collect(c,stroke,this.forward)
    this.modified=true
    L.palm=left;R.palm=right
  }
  shaft(style,dt,live,groundedMaul){
    // Two independent shoulder arcs can make the sliding hand lose the
    // shaft as the guard opens. Preserve the authored twist and finger curl
    // while solving to the same point on the weapon after the pose blend.
    const [L,R]=this.chains,actor=this.actor
    const pose=actor.swapGrip?actor.name:'',f=120*actor.phase
    const {rear,front:seat,weight}=this.pole.sample(pose,f,style,dt,live,groundedMaul)
    if(rear){
      const weapon=actor.sword
      this.restSeat.copy(weapon.position)
      this.restRoll.copy(weapon.quaternion)
      this.seated=weapon
      weapon.position.add(offset.set(0,-rear,0).applyQuaternion(weapon.quaternion))
      weapon.updateWorldMatrix(false,true)
    }
    if(pose==='SilkHeron'&&openGuard(this,plant,f,rear/.5068,seat))return
    if(seat===null||weight===0)return
    const left=L.palm,right=R.palm
    L.palm=actor.bone('LGrip');R.palm=actor.bone('RGrip')
    const shaft=actor.bone('Sword')
    shaft.localToWorld(L.target.set(0,seat-rear,0))
    const l=sphere(L,centerL)+.005
    const excess=L.target.distanceTo(centerL)-l
    if(excess>.025&&weight===1){
      // A fast interrupted thrust can fold the rear hand into its shoulder.
      // Swivel the hilt towards the authored second hand before translating
      // it so both elbows retain a natural bend through that handoff.
      R.weight=1
      R.start.copy(R.upper.quaternion);R.mid.copy(R.lower.quaternion);R.end.copy(R.wrist.quaternion)
      R.wrist.getWorldPosition(mid)
      dir.subVectors(L.target,mid).normalize()
      reach.subVectors(L.point,mid).normalize()
      r0.setFromUnitVectors(dir,reach)
      r1.identity().slerp(r0,curve((excess-.025)/.115))
      R.wrist.getWorldQuaternion(r0).premultiply(r1)
      R.wrist.quaternion.copy(R.lower.getWorldQuaternion(r2).invert()).multiply(r0)
      R.wrist.updateWorldMatrix(false,true)
      shaft.localToWorld(L.target.set(0,seat-rear,0))
    }
    if(weight===1&&L.target.distanceToSquared(centerL)>l*l){
      // On an interrupted thrust the off hand may overreach. Translate the
      // whole grip into the intersection of both arms' reach spheres. First
      // try the closest point on the left sphere, then their common circle.
      const r=sphere(R,centerR)+.005
      stack.subVectors(L.target,R.point)
      centerR.add(stack)
      mid.subVectors(L.target,centerL).setLength(l).add(centerL)
      if(mid.distanceToSquared(centerR)>r*r){
        const d=Math.max(.0001,centerR.distanceTo(centerL))
        cableLine.subVectors(centerR,centerL).multiplyScalar(1/d)
        const along=clamp((d*d+l*l-r*r)/(2*d),-l,l)
        const radius=Math.sqrt(Math.max(0,l*l-along*along))
        mid.subVectors(L.target,centerL)
        mid.addScaledVector(cableLine,-mid.dot(cableLine)).setLength(radius)
        mid.add(centerL).addScaledVector(cableLine,along)
      }
      R.target.subVectors(mid,stack)
      if(!R.weight){
        R.weight=1
        R.start.copy(R.upper.quaternion);R.mid.copy(R.lower.quaternion);R.end.copy(R.wrist.quaternion)
      }
      plant(R,1,this.forward)
      shaft.localToWorld(L.target.set(0,seat-rear,0))
    }
    L.weight=weight
    L.start.copy(L.upper.quaternion);L.mid.copy(L.lower.quaternion);L.end.copy(L.wrist.quaternion)
    plant(L,weight,this.forward)
    L.palm=left;R.palm=right;this.modified=true
  }
  update(g,contact=null){
    const actor=this.actor
    const k=contact||(!actor.keeper&&g?.act?.slide?{pose:'Slide',t:actor.phase,p:g.p,s:g.section}:
      !actor.keeper?g?.traverse:null)
    this.forward.set(0,0,-1).applyQuaternion(actor.root.quaternion)
    for(const c of this.chains){
      const {side}=c
      let weight=k?pinWeight(k.pose,side,k.t):0
      if(k?.pose==='Ledge')weight*=curve((k.age||0)/.136)
      if(!c.palm)weight=0
      c.weight=weight;c.error=0
      if(weight<=0){if(g?.flight?.mode!=='tether')c.valid=false;continue}
      c.target.copy(k.override?.[side]||handPoint(k,side,g.time))
      if(k.pose==='Slide'&&!contact){
        const y=actor.feet.slideFloor?.(c.target.x,c.target.z)
        if(Number.isFinite(y))c.target.y=clamp(y,k.p.y-.244,k.p.y+.236)+.006
        actor.feet.slidePalm?.(c)
      }
      c.start.copy(c.upper.quaternion);c.mid.copy(c.lower.quaternion);c.end.copy(c.wrist.quaternion)
      plant(c,weight,this.forward);this.modified=true
    }
  }
}
