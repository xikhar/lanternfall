import {Vector3 as V,Quaternion as Q} from 'three'
import {clamp,curve} from './route.js'
import {rearWeight,gripMode,stagedGrip,REAR_GRIP} from './hilt.js'
import {rolls} from './hilt-arcs.js'
import {fits} from './hilt-fit.js'
import {clearFreeHand} from './free-hand.js'
import {jianFingers} from './jian-fingers.js'

// All vectors here are in the chest frame. The courier's hands therefore
// agree on one rigid handle even while the pelvis, stride and camera turn.
const v=new V(),d=new V(),axis=new V(),pole=new V(),hinge=new V()
const first=new Q(),second=new Q(),end=new Q(),q=new Q()
const base=new V(),r=new V(),l=new V(),direction=new V(),shift=new V()
const right=new Q(),left=new Q(),blade=new Q()
const palmAxis=new V(),ideal=new V(),ache=new V(),normal=new V()
const ahead=new V(0,0,-1),hint=new V()
const swivel=new Q()
const limit=1e-6
const catchTime=.192
function roll(keys,t,side){
  const last=keys.length/2-1,f=clamp(t)*last,i=Math.min(last-1,Math.floor(f))
  const u=f-i,v=1-u,k=2*i+side
  const a=keys[k],b=keys[k+2]
  const d=i?(b-keys[k-2])*.5:0,e=i+1<last?(keys[k+4]-a)*.5:0
  return (a+(b-a)*curve(u)+u*v*(v*d-u*e))*Math.PI/180
}

// Each key stores millimetres of grip motion, rotation-vector milliradians,
// elbow swivels and shoulder travel. A flat interval stays exactly flat,
// particularly across the frames that own the weapon collision.
const channels=10
function alignment(out,keys,t,prev,carry){
  const last=keys?keys.length/channels-1:0
  const f=clamp(t)*last,i=Math.min(last-1,Math.floor(f)),u=f-i
  for(let k=0;k<channels;k++){
    let value=0
    if(keys){
      const j=i*channels+k,a=keys[j],b=keys[j+channels],s=b-a
      const d=i?a-keys[j-channels]:0
      const e=i+1<last?keys[j+2*channels]-b:0
      const m=s*d>0?2*s*d/(s+d):0,n=s*e>0?2*s*e/(s+e):0
      value=(a+s*curve(u)+u*(1-u)*((1-u)*m-u*n))*.001
    }
    out[k]=value+(prev[k]-value)*carry
  }
}

function hand(row,chest){
  const a=row.elbow.position.length(),b=row.hand.position.length()
  return {...row,a,b,radius:a+b-.006,
    upper:row.elbow.position.clone().normalize(),
    lower:row.hand.position.clone().normalize(),
    ref:chest.clone().invert().multiply(row.first),mid:chest.clone().invert().multiply(row.second)}
}

// Compute a wrist's position and orientation without touching the scene
// hierarchy. The same code also runs in the offline hit-path sampler.
function wrist(h,out,palm){
  end.copy(h.arm.quaternion).multiply(h.elbow.quaternion)
  palm.copy(end).multiply(h.hand.quaternion)
  out.copy(h.elbow.position).applyQuaternion(h.arm.quaternion).add(h.arm.position)
  out.add(v.copy(h.hand.position).applyQuaternion(end))
}
function reach(h,p,radius){
  d.subVectors(p,h.arm.position)
  const length=d.length()
  if(length>radius)d.multiplyScalar(radius/length-1)
  else d.setScalar(0)
}
function commonSeat(R,L){
  shift.setScalar(0)
  // Each wrist has a reachable sphere. Translate the two targets together
  // inside their intersection. Keep blade direction and edge roll intact.
  for(let i=0;i<4;i++){
    reach(L,l,L.radius)
    if(i&&d.lengthSq()<1e-12)break
    l.add(d);r.add(d);shift.add(d)
    reach(R,r,R.radius)
    if(d.lengthSq()<1e-12)break
    l.add(d);r.add(d);shift.add(d)
  }
}
// Find the roll of the supporting fist on the cylindrical grip. The
// angular alignment is measured in the plane normal to the blade. A
// palm locked to the blade's roll would fold back over the forearm as
// the edge turns over between the opening and returning cuts.
function turnPalm(h,pos,palm){
  ideal.subVectors(pos,h.arm.position)
  const n=ideal.length(),bend=curve((.556-n)/.165)
  hint.set(h.outside.x,h.outside.y,0).normalize()
  hint.applyQuaternion(q.setFromUnitVectors(ahead,v.copy(ideal).normalize()))
  ideal.addScaledVector(hint,-(.151+.157*bend))
  ideal.addScaledVector(direction,-ideal.dot(direction))
  palmAxis.copy(h.lever).applyQuaternion(palm)
  palmAxis.addScaledVector(direction,-palmAxis.dot(direction)).normalize()
  const y=direction.dot(normal.crossVectors(palmAxis,ideal)),x=palmAxis.dot(ideal)
  return Math.atan2(y,x)
}
function arm(h,goal,palm,weight,lead){
  axis.subVectors(goal,h.arm.position)
  const dist=clamp(axis.length(),Math.abs(h.a-h.b)+.003,h.a+h.b-.0003)
  axis.normalize()
  const along=(h.a*h.a-h.b*h.b+dist*dist)/(2*dist)
  const depth=Math.sqrt(Math.max(0,h.a*h.a-along*along))
  if(lead){
    // Let the sword hand keep the twist and elbow plane of the attack.
    first.copy(h.arm.quaternion)
    second.copy(first).multiply(h.elbow.quaternion)
    pole.copy(h.upper).applyQuaternion(first)
    pole.addScaledVector(axis,-axis.dot(pole))
    const gain=curve((.29-pole.length())/.29)
    pole.addScaledVector(h.outside,.29*gain)
    pole.normalize().addScaledVector(v.copy(h.lever).applyQuaternion(palm).normalize(),-.64*lead)
  }else{
    first.copy(h.ref);second.copy(h.mid)
    pole.set(h.outside.x,h.outside.y,0).normalize()
    pole.applyQuaternion(q.setFromUnitVectors(ahead,axis))
    pole.addScaledVector(ache,-.61)
  }
  pole.addScaledVector(axis,-axis.dot(pole))
  if(pole.lengthSq()<1e-7)pole.set(0,0,1).addScaledVector(axis,-axis.z)
  if(h.tilt)pole.applyAxisAngle(axis,h.tilt)
  hinge.copy(axis).multiplyScalar(along).add(pole.setLength(depth))
  d.copy(axis).multiplyScalar(dist).sub(hinge).normalize()
  first.premultiply(q.setFromUnitVectors(v.copy(h.upper).applyQuaternion(first),hinge.normalize()))
  second.premultiply(q.setFromUnitVectors(v.copy(h.lower).applyQuaternion(second),d))
  end.copy(second).invert().multiply(palm)
  q.copy(first).invert().multiply(second)
  h.arm.quaternion.slerp(first,weight)
  h.elbow.quaternion.slerp(q,weight)
  h.hand.quaternion.slerp(end,weight)
}
// Keep the palm pivot, not three independent joints, on its path between
// the authored opening and the grip. Follow the moving chest and blade.
const openPalm=new Q(),openWrist=new V(),seatPivot=new V(),freePivot=new V(),alternative=new Q(),midway=new Q()
const openAxis=new V(),normalToPole=new V()
function continuous(a,b,w,prev){
  const dot=a.dot(b)
  if(prev&&Math.abs(dot)<.96){
    const k=dot<0?-1:1
    midway.set(a.x-b.x*k,a.y-b.y*k,a.z-b.z*k,a.w-b.w*k).normalize()
    if(w<.5)alternative.slerpQuaternions(a,midway,w*2)
    else alternative.slerpQuaternions(midway,b,w*2-1)
    a.slerp(b,w)
    if(Math.abs(alternative.dot(prev))>Math.abs(a.dot(prev))+.025)a.copy(alternative)
  }else a.slerp(b,w)
  if(prev)prev.copy(a)
}
function weighted(h,goal,palm,w,catching,prior,longReach){
  if(w>=1-1e-6)return arm(h,goal,palm,1,false)
  if(catching){
    openWrist.copy(catching.wrist)
    openPalm.copy(catching.palm)
  }else wrist(h,openWrist,openPalm)
  freePivot.copy(openWrist).add(v.copy(h.lever).applyQuaternion(openPalm))
  seatPivot.copy(goal).add(v.copy(h.lever).applyQuaternion(palm))
  // Arc around the front instead of through the sternum. Crossings near
  // the front guard always progress from left to right with a raised hand.
  const bow=4*w*(1-w)
  const chord=freePivot.distanceTo(seatPivot)
  freePivot.lerp(seatPivot,w)
  if(catching||longReach){
    const cross=bow*curve((chord-.17)/.56)
    freePivot.x-=.069*cross
    freePivot.y-=.081*cross
    freePivot.z-=.236*cross
  }else{
    freePivot.x-=.043*bow*curve((chord-.156)/.51)
    freePivot.z-=.121*bow*curve((chord-.215)/.56)
  }
  const side=freePivot.x*.84, high=Math.max(0,freePivot.y-.111,-.315-freePivot.y)
  if(side*side+high*high<.0361&&freePivot.z<.137){
    const front=Math.sqrt(.0361-side*side-high*high)
    freePivot.z-=Math.max(0,freePivot.z+front)*curve(bow/.56)
  }
  continuous(openPalm,palm,w,prior?.palm)
  goal.copy(freePivot).sub(v.copy(h.lever).applyQuaternion(openPalm))
  axis.subVectors(goal,h.arm.position)
  const dist=clamp(axis.length(),Math.abs(h.a-h.b)+.003,h.a+h.b-.0003)
  axis.normalize()
  const along=(h.a*h.a-h.b*h.b+dist*dist)/(2*dist)
  const depth=Math.sqrt(Math.max(0,h.a*h.a-along*along))
  if(catching){
    first.copy(catching.upper);second.copy(catching.lower)
  }else{
    first.copy(h.arm.quaternion)
    second.copy(first).multiply(h.elbow.quaternion)
  }
  // Carry the open elbow plane along the wrist arc, then rotate it toward
  // the tucked guard. Interpolating raw vectors can cross the shoulder
  // axis when the arm arrives from behind, abruptly reversing the elbow.
  openAxis.subVectors(openWrist,h.arm.position).normalize()
  pole.copy(h.upper).applyQuaternion(first)
  pole.addScaledVector(openAxis,-openAxis.dot(pole))
  if(pole.lengthSq()<1e-9)pole.copy(h.outside).addScaledVector(openAxis,-openAxis.dot(h.outside))
  pole.normalize().applyQuaternion(q.setFromUnitVectors(openAxis,axis))
  hint.set(h.outside.x,h.outside.y,0).normalize()
  hint.applyQuaternion(q.setFromUnitVectors(ahead,axis))
  hint.addScaledVector(ache,-.61)
  hint.addScaledVector(axis,-axis.dot(hint)).normalize()
  let angle=Math.atan2(axis.dot(normalToPole.crossVectors(pole,hint)),pole.dot(hint))
  if(prior){
    if(prior.angle!=null)angle+=Math.PI*2*Math.round((prior.angle-angle)/(Math.PI*2))
    prior.angle=angle
  }
  pole.applyAxisAngle(axis,angle*w)
  hinge.copy(axis).multiplyScalar(along).add(pole.setLength(depth))
  d.copy(axis).multiplyScalar(dist).sub(hinge).normalize()
  continuous(first,h.ref,w,prior?.upper)
  continuous(second,h.mid,w,prior?.lower)
  first.premultiply(q.setFromUnitVectors(v.copy(h.upper).applyQuaternion(first),hinge.normalize()))
  second.premultiply(q.setFromUnitVectors(v.copy(h.lower).applyQuaternion(second),d))
  h.hand.quaternion.copy(second).invert().multiply(openPalm)
  h.arm.quaternion.copy(first)
  h.elbow.quaternion.copy(q.copy(first).invert().multiply(second))
}

function scaledFinger(rows,amount){
  if(amount<=0)return
  for(const {b,q} of rows)b.quaternion.slerp(q,amount)
}
export class JianGrip{
  constructor(bones,grasp){
    this.sword=bones.get('Sword')
    const [front,rear]=grasp.arms
    this.R=hand(front,grasp.chest);this.L=hand(rear,grasp.chest)
    this.shoulder=new V();this.frontShoulder=new V()
    this.fit=new Float64Array(channels);this.previousFit=new Float64Array(channels)
    this.fingers=grasp.fingers;this.front=grasp.rightFingers
    const cache=[this.sword]
    for(const row of [front,rear])cache.push(row.arm,row.elbow,row.hand)
    for(const {b} of [...this.fingers,...this.front])cache.push(b)
    this.channels=cache.map(b=>({live:b.quaternion,saved:new Q()}))
    this.reset()
  }
  reset(){
    this.restore()
    this.weight=0;this.last=null;this.incoming=0;this.seat=0;this.liveBlend=null
    this.outgoing=this.turn=0;this.leftRoll=this.rightRoll=0;this.sheatheFree=false
    this.fit.fill(0)
  }
  restore(){
    if(this.modified){
      for(const ch of this.channels)ch.live.copy(ch.saved)
      this.L.arm.position.copy(this.shoulder)
      this.R.arm.position.copy(this.frontShoulder)
    }
    this.modified=false
  }
  save(){
    if(this.modified)return
    for(const ch of this.channels)ch.saved.copy(ch.live)
    this.shoulder.copy(this.L.arm.position)
    this.frontShoulder.copy(this.R.arm.position)
    this.modified=true
  }
  solve(name,t,weight,fixed=false,frontRoll=null,rearRoll=null,carry=0,guide=null){
    this.weight=weight;this.seat=0
    if(weight<=limit)return
    const {R,L}=this
    wrist(R,r,right)
    base.copy(this.sword.position).applyQuaternion(right).add(r)
    blade.copy(right).multiply(this.sword.quaternion)
    if(!fixed&&frontRoll==null){
      const keys=fits[name]
      if(keys||carry){
        alignment(this.fit,keys,t,this.previousFit,carry)
        guide=this.fit
      }else this.fit.fill(0)
    }
    if(guide){
      base.addScaledVector(v.fromArray(guide),weight)
      const length=v.fromArray(guide,3).length()
      if(length>limit){
        q.setFromAxisAngle(v.multiplyScalar(1/length),length*weight)
        right.premultiply(q)
        blade.premultiply(q)
      }
      r.copy(base).sub(v.copy(this.sword.position).applyQuaternion(right))
      R.tilt=guide[6]*weight;L.tilt=guide[7]*weight
    }else R.tilt=L.tilt=0
    direction.set(0,1,0).applyQuaternion(blade)
    left.copy(blade).multiply(L.axis)
    l.copy(base).addScaledVector(direction,REAR_GRIP)
    const keys=rolls[name]
    let rot=rearRoll??(keys?roll(keys,t,1):turnPalm(L,l,left))
    let twist=frontRoll??(keys?roll(keys,t,0):0)
    // Keep both gloves on the handle throughout a cut change. Interpolate
    // their rolls about the current blade, never the hands in world space.
    if(carry){
      rot+=(this.startLeft-rot)*carry
      twist+=(this.startRight-twist)*carry
    }
    if(fixed){rot=this.leftRoll;twist=0}
    else {this.leftRoll=rot;this.rightRoll=twist;twist*=weight}
    left.premultiply(swivel.setFromAxisAngle(direction,rot))
    ache.copy(L.lever).applyQuaternion(left).normalize()
    l.sub(v.copy(L.lever).applyQuaternion(left))
    if(twist){
      right.premultiply(swivel.setFromAxisAngle(direction,twist))
      r.copy(base).sub(v.copy(this.sword.position).applyQuaternion(right))
      this.sword.quaternion.copy(right).invert().multiply(blade)
    }
    // Never displace either weapon in an authored two-player bind.
    const staged=stagedGrip(name)&&name!=='PetalStorm'&&t<.88
    if(!fixed&&!staged){
      commonSeat(R,L)
      this.seat=shift.length()*weight
      r.addScaledVector(shift,weight-1)
      l.addScaledVector(shift,weight-1)
      if(guide){
        // A reaching shoulder travels with the upper arm. The two bones
        // retain their lengths and the blade stays on its sampled arc.
        R.arm.position.addScaledVector(v.subVectors(r,R.arm.position).normalize(),guide[8]*weight)
        L.arm.position.addScaledVector(v.subVectors(l,L.arm.position).normalize(),guide[9]*weight)
      }
      arm(R,r,right,1,weight)
    }else if(fixed){
      // A late parry can turn a braced jian across the right shoulder.
      // Roll the supporting shoulder forward as the elbow opens, leaving
      // both arm segment lengths and the contact on the other blade fixed.
      const len=v.subVectors(l,this.shoulder).length()
      const pull=len-L.radius+.006
      const amount=pull>.012?pull-.006:Math.max(0,pull)**2/.024
      L.arm.position.copy(this.shoulder).addScaledVector(v,Math.min(.044,amount)/Math.max(.001,len))
    }
    weighted(L,l,left,weight,this.incoming>0?this.fromFree:null,this.liveBlend,name==='Rush'||name==='WhirlL')
    // Close the last two fingers as the palm seats. They clear the handle
    // first when the supporting arm opens for a turning cut.
    scaledFinger(this.fingers,curve((weight-.32)/.68))
  }
  // bindParry may redirect the upper arm toward a live incoming weapon
  // after the clip has been sampled. The second hand travels with it.
  bind(name,t){
    if(!this.modified||this.weight<.999)return
    this.solve(name,t,1,true)
    this.L.arm.updateWorldMatrix(true,true)
  }
  sample(name,t,g,dt,external){
    const policy=gripMode(name)
    const dodge=name==='Roll'&&g?.wield
    if(!policy&&!dodge||name==='Hurt'&&g&&!g.wield){this.reset();return}
    const drawing=g?.forge
    const drawTime=drawing?clamp(drawing.age/drawing.dur):t
    const take=drawing?.pose||name
    let weight=dodge?1-curve(drawTime/.28):rearWeight(take,drawTime)
    const stepping=name==='Guard'||name==='RunBlade'||name==='WalkBlade'
    const entering=stepping&&!drawing&&this.last==='Draw'
    if(this.last!==take){
      this.sheatheFree=take==='Dismiss'&&!external&&this.last&&this.weight<.5
      this.outgoing=!external&&this.weight>.8&&weight<.05?.124:0
      this.turn=!external&&this.last&&this.weight>.8?.11:0
      this.startLeft=this.leftRoll;this.startRight=this.rightRoll
      this.previousFit.set(this.fit)
      // A player can interrupt a wide one-handed action before its filmed
      // recovery. Finish the short catch inside the input blend. Consecutive
      // two-hand moves do not have a catch, including speed changes.
      // Changes of footwork can occur several times during one catch.
      // A landing followed by an immediate step must finish that same
      // reach, without starting again from a newly sampled open palm.
      const carry=!external&&this.incoming>0&&gripMode(take)==='two'&&gripMode(this.last)==='two'
      if(!carry){
        this.incoming=!this.sheatheFree&&!external&&!entering&&this.last&&weight>.94&&this.weight<.98?catchTime:0
        this.previous=this.weight
      }
      if(!carry&&this.incoming){
        const free=this.fromFree??={wrist:new V(),palm:new Q(),upper:new Q(),lower:new Q()}
        wrist(this.L,free.wrist,free.palm)
        wrist(this.R,r,right)
        // A catch from a nearly full wingspan needs two extra frames.
        // A palm already alongside the pommel can settle sooner.
        const span=r.distanceTo(free.wrist)
        this.catchLength=this.incoming=catchTime+.043*curve((span-.85)/.30)-.068*curve((.51-span)/.32)
        free.upper.copy(this.L.arm.quaternion)
        free.lower.copy(free.upper).multiply(this.L.elbow.quaternion)
      }
      this.last=take
    }
    if(this.sheatheFree)weight=0
    if(this.outgoing>0&&!external){
      this.outgoing=Math.max(0,this.outgoing-dt)
      weight+=(this.previous-weight)*curve(this.outgoing/.124)
    }
    this.turn=external?0:Math.max(0,this.turn-dt)
    if(this.incoming>0&&!external){
      this.incoming=Math.max(0,this.incoming-dt)
      weight+=(this.previous-weight)*curve(this.incoming/this.catchLength)
    }
    this.save()
    const partial=weight>.00001&&weight<.99999
    if(!external&&partial){
      if(!this.liveBlend){
        const p=this.branch??={upper:new Q(),lower:new Q(),palm:new Q()}
        p.angle=null
        p.upper.copy(this.L.arm.quaternion)
        p.lower.copy(p.upper).multiply(this.L.elbow.quaternion)
        p.palm.copy(p.lower).multiply(this.L.hand.quaternion)
        this.liveBlend=p
      }
    }else this.liveBlend=null
    this.solve(take,drawTime,weight,false,null,null,curve(this.turn/.11))
    const front=take==='Draw'?curve((drawTime-.085)/.246):take==='Dismiss'?1-curve((drawTime-.32)/.207):1
    scaledFinger(this.front,front)
    jianFingers(this,take,drawTime,weight)
    clearFreeHand(this,take,drawTime,weight)
    this.L.arm.updateWorldMatrix(true,true)
    this.R.arm.updateWorldMatrix(true,true)
  }
}
