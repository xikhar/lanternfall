import {Vector3,Quaternion,Euler,Matrix4} from 'three'
import {height,motion,clamp,curve,angleDelta,mix,marketPlan,silkLevel} from './route.js'
import {WALL,wallLift} from './parkour.js'
import {track} from './choreography.js'
import {inlayHeight} from './inlay.js'
import pairedSteps from './blade-steps.js'

const V=Vector3,Q=Quaternion
const UP=new V(0,1,0),delta=new V(),aim=new V(),forward=new V(),pole=new V(),v=new V(),cross=new V()
const q0=new Q(),q1=new Q(),q2=new Q(),rot=new Euler(0,0,0,'YXZ'),basis=new Matrix4()
const airy=new Set(['Jump','Leap','LeapL','Fall','FallL','Hop','HopFall','BladeHop','Glide','Swing','Hook','Defeat','Vault','Ledge','Mantle','WallRun','Tumble','Flip','DriftL','DriftR'])
const reachMargin=.0024
// Partial strides in travel.py. The outgoing gait phase is no longer a
// reliable contact clock while the runner is braking or changing lead.
const transitions=new Set(['Start','Stop','TurnL','TurnR','FlipLoad','FlipLand','JumpLoad','JumpLoadL','JumpLand','JumpLandL','HopLoad','HopLand'])

// Short recoveries when circling a target. At a full lateral run, shortening
// the stride keeps the advancing ankle out of the recovering leg's path.
export function strideRate(pose,speed,scale=1,forwardFraction=1){
  const run=pose.startsWith('Run')
  const along=clamp(forwardFraction,-1,1)
  const pace=Math.max(0,speed)/Math.max(.1,scale)
  const front=run?clamp(pace/5.7,.63,1.54):clamp(pace/1.6,.38,2.13)
  const short=run?clamp(.65+pace*.131,.81,1.68):mix(
    clamp(.49+pace*.45,.68,1.77),clamp(1.05+pace*.255,1.1,1.94),1-along*along)
  return mix(front,short,clamp((1-along*along)*.96+curve(-along)*.79))
}

// Extract the rigid part of this boot directly from the skinned GLB. A small set
// of support points suffices for contact against a plane, a ramp, or the round
// crest. Retain the lowest point in each cell, plus heel and toe extrema.
function boot(actor,side,bone){
  const mesh=actor.skins.find(o=>o.userData.assemblyLayer==='Boot'+side)
  const at=mesh.geometry.attributes.position
  const inv=mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)]
  const bindRot=new Q().setFromRotationMatrix(inv).normalize().invert()
  // The outer side of the boot can support a tightly folded slide.
  // Keep those points separately so an upright stride stays cheap.
  const bottom=new Map(),fine=new Map(),points=[],roof=[]
  for(let i=0;i<at.count;i++){
    const p=new V().fromBufferAttribute(at,i).applyMatrix4(mesh.bindMatrix)
    if(p.y>.105)continue
    const high=p.y>.091
    p.applyMatrix4(inv).applyQuaternion(bindRot)
    roof.push(p)
    if(high)continue
    const key=Math.floor(p.x/.012)*100+Math.floor(p.z/.012)
    if(!bottom.has(key)||p.y<bottom.get(key).y)bottom.set(key,p)
    const detail=Math.floor(p.x/.004)*1000+Math.floor(p.z/.004)
    if(!fine.has(detail)||p.y<fine.get(detail).y)fine.set(detail,p)
    points.push(p)
  }
  const probes=new Set(bottom.values())
  for(let pitch=-1.25;pitch<=.51;pitch+=.045){
    const y=Math.cos(pitch),z=-Math.sin(pitch)
    for(let x of [-1.12,-.69,-.47,-.12,0,.12,.47,.69,1.12]){
      let low=Infinity,best
      for(const p of points){
        let d=p.x*x+p.y*y+p.z*z
        if(d<low){best=p;low=d}
      }
      probes.add(best)
    }
  }
  return {roof,bindRot,bindInv:bindRot.clone().invert(),probes:[...probes],detail:[...new Set([...probes,...fine.values()])]}
}

// Thin brass inlay, matching the rings and blades in courts.medallion.
// A boot can rest on a raised petal without tilting the whole step into it.
function inlay(s,u,v){
  if(s.kind==='court')return inlayHeight(s,u,v)
  const z=v-(s.l-8)
  const radius=2.36
  const r=Math.sqrt(u*u+z*z)/radius
  if(r>1||r<.041)return 0
  if(r>=.985||r>=.943&&r<=.949||r>=.326&&r<=.339||r>=.371&&r<=.379)return .012
  const count=8
  const sector=2*Math.PI/count,angle=Math.atan2(z,u)
  const a=Math.abs(angle-Math.round(angle/sector)*sector)
  if(r<.308)return a<.086*Math.min((r-.041)/.189,(.308-r)/.078)?.012:0
  if(r>.884)return a<.031*Math.min((r-.884)/.026,(.94-r)/.03)?.012:0
  const edge=a*2/sector-.69*Math.sin(Math.PI*(r-.376)/.499)
  return edge>=0&&edge<=.043?.012:0
}

// Plant coordinates belong to the support, including the oscillating ferry.
// The roof mesh adds a rolled cap above the collision surface in roofs.js.
export class Surface{
  update(s,t,root,forceSilk=false){
    const d=motion(s,t)
    this.s=s;this.x=s.x+d.x;this.y=s.y+d.y;this.z=s.z+d.z
    this.silk=s.kind==='ship'&&(forceSilk||root.y-this.y>2.6)
    if(s.kind==='ship')this.planks=(s.l-12.3)/Math.max(1,Math.round((s.l-12.3)/4.18))
    this.lane=(root.x-this.x)*s.cos+(root.z-this.z)*s.sin
    const station=(root.x-this.x)*s.sin-(root.z-this.z)*s.cos
    this.leadingSilk=this.silk&&s.landing==='silk'&&station<14.45
    if(this.silk&&!this.leadingSilk)this.stalls=marketPlan(s)
    this.fine=(s.kind==='court'&&Math.abs(station-s.l*.538)<5.48)||
      (s.kind==='belfry'&&Math.abs(station-s.l+8)<3.05)||
      (s.kind==='ship'&&station<s.l-7.37)
  }
  sample(x,z,detail=true,margin=0){
    const s=this.s
    const dx=x-this.x,dz=z-this.z
    let u=s.cos*dx+s.sin*dz,v=clamp(s.sin*dx-s.cos*dz,0,s.l)
    if(s.kind==='split')u=this.lane<0?-Math.abs(u)-.0001:Math.abs(u)
    if(this.silk){
      // Sample a toe hanging over the edge at the fabric seam. A sample
      // just beyond it would return the plank deck over three metres down.
      if(this.leadingSilk){
        u=clamp(u,-5.31999,5.31999)
        v=clamp(v,6.5,14.199)
      }else{
        // A market panel extends just beyond the walking boundary.
        // The outer heel still rests on cloth there.
        u=(this.lane<0?-1:1)*clamp(Math.abs(u),2.341,5.46)
        v=clamp(v,this.stalls.start-.024,this.stalls.end+.032)
      }
    }
    let h=height(s,u,v,this.silk?4:0)
    if(s.kind==='roof'&&Math.abs(u)<.225){
      const r=.225
      h=Math.max(h,height(s,0,v)-.15+Math.sqrt(r*r-u*u))
    }
    if(margin&&s.kind==='roof'&&Math.abs(u)>=.2&&Math.abs(u)<.64){
      // A free boot needs clearance before it reaches the sharp shoulder
      // of a roof cap. Continue its tangent into the approach, then let
      // the actual contact probes take over as the foot bears weight.
      const tangent=height(s,0,v)-.046922-1.94*(Math.abs(u)-.2)
      h+=Math.max(0,tangent-h)*margin
    }
    if(s.kind==='ship'&&!this.silk){
      h+=.014
      if(detail&&v>4.3&&v<s.l-8&&Math.abs(u)<1.71){
        if((v-4.3)%this.planks>=this.planks-.235)h+=.022
        else if(Math.abs(u)>1.54)h+=.014
      }
    }
    if(detail&&(s.kind==='court'||s.kind==='belfry'))h+=inlay(s,u,v)
    return this.y+h
  }
  normal(x,z,out){
    const e=.113
    let dx=(this.sample(x-e,z,false)-this.sample(x+e,z,false))/(2*e)
    let dz=(this.sample(x,z-e,false)-this.sample(x,z+e,false))/(2*e)
    // Limit ankle eversion near the edge of the ridge and on steep gables.
    const max=this.s.kind==='roof'?.45:.66
    const f=Math.min(1,max/(Math.sqrt(dx*dx+dz*dz)||1))
    return out.set(dx*f,1,dz*f).normalize()
  }
}
function leg(actor,side){
  const a=actor.bone(side+'Thigh'),b=actor.bone(side+'Shin'),c=actor.bone(side+'Foot')
  const info=boot(actor,side,c)
  return {side,s:side==='R'?1:-1,a,b,c,...info,
    upper:b.position.length(),lower:c.position.length(),scale:1,
    hip:new V(),knee:new V(),ankle:new V(),target:new V(),
    qa:new Q(),qb:new Q(),qc:new Q(),flat:new Q(),foot:new Q(),
    pole:new V(),pivot:new V(),lock:new V(),goal:new V(),normal:new V(),release:new V(),
    pinned:new V(),materialPoint:new V(),contact:{weight:0,point:new V(),locking:false},lockYaw:0,
    prior:new V(),priorYaw:0,clearance:0,stepHeight:0,entry:new V(),entryFoot:new Q(),
    planted:false,weight:0,gait:false,releaseTime:0,stepTime:0}
}
function unpin(l){
  l.planted=false;l.weight=0
  l.gait=false;l.releaseTime=0;l.stepTime=0;l.stepHeight=0;l.carryHeight=0
  l.contact.weight=0;l.contact.locking=false
}
function worldRotation(out,joint){
  // The four guardians are uniformly scaled. Read only the rotational part
  // of the parent/bone transforms before converting the IK back to locals.
  return out.setFromRotationMatrix(basis.extractRotation(joint.matrixWorld)).normalize()
}
function read(l){
  const {hip,knee,ankle}=l
  hip.setFromMatrixPosition(l.a.matrixWorld)
  knee.setFromMatrixPosition(l.b.matrixWorld)
  ankle.setFromMatrixPosition(l.c.matrixWorld)
  worldRotation(l.qa,l.a)
  worldRotation(l.qb,l.b)
  worldRotation(l.qc,l.c)
  l.flat.copy(l.qc).multiply(l.bindInv)
  rot.setFromQuaternion(l.flat,'YXZ')
  l.pitch=rot.x;l.yaw=rot.y
  l.pole.subVectors(knee,hip)
  aim.subVectors(ankle,hip).normalize()
  l.pole.addScaledVector(aim,-aim.dot(l.pole))
  // Keep the original FK knee bend plane. Near extension it can become
  // numerically ambiguous, so bias toward the character's forward side.
  const bend=l.pole.length()
  v.set(forward.x-forward.z*l.s*.12,0,forward.z+forward.x*l.s*.12)
  v.addScaledVector(aim,-aim.dot(v)).normalize()
  l.pole.normalize().lerp(v,.79*curve((.078-bend/l.scale)/.075))
  l.pole.addScaledVector(aim,-aim.dot(l.pole)).normalize()
}
function rollOffset(l,yaw,out){
  const h=l.h
  const pivot=l.pivot.set(0,-h*.049,h*(l.pitch<0?-.088:.026))
  q0.setFromAxisAngle(UP,yaw)
  q1.setFromAxisAngle(axisX,l.pitch)
  out.copy(pivot).sub(v.copy(pivot).applyQuaternion(q1)).applyQuaternion(q0)
  out.y=0
  return out.multiplyScalar(l.rollWeight)
}
const axisX=new V(1,0,0),axisZ=new V(0,0,1)

// The posts, boards and raised trim on the two wall runs project different
// distances from the course plane. Match the dimensions in spans.handrails.
function wallDepth(s,v,y){
  const [a,b]=s.wall
  if(v<a-.067||v>b+.067)return 0
  const spacing=(b-a)*.25
  const post=Math.abs(v-a-Math.round((v-a)/spacing)*spacing)
  let depth=post<.066?.0735:.037
  if(Math.abs(y-.093)<.047||Math.abs(y-.238)<.047)depth=.079
  if(Math.abs(y-.093)<.01||Math.abs(y-.238)<.01)depth=.089
  if(post<.0775&&(Math.abs(y-.094)<.0485||Math.abs(y-1.692)<.0485))depth=.092
  // The four gold arrows on the first boards sit above the siding.
  // Test each sole point against both sloping bars in its own plane.
  const j=Math.floor((v-a-.151)/.32)
  if(j>=0&&j<4){
    const x=.38+j*.32-(v-a),h=Math.abs(y-.65-j*.077)
    const along=.18*x+.128*h,across=.18*h-.128*x
    if(along>=0&&along<=.048784&&Math.abs(across)<.00243)depth=.104
  }
  return depth
}

function hermite(t,a,b,x,y,dx,dy){
  const h=b-a,u=clamp((t-a)/h)
  return mix(x,y,curve(u))+h*u*(1-u)*((1-u)*dx-u*dy)
}

// Distance of the advancing shoe from the body's centre line. The trailing
// shoe plays the same path in reverse, half a stride later. Its inside edge
// meets the advancing shoe as the lead knee starts to lift. Keeping distinct
// paths for opening and closing avoids crossing shins in a fast strafe.
function opening(p,down,distance){
  const span=distance*down
  const width=.116+.059*curve(span/.49)+.118*curve((span-.432)/.342)
  const open=width+span*.5,closed=width-span*.5
  if(p<=down)return open-distance*p
  const collect=.25+down*.5
  const fast=curve((distance-2.37)/.68)
  const inside=Math.max(.134+.032*fast,closed+.024)
  const mid=Math.max(.249+.027*fast,inside+.116)
  const outside=open+distance*.007
  if(p<collect)return hermite(p,down,collect,closed,inside,-distance,1.13)
  if(p<.5)return hermite(p,collect,.5,inside,mid,1.13,.51)
  if(p<.93)return hermite(p,.5,.93,mid,outside,.51,0)
  return hermite(p,.93,1,outside,open,0,-distance)
}

function stride(l,ik,root,goal,w){
  const run=ik.pose==='Run',scale=l.scale
  const s=l.s,along=ik.facing,lateral=ik.lateral,side=ik.sideways
  const down=ik.stance,p=(1+w-ik.beat)%1,D=ik.distance
  const swing=clamp((p-down)/(1-down))
  const step=curve(ik.age/(run?.127:.164)),warp=ik.warp
  const lead=s*side>0
  const right=-forward.z,back=forward.x
  const x=goal.x-root.x,z=goal.z-root.z
  const ahead=x*forward.x+z*forward.z
  const width=x*right+z*back
  const lateralStep=opening(lead?p:(1+down-p)%1,Math.min(down,.435),D)
  const moveSide=step*lateral*(s*scale*lateralStep-width)
  // A retreat lands on the ball of the foot behind the body. It gathers
  // under the hips on a much lower arc than the sprinting recovery.
  const range=D*down*.5
  const axial=p<=down?range-D*p:
    swing<.12?hermite(swing,0,.12,-range,-range-D*.035,-D*(1-down),0):
    swing<.917?mix(-range-D*.035,range+D*.029,curve((swing-.12)/.797)):
    hermite(swing,.917,1,range+D*.029,range,0,-D*(1-down))
  const projected=mix(ahead*ik.ratio,scale*axial,warp)
  const moveAhead=step*(projected*along+scale*s*.089*lateral-ahead)
  goal.x+=forward.x*moveAhead+right*moveSide
  goal.z+=forward.z*moveAhead+back*moveSide
  if(!run&&ik.routeStep&&swing>0){
    // A walking reversal can leave the loaded toe pointing across the
    // oncoming shoe. Let the free heel arc around it in mid-swing.
    const planted=ik.legs[s<0?1:0]
    const angle=Math.abs(angleDelta(ik.actor.root.rotation.y,planted.priorYaw))
    const arc=s*.082*curve((angle-.198)/.523)*Math.sin(Math.PI*swing)**2
    goal.x+=right*arc;goal.z+=back*arc
  }
  l.outward=s*lateral*.49*step
  if(!warp)return
  const load=curve(p/(down*.42))
  const push=curve((p/down-.39)/.61)
  const rear=curve(-along)
  const strike=mix(-.031,-.29,rear)+(lead?.049:-.051)*lateral
  const release=-.30-(lead?.035:.131)*lateral+.16*rear
  const swingLift=Math.sin(Math.PI*swing)
  const roll=p<=down?strike*(1-load)+release*push:
    mix(release,strike,curve((swing-.215)/.61))-.154*Math.sin(Math.PI*curve(swing/.56))
  const yaw=ik.actor.root.rotation.y-s*(.09+.115*lateral)-side*.24
  rot.setFromQuaternion(l.flat,'YXZ')
  rot.x=l.pitch=mix(l.pitch,roll,warp)
  rot.y=l.yaw=l.yaw+angleDelta(l.yaw,yaw)*warp
  rot.z=mix(rot.z,-side*(lead?.038:.084)*Math.sin(Math.PI*clamp(p/down)),warp)
  l.flat.setFromEuler(rot)
  l.swingHeight=scale*(run?.127:.066)*Math.max(0,swingLift)**1.41*
    (1+.22*Math.cos(Math.PI*swing))*(1-.23*lateral*(lead?1:0))
}

// Rotate rigid links using a law-of-cosines knee, preserving twist from the
// baked FK and solving in world space even when the route bends ninety degrees.
function solve(l,dy){
  const {hip,knee,ankle,target,a,b,c,upper,lower}=l
  hip.y+=dy;knee.y+=dy;ankle.y+=dy
  aim.subVectors(target,hip)
  const d=clamp(aim.length(),Math.abs(upper-lower)+.001,upper+lower-.00015)
  aim.normalize()
  const proj=(upper*upper-lower*lower+d*d)/(2*d)
  const bend=Math.sqrt(Math.max(0,upper*upper-proj*proj))
  // Parallel-transport the bend plane as the desired stride turns. Simply
  // projecting the old plane can flip a knee during a backward recovery.
  q0.setFromUnitVectors(v.subVectors(ankle,hip).normalize(),aim)
  pole.copy(l.pole).applyQuaternion(q0).normalize()
  if(l.outward){
    v.set(-forward.z,0,forward.x)
    const across=aim.dot(v)*d*l.s/l.scale
    pole.addScaledVector(v,l.outward*(.07+.93*curve((.135-across)/.34)))
    pole.addScaledVector(aim,-aim.dot(pole)).normalize()
  }
  cross.copy(hip).addScaledVector(aim,proj).addScaledVector(pole,bend)
  const end=l.goal.copy(hip).addScaledVector(aim,d)
  q0.setFromUnitVectors(delta.subVectors(knee,hip).normalize(),v.subVectors(cross,hip).normalize()).multiply(l.qa)
  q1.setFromUnitVectors(delta.subVectors(ankle,knee).normalize(),v.subVectors(end,cross).normalize()).multiply(l.qb)
  worldRotation(q2,a.parent).invert()
  a.quaternion.copy(q2).multiply(q0)
  b.quaternion.copy(q0).invert().multiply(q1)
  c.quaternion.copy(q1).invert().multiply(l.foot).multiply(l.bindRot)
  l.contact.point.copy(end).add(l.lowest)
}

export class Footwork{
  constructor(actor){
    this.actor=actor
    this.scale=1
    this.hips=actor.bone('Hips')
    this.legs=[leg(actor,'L'),leg(actor,'R')]
    this.answer={plant:null,contacts:{L:this.legs[0].contact,R:this.legs[1].contact}}
    this.surface=new Surface()
    this.prev=new V();this.velocity=new V();this.travel=new V()
    this.channels=[]
    this.slideBank=new Q();this.slideSeat=new V()
    const watch=b=>this.channels.push({b,fk:b.clone(),applied:b.clone()})
    watch(this.hips.position)
    watch(this.hips.quaternion)
    for(let l of this.legs){
      l.h=actor.keeper?1.81:1.73
      l.lowest=new V()
      watch(l.a.quaternion);watch(l.b.quaternion);watch(l.c.quaternion)
    }
    this.reset()
  }
  reset(){
    for(const l of this.legs)unpin(l)
    this.ready=false;this.pose=null;this.lowering=0;this.mount=null;this.mounted=false
    this.slideStop=false;this.skid=null;this.slideLeap=null;this.roller=null
    this.arrival=0;this.advance=0;this.stillCatch=0;this.recovery=0;this.runPhase=0;this.second=false
    this.facing=1;this.sideways=0;this.turn=0;this.pressure=0;this.flipLean=0
    this.beat=.154;this.stance=.175;this.transfer=null
    this.answer.plant=null
  }
  // Three's PropertyMixer can skip identical tracks between frames. In that
  // case recover the exact FK value instead of accumulating last frame's IK.
  restore(){
    if(!this.modified)return
    let changed=false
    for(let ch of this.channels){
      if(ch.b.equals(ch.applied)&&!ch.b.equals(ch.fk)){ch.b.copy(ch.fk);changed=true}
    }
    if(changed)this.hips.updateMatrixWorld(true)
    this.modified=false
  }
  update(g,dt,sample){
    this.restore()
    this.answer.plant=null
    const actor=this.actor,root=actor.root.position
    const {pose,phase,grounded,preview}=sample
    if(this.silkSource&&(g?.section!==this.silkSource||g.time>this.hemAt+.55||
        g.flight||g.jumpMotion||g.dead||preview))this.silkSource=null
    if(pose!=='Fall')this.silkFade=0
    if(!preview&&!actor.keeper&&pose==='Slide'&&g?.act?.slide&&g.section&&!g.dead){
      this.slide(g,phase)
      return this.answer
    }
    // The first awning ends at 14.2 m. A roll can stop 8 cm from
    // that edge, leaving a single frame of Run before the drop.
    if(!preview&&!actor.keeper&&g&&!g.dead){
      if(pose==='Tumble'&&g.traverse?.silk&&phase>.464){
        this.rollStep(g,g.traverse,phase,false)
        return this.answer
      }
      const k=this.roller
      if(k&&k.s===g.section&&!g.traverse&&!g.flight&&!g.jumpMotion){
        const age=g.time-this.hemAt
        const stride=grounded&&(pose==='Run'||pose==='Walk')
        const step=stride&&age<=.011
        const fall=!grounded&&pose==='Fall'
        const near=fall&&g.p.vx*k.s.sin-g.p.vz*k.s.cos<2.85
        if(fall&&!this.dropAt)this.dropAt=g.time-Math.min(dt,.014)
        const leaving=(fall||grounded&&pose==='Run')&&k.end>14.04&&age<=.097
        if(step||leaving||fall&&g.time-this.dropAt<(near?.389:.039)){
          if(this.rollStep(g,k,1,!step,near))return this.answer
        }
        // More cloth ahead. Join the usual gait from the solved feet.
        if(stride&&!this.ready&&age<=.047){this.ready=true;this.pose='Tumble'}
        if(!stride||age>.17)this.roller=null
      }else this.roller=null
    }else this.roller=null
    const brakeSlide=this.skid&&pose==='Idle'&&g?.section===this.support&&this.skid.age>.85*this.skid.dur
    const cast=this.skid&&actor.key?.sliding&&pose.startsWith('JumpLoad')&&g?.section===this.support?g.flight:null
    this.skid=null
    if(!preview&&!actor.keeper&&!grounded&&pose==='Hook'&&g?.flight?.load>0&&
        g.flight.mode==='tether'&&!g.dead){
      // Hook is layered over the same leap pose as Space. Keep the heel,
      // pelvis and toe in their corrected places through that first frame.
      const f=g.flight
      this.descent=0
      this.airStep(g,(f.age-f.load)/track.Leap.duration,true,false,!!f.lead,f)
      return this.answer
    }
    if(!preview&&!actor.keeper&&!grounded&&g?.pair?.jump!=null&&!g.dead&&
        (this.ready||this.takeoff===g.pair)){
      // A last-moment counter can lift the hero during the opponent's
      // strike, before the paired shot hands over to the airborne pose.
      this.releaseAge=this.ready?dt:this.releaseAge+dt
      this.airStep(g,this.releaseAge/.41,true,true,false,g.pair)
      return this.answer
    }
    if(!preview&&!actor.keeper&&!grounded&&g?.section&&!g.dead&&
        (g.jumpMotion?.pose===pose||pose==='BladeHop')&&
        (pose.startsWith('Leap')||pose==='Hop'||pose.startsWith('Fall')||pose==='HopFall'||pose==='BladeHop')){
      const blade=pose==='BladeHop'
      const rising=pose.startsWith('Leap')||pose==='Hop'||blade&&phase<.5
      this.descent=0
      const t=(rising?phase:1-phase)*(blade?2:1)
      this.airStep(g,t,rising,pose.startsWith('Hop')||blade&&rising,pose.endsWith('L'))
      return this.answer
    }
    if(!preview&&pose==='WallRun'&&g?.traverse?.s?.wall&&!g.dead){
      this.wall(g.traverse,g.time)
      return this.answer
    }
    if(!preview&&pose==='Mantle'&&g?.traverse?.s&&!g.dead){
      this.climb(g.traverse,g.time)
      return this.answer
    }
    if(!preview&&pose==='Vault'&&g?.traverse?.s&&!g.dead){
      this.closeVault(g.traverse)
      this.tread(g.traverse,g.time)
      return this.answer
    }
    // A short combat hop or an interrupted plunge can reach the deck
    // before Glide ever plays. Start preparing the bent leg during descent.
    const falling=pose==='Glide'||pose==='Jump'||pose.startsWith('Fall')||pose==='Hurt'||pose==='DriftL'||
      pose==='DriftR'||pose==='Flip'&&phase>.68&&sample.speed>1.1
    if(!preview&&!actor.keeper&&falling&&!grounded&&g?.p?.vy<-.74&&!g.dead&&actor.root.visible){
      this.prepareLanding(g,dt)
      return this.answer
    }
    if(pose!=='Land')this.descent=0
    // An attack with its own height curve keeps the same action while
    // airborne. Finish a toe release over the ascent, without re-pinning.
    const carry=actor.keeper&&!grounded&&this.ready&&this.pose===pose&&!!track[pose]?.air
    if(!g||preview||!grounded&&!carry||airy.has(pose)||!g.section||g.dead||!actor.root.visible){
      this.reset()
      return this.answer
    }
    const s=g.section,surf=this.surface
    const x0=surf.x,z0=surf.z
    surf.update(s,g.time,root)
    const scale=actor.root.scale.x
    if(dt>.13||this.scale!==scale)this.reset()
    if(this.ready&&this.support!==s){
      // Feet can straddle adjacent sections. Keep the old world contacts
      // through a continuous crossing, but discard them on a teleport.
      const dx=x0-surf.x,dz=z0-surf.z
      const step=Math.hypot(this.prev.x+x0-root.x,this.prev.z+z0-root.z)
      if(Math.abs(this.support.id-s.id)===1&&step<.42&&Math.abs(this.lastY-root.y)<.226){
        this.prev.x+=dx;this.prev.z+=dz
        for(const l of this.legs)for(const p of [l.prior,l.lock,l.pinned]){
          p.x+=dx;p.z+=dz
        }
      }else this.reset()
    }
    this.lastY=root.y
    if(this.scale!==scale){
      this.scale=scale
      for(const l of this.legs){
        l.scale=scale
        l.h=(actor.keeper?1.81:1.73)*scale
        l.upper=l.b.position.length()*scale;l.lower=l.c.position.length()*scale
      }
    }
    this.support=s
    forward.set(0,0,-1).applyQuaternion(actor.root.quaternion)
    const relative=delta.set(root.x-surf.x,0,root.z-surf.z)
    if(relative.distanceToSquared(this.prev)>1.63)this.reset()
    // The last left step up onto the ledge is already the first stance
    // of the run. Retain its sole point through the clip boundary.
    if(this.mount===s&&pose==='Run'&&phase>.65&&phase<.83){
      const left=this.legs[0]
      left.planted=true;left.gait=true
      this.mounted=true
    }else if(pose!=='Run')this.mounted=false
    this.mount=null
    const change=this.pose!==pose||this.timed&&phase<this.previousPhase-.12||
      this.cut&&this.cut!==this.actor.key||this.depart&&this.depart!==this.actor.key
    const cutShort=change&&this.previousPhase<.85&&
      (this.pose==='TurnR'||this.pose==='TurnL'||this.pose==='Start'||this.pose==='Stop')
    this.previousPhase=phase
    if(change){
      // The slide keeps gliding through the first running contact. On a
      // full cast, let the tucked boot pass before taking the last step.
      // At the edge, push through the loaded heel or the nearer folded
      // boot. The extended heel may already be past the roof edge.
      this.slideLeap=cast
      if(cast){
        const short=cast.load<.17,right=this.legs[1],h=cast.approach
        const ahead=forward.x*right.entry.x+forward.z*right.entry.z
        this.slideCoast=Math.hypot(h.vx,h.vz)
        // Keep rolling on the same sole while the projected step is
        // within reach. A diagonal cast can start with it already behind.
        const travel=.5*cast.load*(this.slideCoast+h.speed)
        const rolling=short&&right.push&&ahead+.45>travel
        const heel=short?right.push:pose==='JumpLoadL'
        this.pushOff=this.legs[heel?1:0]
        const gather=curve((.285-cast.load)/.141)
        this.pushAt=rolling?0:short?mix(cast.begin,1,.75):.63+.12*gather
        this.drawIn=short?curve((cast.load-.052)/.079):
          s.kind==='roof'?curve((cast.load-.112)/.101)*curve((.328-cast.load)/.069):gather
      }
      // The last slide frame is a running stride. On a neutral release
      // catch it on the forward boot, then bring the trailing foot in.
      this.slideStop=!!brakeSlide
      if(this.slideStop)for(const l of this.legs){
        l.entry.copy(l.goal).sub(root)
        l.entryFoot.copy(l.foot)
      }
      this.rollGait=this.pose==='Tumble'||s===this.silkSource&&g.time>=this.hemAt&&g.time-this.hemAt<.49
      this.exitStep=transitions.has(this.pose)||this.pose==='Land'
      this.relax=pose==='Idle'&&this.routeStep
      // Broad cuts brake on one boot and push away from the other.
      // The footprint spans the bisector of the incoming and new lines.
      const motion=this.actor.key
      this.cut=!!motion&&(pose==='TurnL'||pose==='TurnR')&&motion.pivot>.08?motion:null
      this.passWidth=this.cut?(this.pose==='Start'?.052:s.kind==='roof'?.031:0):0
      this.depart=pose==='Start'&&Math.abs(motion?.delta)>.88?motion:null
      this.afterFlip=this.pose==='FlipLand'
      // When the player lets go before a running recovery finishes, let
      // the raised foot complete its arc into the idle stance.
      this.resuming=this.afterFlip||this.pose==='Land'||this.pose==='HopLand'||
        this.pose?.startsWith('JumpLand')&&pose!=='Run'
      // Releasing or reversing a key can cut a step off high above the
      // floor. Carry its actual shoe position through the new gait.
      // A late restart can catch both shoes already planted at the end
      // of Stop. Retain the support point through the first walking roll.
      this.connect=this.ready&&(pose==='Run'||pose==='Walk')&&
        (!this.exitStep||cutShort||this.pose==='Stop'||this.resuming&&(this.advance<1.4||this.second))
      this.attackEntry=this.ready&&!!track[pose]?.plants&&!transitions.has(pose)&&!pose.endsWith('Guard')&&pose!=='Brace'
      this.enterStep=this.ready&&(pose==='Stop'||pose==='TurnL'||pose==='TurnR')
      this.braceHit=null
      this.shortRunup=false
      if(this.ready&&pose.startsWith('JumpLoad')&&phase>.41){
        // At the lip there may be only a few frames left in the load.
        // Push through the shoe already touching down. An airborne shoe
        // cannot finish the other half of the stride instantaneously.
        const side=pose==='JumpLoadL'?1:0
        const toe=this.legs[side],other=this.legs[1-side]
        this.shortRunup=true
        this.spring=other.clearance+.037<toe.clearance?other:toe
        this.springStart=phase
        const gap=Math.max(this.spring.clearance,this.spring.contact.point.y-root.y)
        this.springAt=phase+.306*curve(gap/.17)
      }
      if(this.ready&&this.gait&&pose==='Hurt'&&this.speed>3.8){
        const [left,right]=this.legs
        const support=left.clearance<right.clearance?left:right
        if(support.clearance<.085*scale)this.braceHit=support
      }
      this.jumpExit=this.pose?.startsWith('JumpLand')&&pose==='Run'
      this.hopPick=null
      if(this.ready&&pose==='HopLoad'&&this.pose!=='Idle'&&this.pose!=='HopLand'){
        // A tap can request a stationary rebound before the running
        // landing is over. Settle the free leg before moving its mate.
        const [l,r]=this.legs
        this.hopPick=l.planted?r:l
      }
      this.gather=pose==='FlipLoad'&&this.ready&&g.move?.speed>.6
      if(this.jumpExit||this.enterStep||this.gather||this.connect||this.attackEntry)for(const l of this.legs){
        l.entry.set(l.goal.x-surf.x-this.prev.x,l.goal.y-root.y,l.goal.z-surf.z-this.prev.z)
        l.entryFoot.copy(l.foot)
        l.join=pose==='Hurt'?.193:clamp(.079+l.clearance*.193,.084,.164)
        if(pose==='BladeLoad'){
          // A sidestep can leave one shoe crossed or fully trailing.
          // Keep the loaded leg down and gather the free shoe into its
          // measured Guard location over the seven-frame crouch.
          const x=l.entry.x-this.velocity.x*.064,z=l.entry.z-this.velocity.z*.064
          const rest=Math.hypot(x,z)
          const grounded=l.planted&&rest<.482&&l.clearance<.04
          const lead=l.s<0?-.161:.209,width=l.s<0?-.182:.155
          l.gatherX=forward.x*lead-forward.z*width
          l.gatherZ=forward.z*lead+forward.x*width
          const step=Math.hypot(l.entry.x-l.gatherX,l.entry.z-l.gatherZ,l.clearance)
          l.strike=grounded?0:clamp(.53+.57*step,.56,.92)
          if(!grounded)l.planted=false
        }
        if(this.enterStep){
          const lead=l.entry.x*forward.x+l.entry.z*forward.z
          const turn=pose==='TurnL'||pose==='TurnR'
          const normal=track[pose].plants[l.side][0][0]
          // A quick reverse can catch the braking boot fully extended
          // behind the runner. Reach over a few more frames in this case.
          const distance=Math.hypot(lead-(turn?.095:.342),l.clearance)
          const extension=turn?.132*curve((distance-.252)/.44):.079*curve((distance-.491)/.41)
          l.strike=normal+(l.s>0?extension:0)
          if(this.cut){
            l.outer=l.s*this.cut.delta<0
            const gap=Math.hypot(lead-(l.outer?.431:-.31),l.clearance)
            l.strike=(l.outer?.17:.203)+.12*curve((gap-.19)/.62)
            l.peel=l.outer?.454:.668
          }
        }
        if(this.gather){
          const m=g.move,n=m.speed
          const lead=(l.entry.x*m.vx+l.entry.z*m.vz)/n
          // An airborne boot has to finish its swing before it can push.
          const holding=l.planted&&lead>n*.071-.314
          const stretch=curve((Math.abs(lead-.061*l.s)-.113)/.473)
          const bend=.215+.247*curve(l.clearance/.249)+.083*curve(-lead/.27)
          l.gatherAt=holding?0:Math.max(bend,.224+.421*stretch)
          l.gatherRun=.66*m.dur
          l.gatherX=m.vx;l.gatherZ=m.vz
        }
      }
      this.replant=null
      if(this.enterStep&&!this.cut&&pose!=='Stop'&&this.pose?.startsWith('Turn')){
        // Redirect a broad loaded stance into a second, shorter cut
        // without picking both feet up. The free heel catches first.
        this.replant=this.legs.find(l=>l.planted&&Math.hypot(l.entry.x,l.entry.z)<.226)
        if(this.replant){
          const other=this.legs[this.replant.s>0?0:1]
          other.strike=.186+.064*curve(other.clearance/.228)
          this.replant.peel=other.strike+.018
        }
      }
      this.check=null
      this.brakeTurn=cutShort&&this.pose.startsWith('Turn')
      if(pose==='Stop'&&this.enterStep&&motion?.brake){
        // run-coast 114, 125 and 133. The nearer boot checks the sprint,
        // the other brakes, then the first steps back into the stance.
        const [a,b]=this.legs
        const lead=l=>l.entry.x*forward.x+l.entry.z*forward.z
        const score=l=>lead(l)-.63*l.clearance
        const foot=this.check=score(a)>score(b)?a:b
        const other=foot===a?b:a
        const ahead=lead(foot)
        // A cut can leave both shoes behind the pelvis. Give the nearer
        // one room to clear the tiles. Close to an edge it also needs a
        // few frames to gather a long reach into a short braking step.
        const behind=curve((.054-ahead)/.305)
        const edge=curve((.413-motion.brake)/.252)*curve((ahead-.068)/.251)
        foot.brakeLift=.009+.082*behind+.022*edge
        foot.strike=.033+.074*curve((.349-ahead)/.39)+.067*curve(foot.clearance/.31)+.072*behind+.067*edge
        if(this.brakeTurn){
          // A half-finished pivot can leave the checking foot across
          // the line of travel. Catch a little later if it has to cross.
          const width=foot.s*(foot.entry.z*forward.x-foot.entry.x*forward.z)
          foot.strike+=.068*curve((.136-width)/.285)
        }
        foot.peel=.246+.62*foot.strike
        foot.checked=false
        other.strike=.301+.054*curve(-lead(other)/.54)
      }
    }
    if(!this.ready||dt<1e-5)this.velocity.copy(forward).multiplyScalar(actor.keeper?0:sample.speed||0)
    else this.velocity.subVectors(relative,this.prev).multiplyScalar(1/dt)
    this.prev.copy(relative)
    const speed=this.velocity.length()
    this.travel.copy(speed>.04?this.velocity:forward).normalize()
    this.speed=speed
    this.gait=pose==='Run'||pose==='Walk'
    this.transition=transitions.has(pose)
    this.plants=track[pose]?.plants
    this.guard=pose.endsWith('Guard')||pose==='Brace'
    this.timed=!!this.plants&&!this.guard
    if(change){
      this.age=0
      this.second=(pose==='FlipLand'||pose==='Land')&&speed>4.36
      if((pose==='Land'&&speed>2.8)||(pose==='FlipLand'&&speed>1.1)){
        this.arrival=clamp(speed*.044,.185,.309)
        this.advance=0
      }else if(pose!=='Run'||this.runPhase||this.pose!=='Land'&&this.pose!=='FlipLand')this.arrival=0
    }else if(this.arrival)this.advance+=speed*dt
    else if(pose==='FlipLand'&&speed>1.1){
      // Late input during compression. Release one boot immediately and
      // push off the other at its current contact, not the airborne target.
      this.arrival=.044;this.advance=0
    }
    const moving=curve((speed-.72)/1.94)
    const power=(pose==='FlipLand'||pose==='Land')&&!change?Math.max(moving,this.recovery-dt/.095):moving
    this.recovery=this.arrival?power*(pose==='Run'?1-curve((phase-.021)/.149):1):0
    if(!this.recovery){this.arrival=0;this.second=false}
    // When there is enough momentum to land on the right foot during
    // compression, resume the run just after that strike. The next step
    // is the left foot. Slower recoveries retain the leading right step.
    this.runPhase=pose==='JumpLand'?.825:pose==='JumpLandL'?.325:this.second&&this.advance>.924?clamp(.314+(this.advance-1.67)*.165,.247,.427):0
    this.pose=pose;this.age+=dt
    this.routeStep=this.ready&&!actor.keeper&&!g.fight&&!g.forge&&s.kind!=='studio'&&
      (pose==='Start'||pose==='Stop'||pose==='TurnR'||pose==='TurnL'||
        this.gait&&!this.jumpExit&&!this.recovery&&!actor.name?.endsWith('Blade'))
    // The running exit has a long trailing leg. A vertical jump instead
    // settles over both feet until the outgoing stride has fully faded.
    if(pose==='Land'){
      // Ease out of the running catch while a released stick slows the
      // runner. Waiting until all motion stops can shorten a leg in one frame.
      this.stillCatch=(1-this.recovery)*Math.max(1-curve((this.age-.034)/.072),1-curve((speed-.53)/1.24))
    }else if(pose==='Idle'&&this.stillCatch){
      this.stillCatch=1-curve((this.age-.097)/.051)
    }else this.stillCatch=0
    for(let ch of this.channels)ch.fk.copy(ch.b)
    this.balance(dt,phase,change)
    // Flow retains the solved leg angles. Fade the seat and bank of
    // the low slide with them, including the pitch of a moving ship.
    const slideWeight=this.slideLeap?1-curve(this.age/.2):0
    if(slideWeight){
      this.hips.position.x+=slideWeight*this.slideSeat.x
      this.hips.position.z+=slideWeight*this.slideSeat.z
      this.hips.quaternion.premultiply(q0.identity().slerp(this.slideBank,slideWeight))
      this.hips.updateMatrixWorld(true)
    }
    for(let l of this.legs)read(l)
    if(g.pair?.pose===pose&&track[pose]?.paired)return this.paired(g.pair)
    if(this.guard)this.chooseStep()
    // Let the boots follow the raised cap. The body passes over the crest
    // smoothly, without copying the abrupt outer lip into the spine.
    this.floor=s.kind==='roof'?.075*curve((.39-Math.abs(surf.lane))/.265):surf.sample(root.x,root.z,false)-root.y
    // Carry wall recovery into the first step on the rounded ridge.
    this.ridgeLand=this.ridge===s&&pose==='Run'&&g.time>=this.ridgeExit?1-curve((g.time-this.ridgeExit)/.105):0
    this.floor*=1-this.ridgeLand
    if(slideWeight)this.floor=mix(this.floor,this.slideSeat.y,slideWeight)
    if(this.slideStop&&this.age<.41){
      // A sliding seat can ride considerably higher on the ridge than
      // the downhill foot. Descend onto it throughout the braking step.
      if(change){
        this.brakeFloor=this.floor;this.brakeTime=.216
        for(const l of this.legs){
          const reach=l.s<0?.081:-.065,width=l.s*.111
          l.brakeX=forward.x*reach-forward.z*width
          l.brakeZ=forward.z*reach+forward.x*width
          if(s.kind==='roof'){
            // Plant on the cap or just beyond it. A toe balanced right
            // on the lip can fall off when the heel rolls down.
            const u=surf.lane+s.cos*l.brakeX+s.sin*l.brakeZ
            const edge=Math.abs(u)
            const adjust=Math.sign(u)*(edge<.32?Math.min(0,.28-edge):Math.max(0,.36-edge))
            l.brakeX+=s.cos*adjust;l.brakeZ+=s.sin*adjust
          }
          const floor=surf.sample(root.x+l.brakeX,root.z+l.brakeZ)
          if(floor-root.y+.055<this.brakeFloor){
            this.brakeFloor=floor-root.y+.055
            this.brakeTime=l.s<0?.142:.216
          }
        }
      }
      this.floor=mix(this.skidLift,this.brakeFloor,curve(this.age/this.brakeTime))+
        (this.floor-this.brakeFloor)*curve((this.age-.234)/.176)
    }
    // The simulation moves a vaulting or leaping opponent up off the deck.
    this.lifted=carry||this.timed&&this.floor<-.002
    if(this.lifted)this.floor=0
    // Convert the deep two-foot landing into a running compression and rebound.
    if(this.recovery&&(pose==='Land'||pose==='FlipLand')){
      this.floor+=.062*curve((this.advance-.62)/.74)*(1-curve((phase-.64)/.36))*this.recovery
    }
    for(let l of this.legs)this.place(l,root,dt,phase,change)
    if(this.descent>0&&this.descent<1&&pose==='Land'){
      // If a nearby deck appeared too late, finish a small catch after
      // contact before taking an anchor in the moving deck's coordinates.
      this.descent=clamp(this.descent+dt/.106)
      const carry=1-curve(this.descent)
      if(carry>0)for(const l of this.legs){
        l.target.lerp(v.copy(l.entry).add(root),carry)
        l.target.y=Math.max(l.minY,l.target.y)
        l.weight*=1-carry;l.contact.weight=l.weight
        l.planted=l.contact.locking=false
      }
    }
    // Keep the pelvis as high as possible while both targets remain reachable.
    let cap=this.floor
    const jump=pose.startsWith('JumpLoad')||pose.startsWith('JumpLand')
    for(const l of this.legs){
      if(l.weight<.01)continue
      const dx=l.target.x-l.hip.x,dz=l.target.z-l.hip.z
      const reserve=jump?.011+.023*(1-curve(phase/.18)):0
      let maxY=l.target.y-l.hip.y+Math.sqrt(Math.max(.09*scale*scale,(l.upper+l.lower-(reachMargin+reserve)*scale)**2-dx*dx-dz*dz))
      if(jump){
        const gap=clamp((this.floor-maxY)/(.15*scale),-1,1)
        // Ease through extension. A hard clamp near a straight knee can
        // rotate the shin by thirty degrees over a single support sample.
        maxY=Math.min(maxY,this.floor)-.0375*scale*(1-Math.abs(gap))**2
      }
      cap=Math.min(cap,mix(this.floor,maxY,l.weight))
    }
    if(s.kind==='roof'&&pose.startsWith('JumpLoad')&&!this.shortRunup&&!this.slideLeap&&phase<.51){
      // Settle into a low foothold before the boot reaches it. The long
      // downhill reach would otherwise drop the pelvis on one sample.
      const l=this.legs[pose==='JumpLoadL'?1:0]
      const depth=l.upper+l.lower-reachMargin
      const reach=Math.max(.388,Math.hypot(l.hip.x-l.target.x,l.hip.z-l.target.z))
      const seat=l.hip.y+this.floor-l.minY-Math.sqrt(Math.max(.09,depth*depth-reach*reach))
      cap=Math.min(cap,this.floor-clamp(seat,0,.138)*curve((phase-.184)/.234))
    }
    const minY=(s.kind==='roof'?-.202:surf.silk?-.186:-.145)*scale
    let required=clamp(cap-this.floor,minY,0)
    if(!this.legs[0].planted&&!this.legs[1].planted){
      // During flight, anticipate the downhill landing gradually. It is fine
      // to leave a swinging shoe clear while the pelvis is still in motion.
      required=Math.max(required,this.lowering-1.76*dt)
    }
    // No delay when the reach limit requires compression. Release over the
    // flight portion of the stride, without adding another vertical oscillator.
    const rise=this.routeStep&&s.kind==='roof'?this.lowering+1.72*dt:0
    this.lowering=Math.min(required,rise,this.lowering*Math.exp(-(pose==='Start'||jump||this.jumpExit?12:25)*dt))
    const dy=this.floor+this.lowering
    this.hips.position.y+=dy/scale
    for(let l of this.legs){
      l.target.y=Math.max(l.minY,l.target.y+this.lowering*(1-l.weight))
      solve(l,dy)
      if(l.impact&&l.planted&&l.goal.distanceToSquared(l.target)<.000001)this.answer.plant=l.side
      l.pinned.set(l.contact.point.x-surf.x,0,l.contact.point.z-surf.z)
      l.clearance=Math.max(0,l.goal.y-l.minY)
      l.prior.copy(l.goal).sub(rollOffset(l,l.priorYaw,delta))
      l.prior.set(l.prior.x-surf.x,0,l.prior.z-surf.z)
      if(l.pivoting&&l.planted)l.lock.copy(l.prior)
    }
    this.hips.updateMatrixWorld(true)
    for(let ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true;this.ready=true
    return this.answer
  }
  // These takes already place the boots in stage space. A normal idle
  // anchor would hold both feet through the next step, forcing the pelvis
  // and the weapons out of the measured bind.
  paired(take){
    const surf=this.surface
    const stage=take.origin&&Number.isFinite(take.c)&&Number.isFinite(take.s)&&Number.isFinite(take.frame)
    const spans=stage&&pairedSteps[this.pose]?.[this.actor.keeper?1:0]
    const f=take.frame
    const phase=take.approach<take.blend?curve(take.approach/take.blend):1
    this.lowering=this.floor=0
    this.lifted=false
    let support=Infinity
    for(const l of this.legs){
      unpin(l)
      l.outward=0
      l.impact=false
      l.rollWeight=1
      l.lockYaw=l.priorYaw=l.yaw
      l.foot.copy(l.flat)
      l.target.copy(l.ankle)
      // In a crossing step the incoming boot takes the weight before the
      // rear heel rises. Retain the filmed pitch and the knee bend plane.
      l.transfer=l.swingHeight=0
      if(spans)for(const row of spans){
        const [hold,start,lift,pass,land,end]=row
        if(f<start)break
        if(f>end)continue
        const back=hold===(l.s>0?1:0)
        const u=clamp(back?(f-pass)/(end-pass):(f-start)/(pass-start))
        const blend=phase*curve((f-start)/Math.max(.01,lift-start))*curve((end-f)/Math.max(.01,end-land))
        const a=back?6:10,b=back?12:8,t=curve(u)
        const arc=Math.sin(t*Math.PI),bow=back?18:16
        const x=(mix(row[a],row[b],t)+row[bow]*arc)*.001
        const z=(mix(row[a+1],row[b+1],t)+row[bow+1]*arc)*.001
        l.target.x=mix(l.ankle.x,take.origin.x+take.c*x-take.s*z,blend)
        l.target.z=mix(l.ankle.z,take.origin.z+take.s*x+take.c*z,blend)
        l.transfer=blend
        l.swingHeight=row[back?15:14]*.001*Math.sin(Math.PI*u)**1.4
        break
      }
      if(spans&&take.pose==='SilkMoth')this.actor.poise.mothStep(take,l,spans)
      // Follow the equipped sole, including a narrow inlay under one toe.
      let floor=-Infinity
      for(const p of surf.fine?l.detail:l.probes){
        v.copy(p).multiplyScalar(l.scale).applyQuaternion(l.foot)
        const y=surf.sample(l.target.x+v.x,l.target.z+v.z)-v.y
        if(y>floor){floor=y;l.lowest.copy(v);l.materialPoint.copy(p)}
      }
      l.minY=floor+.0009
      // The remeshed boots can differ from the authored sole by 5 mm.
      const clearance=Math.max(0,l.ankle.y-l.minY)
      const fade=curve((clearance/l.scale-.0047)/.014)
      l.swingHeight=mix(clearance*fade,l.swingHeight,l.transfer)
      support=Math.min(support,l.swingHeight)
    }
    // Keep the lower sole grounded through a short crossfade, without
    // taking the free foot out of its swing or pinning a deliberate jump.
    if(this.actor.root.position.y>surf.y+.001)support=0
    for(const l of this.legs){
      const lift=l.swingHeight-support*(1-curve((l.swingHeight-support)/.024))
      const w=1-curve(lift/(.018*l.scale))
      l.target.y=l.minY+lift
      l.contact.weight=l.weight=w
      l.contact.locking=l.planted=w>.99
      if(w>0||l.transfer>0||Math.abs(l.target.y-l.ankle.y)>.00001){
        // A hard extension would leave the shoe in the air. Limit its
        // horizontal reach while preserving both link lengths.
        const dx=l.target.x-l.hip.x,dz=l.target.z-l.hip.z
        const d=Math.hypot(dx,dz)
        const reach=Math.sqrt(Math.max(0,(l.upper+l.lower-.0008)**2-(l.target.y-l.hip.y)**2))
        if(d>reach){
          l.target.x=l.hip.x+dx*reach/d
          l.target.z=l.hip.z+dz*reach/d
        }
        if(take.pose==='SilkIron'&&l.s>0&&this.actor.keeper&&f>86&&f<97.3){
          // Settle the rear knee forward under the coat. Turn just the
          // bend plane around the leg, keeping the boot on its support.
          const turn=-.316*curve((f-86)/6.5)*(1-curve((f-93.9)/3.4))
          l.pole.applyAxisAngle(delta.subVectors(l.ankle,l.hip).normalize(),turn)
        }
        solve(l,0)
      }else{
        l.goal.copy(l.ankle)
        l.contact.point.copy(l.ankle).add(l.lowest)
      }
      // Carry the final support into a cancel, guard or running stride.
      l.pinned.set(l.contact.point.x-surf.x,0,l.contact.point.z-surf.z)
      l.clearance=Math.max(0,l.goal.y-l.minY)
      l.prior.copy(l.goal).sub(rollOffset(l,l.priorYaw,delta))
      l.prior.set(l.prior.x-surf.x,0,l.prior.z-surf.z)
      l.lock.copy(l.prior)
    }
    this.hips.updateMatrixWorld(true)
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=this.ready=true
    return this.answer
  }
  airStep(g,t,rising,standing,mirrored,breakaway=null){
    // The authored step shares the toe-off and impact poses with the
    // grounded clips. Carry the deck correction through those boundaries,
    // without ever claiming a planted contact during flight.
    // Carry the last real correction across takeoff. A steep roof can
    // lower the pelvis substantially on the uphill boot before toe-off.
    if(rising&&this.ready&&(breakaway||this.pose?.startsWith('JumpLoad')&&g.jumpMotion)){
      this.slideTakeoff=!!this.slideLeap
      this.takeoff=breakaway||g.jumpMotion
      this.leaveY=this.floor+this.lowering
      for(const l of this.legs){
        l.entry.set(l.goal.x-this.surface.x-this.prev.x,l.goal.y-this.lastY,l.goal.z-this.surface.z-this.prev.z)
        l.entryFoot.copy(l.foot)
      }
    }
    const carry=rising&&this.takeoff&&this.takeoff===(breakaway||g.jumpMotion)?1-curve(t/.222):0
    this.reset()
    let gain=curve(1-t/.256)
    if(!gain)return
    const root=this.actor.root.position,surf=this.surface
    let s=g.section
    surf.update(s,g.time,root)
    let along=s.sin*(root.x-surf.x)-s.cos*(root.z-surf.z)
    if(!rising&&g.next&&along>s.l){
      s=g.next
      surf.update(s,g.time,root)
      along=s.sin*(root.x-surf.x)-s.cos*(root.z-surf.z)
    }
    if(along<-.72||along>s.l+.72||Math.abs(surf.lane)>s.w*.5+.6)return
    // Height above the deck is not proof that there is cloth below us.
    // A planted toe may query the hem, but an airborne boot over the aisle
    // must never sample a canopy three metres away across the gap.
    if(surf.silk&&silkLevel(s,surf.lane,along)==null)surf.silk=false
    const base=surf.y+height(s,surf.lane,along,surf.silk?4:0)
    // A wall below the destination is never a platform to put a foot on.
    if(base-root.y>.135)return
    gain*=1-curve((root.y-base-.12)/1.16)
    if(!gain)return
    const gap=Math.max(0,root.y-base)
    const crest=s.kind==='roof'?.075*curve((.39-Math.abs(surf.lane))/.265):
      clamp(surf.sample(root.x,root.z,false)-base,-.04,.085)
    forward.set(0,0,-1).applyQuaternion(this.actor.root.quaternion)
    for(const ch of this.channels)ch.fk.copy(ch.b)
    let dy=crest*gain
    for(const l of this.legs){
      read(l)
      const contact=standing||(rising!==mirrored?l.s<0:l.s>0)
      // The shin folds under the last part of a travelling fall. Sweep the
      // boot backward so the forefoot is already moving at ground speed
      // when it takes the weight, with the knee well short of lockout.
      const approach=contact&&!standing&&!rising?curve(g.speed/4.2):0
      const pull=.122*approach*gain*clamp(1-t/.27)**2
      const x=l.ankle.x-pull*forward.x,z=l.ankle.z-pull*forward.z
      surf.normal(x,z,l.normal)
      q0.setFromUnitVectors(UP,l.normal)
      l.foot.copy(l.flat).slerp(q0.multiply(l.flat),gain)
      if(carry)l.foot.slerp(l.entryFoot,carry)
      let floor=-Infinity
      for(const p of l.probes){
        v.copy(p).applyQuaternion(l.foot)
        const f=surf.sample(x+v.x,z+v.z)-v.y
        if(f>floor){floor=f;l.lowest.copy(v)}
      }
      floor+=.001
      l.target.set(x,l.ankle.y,z)
      l.minY=floor
      l.outward=0
      if(contact){
        const press=rising?1-curve((l.ankle.y-root.y-.216)/.182):1
        const ankle=mix(l.ankle.y+crest*gain,floor+gap,gain*gain*press)
        l.target.y=Math.max(floor,ankle)
        const span=(l.upper+l.lower-reachMargin-.034*gain*approach)**2-(x-l.hip.x)**2-(z-l.hip.z)**2
        dy=Math.min(dy,l.target.y-l.hip.y+Math.sqrt(Math.max(.09,span)))
      }
    }
    dy=Math.max(-.183,dy)
    if(carry)dy=mix(dy,this.leaveY,carry)
    worldRotation(q0,this.hips.parent).invert()
    this.hips.position.addScaledVector(v.copy(UP).applyQuaternion(q0),dy)
    for(const l of this.legs){
      if(!standing&&(rising!==mirrored?l.s>0:l.s<0))l.target.y+=dy
      // The trailing heel can clear the slope and still hit the higher
      // ridge. Prepare its clearance before touchdown, in the same
      // frame as the receiving boot, without locking either in midair.
      if(!rising&&!standing&&s.kind==='roof'&&(mirrored?l.s>0:l.s<0)){
        const top=l.minY+gap
        l.target.y+=Math.min(.175,Math.max(0,top-l.target.y))*curve(1-t/.216)
      }
      if(carry)l.target.lerp(v.copy(l.entry).add(root),carry)
      // On release the held heel can be several centimetres uphill of
      // the animated ankle. Check clearance at its actual new location.
      if(carry&&this.slideTakeoff&&gap<.1){
        for(const p of l.detail){
          v.copy(p).applyQuaternion(l.foot)
          l.target.y=Math.max(l.target.y,surf.sample(l.target.x+v.x,l.target.z+v.z)-v.y+.001)
        }
      }
      solve(l,dy)
    }
    this.hips.updateMatrixWorld(true)
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  prepareLanding(g,dt){
    // A looping Glide can end on either leg. Predict where the falling root
    // will cross a real deck and bring the receiving boot forward before
    // contact. Never pin in the air or pull the torso down to the floor.
    this.reset()
    const p=g.p,sail=g.flight?.mode==='sail',gravity=sail?15:21.6
    const exited=!sail&&g.section===this.silkSource&&g.time>=this.hemAt
    let eta=.232,support=null,base=0,panel=false,coverage=1
    for(const s of [g.section,g.next]){
      if(!s||!sail&&s!==g.section&&(g.section.exit==='grapple'||g.fight))continue
      for(let t=0;t<=eta+.021;t+=.021){
        const d=motion(s,g.time+t)
        const x=p.x+p.vx*t-s.x-d.x,z=p.z+p.vz*t-s.z-d.z
        const u=x*s.cos+z*s.sin,v=x*s.sin-z*s.cos
        if(v<-.04||v>s.l+.04||Math.abs(u)>s.w*.5)continue
        const y=p.y+t*(p.vy-gravity*.5*t)
        const h=s.y+d.y+height(s,u,v,y-s.y-d.y+(sail?.215:0))
        const when=t-(h-y)/(gravity*t-p.vy)
        if(when<-.021||when>eta||when>t+.021)continue
        // A diagonal exit can just graze a stall awning. Commit to
        // the next plant as the landing point moves onto the fabric.
        panel=exited&&s===g.section&&h-s.y-d.y>2.58&&v>=14.2
        coverage=panel?curve((Math.abs(u)-2.341)/.53):1
        eta=Math.max(0,when);support=s;base=h
        break
      }
    }
    if(!support){
      this.descent=0
      if(!exited||this.silkFade<=dt){this.silkFade=0;return}
      // If the foot misses the corner, ease out of the anticipated
      // landing instead of dropping the solved pose in a single draw.
      this.silkFade-=dt
      const keep=this.silkFade/(this.silkFade+dt)
      for(const ch of this.channels){
        ch.fk.copy(ch.b)
        if(ch.b.isQuaternion)ch.b.slerp(ch.applied,keep)
        else ch.b.lerp(ch.applied,keep)
        ch.applied.copy(ch.b)
      }
      this.hips.updateMatrixWorld(true)
      this.modified=true
      return
    }
    this.silkFade=panel?.132:0
    this.descent=clamp((this.descent||0)+dt/.106)
    const weight=curve((.232-eta)/.214)*curve(this.descent)*coverage
    const speed=sail?clamp(support.sin*p.vx-support.cos*p.vz,0,8.6):Math.hypot(p.vx,p.vz)
    const moving=curve((speed-1.1)/1.74)
    const dirX=sail?support.sin:p.vx/(speed||1),dirZ=sail?-support.cos:p.vz/(speed||1)
    forward.set(0,0,-1).applyQuaternion(this.actor.root.quaternion)
    this.travel.copy(forward).lerp(v.set(dirX,0,dirZ),moving).normalize()
    const direction=Math.atan2(-this.travel.x,-this.travel.z)
    const landing=this.surface
    const root=this.actor.root.position
    const dest=aim.set(p.x+p.vx*eta,base,p.z+p.vz*eta)
    landing.update(support,g.time+eta,dest)
    const dx=dest.x-root.x,dz=dest.z-root.z
    for(let ch of this.channels)ch.fk.copy(ch.b)
    let cap=0
    for(let l of this.legs){
      read(l)
      const left=l.s<0,width=l.s*mix(.164,.129,moving)
      const stride=left?mix(.072,clamp(speed*.044,.185,.309),moving):mix(-.058,-.21,moving)
      const pitch=left?-.11:mix(-.076,-.45,moving)
      const yaw=direction-l.s*.091
      l.pitch=pitch;l.rollWeight=1
      const roll=rollOffset(l,yaw,delta)
      const x=root.x+stride*this.travel.x-width*this.travel.z+roll.x
      const z=root.z+stride*this.travel.z+width*this.travel.x+roll.z
      landing.normal(x+dx,z+dz,l.normal)
      q0.setFromUnitVectors(UP,l.normal)
      q1.setFromEuler(rot.set(pitch,yaw,0,'YXZ'))
      l.foot.copy(l.flat).slerp(q0.multiply(q1),weight)
      let bottom=-Infinity
      for(const point of l.probes){
        v.copy(point).applyQuaternion(l.foot)
        const y=landing.sample(x+dx+v.x,z+dz+v.z)-base-v.y
        if(y>bottom){bottom=y;l.lowest.copy(v)}
      }
      const extra=left?.001:.001+.052*moving
      // A centred ray can miss the ridge under the far edge of the sole.
      // Use the same support map and outline on the final falling frames.
      const y=root.y+clamp(bottom,.025,.5)+extra
      l.target.set(x,y,z).lerp(l.ankle,1-weight)
      l.outward=0
      const a=l.target.x-l.hip.x,b=l.target.z-l.hip.z
      // Keep the knee bent until the stall is within landing range.
      if(panel){
        const reach=l.upper+l.lower-.053*curve((eta-.006)/.093)
        l.target.y=Math.max(l.target.y,l.hip.y-Math.sqrt(Math.max(.09,reach*reach-a*a-b*b)))
      }
      l.entry.copy(l.target).sub(root)
      cap=Math.min(cap,l.target.y-l.hip.y+Math.sqrt(Math.max(.09,(l.upper+l.lower-reachMargin)**2-a*a-b*b)))
    }
    // Anticipate the reach limit while still descending. AirPose banks the
    // whole body, so a world downwards compression is tilted in rig space.
    const drop=clamp(cap,-.145,0)*weight
    worldRotation(q0,this.hips.parent).invert()
    this.hips.position.addScaledVector(v.copy(UP).applyQuaternion(q0),drop)
    for(const l of this.legs)solve(l,drop)
    this.hips.updateMatrixWorld(true)
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  balance(dt,phase,change){
    const gait=this.gait,travel=this.travel,scale=this.scale
    const along=forward.dot(travel)
    const lateral=forward.x*travel.z-forward.z*travel.x
    // Cutting into a rail redirects travel immediately. Let the trailing
    // leg finish more of its swing before widening into a sideways stride.
    const adapt=Math.abs(this.sideways-lateral)>.28?14:23
    const follow=!this.ready||change?1:1-Math.exp(-dt*adapt)
    this.facing=mix(this.facing,along,follow)
    this.sideways=mix(this.sideways,lateral,follow)
    this.lateral=Math.abs(this.sideways)
    const yaw=this.actor.root.rotation.y
    const turn=this.ready&&dt>1e-5?angleDelta(this.lastYaw,yaw)/dt:0
    this.lastYaw=yaw
    this.turn=mix(this.turn,clamp(turn,-10,10),1-Math.exp(-dt*22))
    this.warp=gait?curve(this.age/(this.pose==='Walk'?.154:.121))*curve((.993-this.facing)/.61):0
    if(this.guard){
      // Load the standing leg before the other one steps out. Aim changes
      // and real steps drive this transfer, rather than a metronome.
      const transfer=this.transfer
      const moving=transfer&&transfer.stepTime>0
      const effort=curve((Math.abs(this.turn)-.18)/2.5)
      const desired=moving?-transfer.s*Math.sin(Math.PI*transfer.stepTime/transfer.stepDuration):
        Math.sign(this.turn)*effort*.69
      this.pressure=mix(this.pressure,desired,1-Math.exp(-dt*19))
      const p=this.pressure
      this.hips.position.x+=p*.043
      this.hips.position.z-=p*.031
      this.hips.position.y-=Math.abs(p)*.014
      this.hips.updateMatrixWorld(true)
    }else{this.pressure=0;this.transfer=null}
    if(this.pose==='FlipLand'||this.afterFlip&&this.pose==='Run'){
      // Keep the shoulders ahead of the foot as the crouch releases into
      // a sprint. The clipped landing by itself finishes in an upright idle.
      // A running landing can exit before the source has straightened.
      // Fade the lean actually reached instead of adding a full bow.
      if(this.pose==='FlipLand')this.flipLean=curve((phase-.518)/.42)
      const follow=this.flipLean*(this.pose==='FlipLand'?1:1-curve(this.age/.177))
      const lean=-.255*follow*curve((this.speed-1.68)/3.98)
      this.hips.quaternion.premultiply(q0.setFromAxisAngle(axisX,lean))
      this.hips.updateMatrixWorld(true)
    }
    if(!gait)return
    const run=this.pose==='Run'
    const rate=Math.max(.05,this.actor.active.getEffectiveTimeScale())
    // At a side rail the component into the wall can vanish in one tick.
    // Let the free leg shorten its reach over the next few frames.
    const ratio=clamp(this.speed/scale/(rate*(run?5.7:1.6)),0,1.35)
    const step=5.45*dt
    this.ratio=change?ratio:clamp(ratio,this.ratio-step,this.ratio+step)
    this.distance=(run?3.8:1.6*this.actor.active.getClip().duration)*this.ratio
    this.beat=run?.154:.029
    const side=this.lateral
    this.stance=mix(run?.175:.476,Math.min(run?.175:mix(.546,.427,side),
      (run?.409:mix(.634,.356,side))/Math.max(.1,this.distance)),this.warp)
    if(this.warp>0){
      // Keep a lower guard through the side shuffle. Load the supporting leg
      // before opening the lead foot, then let the trailing boot collect.
      const weight=Math.cos(Math.PI*2*(phase-this.beat-this.stance*.37))
      const side=this.lateral
      const hips=this.hips.position
      hips.x+=this.warp*(weight*(.021+.011*side)+.012*this.sideways)
      hips.y-=this.warp*((run?.032:.024)+.024*side)
      hips.z-=this.warp*(.012+.009*weight)
      // Weight moves first, then the shoulders follow into the cut. Keep
      // enough counter-rotation that the face still tracks the opponent.
      const lead=this.sideways
      const passing=Math.sin(Math.PI*2*(phase-this.beat-.074))
      rot.set(this.warp*(.046*curve(-this.facing)-.023*side),
        this.warp*(-.101*lead+.054*side*passing),
        this.warp*(-.119*lead-.034*weight),'YXZ')
      this.hips.quaternion.premultiply(q0.setFromEuler(rot))
      this.hips.updateMatrixWorld(true)
    }
  }
  chooseStep(){
    const surf=this.surface
    // Select both legs together before solving either side. Otherwise the
    // left foot wins every tie, even when the player has turned right.
    let best=1
    this.transfer=null
    for(const l of this.legs){
      if(l.stepTime>0){this.transfer=l;return}
      if(!l.planted)continue
      const error=Math.hypot(l.ankle.x-surf.x-l.lock.x,l.ankle.z-surf.z-l.lock.z)
      const angle=Math.abs(angleDelta(l.lockYaw,l.yaw))
      const score=Math.max(error/(.122*l.scale),angle/.408)
        +(l.s*this.turn<-.33?.14:0)
      if(score>best){this.transfer=l;best=score}
    }
  }
  // The authored moves start and finish on a plane. Measure the whole
  // boot against the actual moving boards and the rounded roof ridge.
  tread(k,time){
    const {s,t}=k,wall=k.pose==='WallRun'
    if(wall?t>.17&&t<.86:t>.3&&t<.75)return
    const root=this.actor.root.position,surf=this.surface
    surf.update(s,time,root)
    if(wall&&t>.89){this.ridge=s;this.ridgeExit=time}
    // From the far pitch, gather the trailing knee over the crest before
    // pushing out to the wall. Rejoin the root before hand contact.
    const cross=wall&&t<.169?curve((-k.u-.04)/.25):0
    const delay=.027*cross
    const offset=cross?(WALL-.5-k.u)*(curve((t-delay)/(.169-delay))-curve(t/.169)):0
    const crest=cross?surf.y+height(s,0,k.v)+.076:0
    let lift=0
    for(const l of this.legs){
      l.ankle.setFromMatrixPosition(l.c.matrixWorld)
      worldRotation(l.flat,l.c).multiply(l.bindInv)
      let low=Infinity,gap=0
      for(const p of wall?l.roof:l.detail){
        v.copy(p).multiplyScalar(l.scale).applyQuaternion(l.flat).add(l.ankle)
        v.x+=s.cos*offset;v.z+=s.sin*offset
        low=Math.min(low,v.y)
        gap=Math.max(gap,surf.sample(v.x,v.z)-v.y+.001)
      }
      if(cross){
        const at=.032+delay+(l.s<0?.016:0)
        gap=Math.max(gap,(crest-low)*cross*curve(t/at)*(1-curve((t-at)/(.155-at))))
      }
      l.treadRise=gap
      lift=Math.max(lift,gap)
    }
    // Let the hips follow through as the toe rolls off a raised board.
    const age=k===this.treadMotion?t-this.treadAt:1
    const memory=age>=0&&age<.083?this.treadLift*(1-curve(age/.083)):0
    if(lift>=memory){this.treadMotion=k;this.treadAt=t;this.treadLift=lift}
    lift=Math.max(memory,lift)
    if(!lift&&!offset)return
    if(!this.modified)for(const ch of this.channels)ch.fk.copy(ch.b)
    worldRotation(q0,this.hips.parent).invert()
    const tuck=.5*cross*curve((t+.05)/.116)*(1-curve((t-.098)/.06))
    const seat=lift*(1-tuck)
    this.hips.position.add(v.set(s.cos*offset,seat,s.sin*offset).applyQuaternion(q0))
    this.hips.updateMatrixWorld(true)
    if(tuck)for(const l of this.legs){
      if(!l.treadRise)continue
      forward.set(s.sin,0,-s.cos)
      read(l)
      l.outward=0
      l.foot.copy(l.flat)
      l.target.copy(l.ankle)
      l.target.y+=l.treadRise*tuck
      solve(l,0)
      l.a.updateMatrixWorld(true)
    }
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  closeVault(k){
    this.reset()
    const entry=k.bar-k.v
    if(entry>=1.82||k.t>=.42)return
    // Starting again after hitting a rail leaves less space for the knees.
    // Gather over the trailing boot, then join the recorded arc at the
    // palm plant. Do not move the gameplay root or the actual rail target.
    const u=k.t/.42
    const progress=u*(1.52-.52*u)
    const shortage=(1.82-entry)*(1-progress)
    const close=curve((.87-entry)/.58)
    const room=Math.max(0,entry-.15)*progress*.87+.033+.248*close
    // A blocked approach can start only 32 cm from the centre of a 21 cm
    // rail. Bias the gather earlier to let the leading toe clear its face.
    const tight=curve((.46-entry)/.14)
    const delay=curve((k.t+.038*tight)/(.121+.01*tight))*Math.min(room,shortage)+.038*tight*(1-curve(k.t/.085))
    const lift=.053*curve((1.36-entry)/.97)*curve(k.t/.146)*(1-curve((k.t-.214)/.127))
    const {sin,cos}=k.s
    for(const ch of this.channels)ch.fk.copy(ch.b)
    worldRotation(q0,this.hips.parent).invert()
    this.hips.position.add(v.set(-sin*delay,lift,cos*delay).applyQuaternion(q0))
    this.hips.updateMatrixWorld(true)
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  slideFloor(x,z){return this.surface.sample(x,z)}
  // The palm bone sits above a wider row of fingertips. Support the
  // entire pad when it rides the curved edge of a ridge tile.
  slideHandFloor(x,z){
    const surf=this.surface,s=surf.s
    let pad=surf.sample(x,z)+.006
    for(let i=-9;i<=9;i++){
      const u=i*.019
      const relief=surf.sample(x+s.cos*u,z+s.sin*u)-u*this.slideGrade
      pad=Math.max(pad,relief+.005-.00037*i*i-Math.max(0,Math.abs(i)-5)*.048)
    }
    return pad
  }
  slidePalm(c){
    const surf=this.surface,s=surf.s
    if(surf.silk){
      const {target}=c
      target.y=surf.sample(target.x,target.z)+.006
      const center=v.setFromMatrixPosition(c.upper.matrixWorld)
      const dx=target.x-center.x,dz=target.z-center.z
      let score=Infinity
      // A hand spreads over the small fabric ripples while the runner
      // leans up the longitudinal sag between the poles.
      for(let i=0;i<9;i++){
        const f=1-i*.115,x=center.x+dx*f,z=center.z+dz*f
        let y=surf.sample(x,z)+.006
        for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
          const rise=this.slideGrade*j*.067+this.slideSlope*k*.072
          const px=x+s.cos*j*.067+s.sin*k*.072,pz=z+s.sin*j*.067-s.cos*k*.072
          y=Math.max(y,surf.sample(px,pz)-rise)
        }
        const gap=Math.hypot(x-center.x,y-center.y,z-center.z)
        const cost=(dx*dx+dz*dz)*(1-f)**2+Math.max(0,gap-.522)**2*11
        if(cost<score){score=cost;target.set(x,y,z)}
      }
      return
    }
    if(s.kind!=='roof')return
    // On a steep tile, move the bracing hand toward its shoulder until
    // it can brush the roof. Preserve the wrist roll baked from the film.
    const {a,b,c:end,target}=c
    a.setFromMatrixPosition(c.upper.matrixWorld)
    b.setFromMatrixPosition(c.lower.matrixWorld)
    end.setFromMatrixPosition(c.wrist.matrixWorld)
    const origin=v.setFromMatrixPosition(c.palm.matrixWorld).sub(end).add(a)
    const radius=a.distanceTo(b)+b.distanceTo(end)-.003
    const dx=target.x-origin.x,dz=target.z-origin.z
    const edge=s.cos*(origin.x-surf.x)+s.sin*(origin.z-surf.z)
    const offset=s.cos*dx+s.sin*dz,side=surf.lane
    const cap=curve((.54-Math.abs(side-.065))/.49)
    const lateral=mix(offset*.69,-edge-.09,cap)
    const along=(s.sin*dx-s.cos*dz)*(.83-cap*.31)
    let score=Infinity,shift=0,center=0
    // Each cross-section of the arm's reach circle gives an interval
    // along the tiles. Choose the joint bend closest to the authored path.
    for(let i=0;i<78;i++){
      if(i===61)center=shift
      const u=i===0?lateral:i<61?radius*(i-30.5)/29.5:center+(i-69)*.002
      const horizontal=(u-lateral)**2
      if(horizontal>score)continue
      const px=origin.x+s.cos*u,pz=origin.z+s.sin*u
      const h=this.slideHandFloor(px+s.sin*along,pz-s.cos*along)-origin.y
      const remaining=radius*radius-u*u-h*h
      const room=Math.sqrt(Math.max(0,remaining)),w=clamp(along,-room-.022,room+.022)
      const cost=horizontal+(w-along)**2+Math.max(0,-remaining)**2*2.25
      if(cost<score){
        score=cost;shift=u
        target.x=px+s.sin*w;target.z=pz-s.cos*w
        target.y=this.slideHandFloor(target.x,target.z)
        if(!cost)break
      }
    }
  }
  rollStep(g,k,t,clear,near=false){
    const first=this.roller!==k
    if(first){
      this.reset()
      this.roller=k
      this.hemAt=g.time+k.dur-k.age
      this.silkSource=k.s
      this.silkFade=0
      this.dropAt=0
    }
    const root=this.actor.root.position,s=k.s,surf=this.surface
    surf.update(s,g.time,root,true)
    const station=(root.x-surf.x)*s.sin-(root.z-surf.z)*s.cos
    if(clear&&(station>14.74||station<14.1))return false
    forward.set(s.sin,0,-s.cos)
    for(const ch of this.channels)ch.fk.copy(ch.b)
    this.support=s
    this.prev.set(root.x-surf.x,0,root.z-surf.z)
    // Keep sampling this same awning until the trailing toe clears it.
    // Its centre line is above the gap between the lower market stalls.
    surf.leadingSilk=true
    for(const l of this.legs){
      read(l)
      l.outward=0
      if(clear){
        unpin(l)
        // If the player releases forward and strafes along the seam,
        // turn both boots out past the hem as they fall below its height.
        const age=g.time-this.dropAt,roll=near?curve((age-.036)/.075):0
        const lift=.012*curve((station-14.19)/.11)
        l.target.copy(l.ankle)
        l.foot.copy(l.flat)
        let high=0,ahead=0
        for(const p of l.detail){
          v.copy(p).applyQuaternion(l.foot)
          const over=(l.ankle.x-surf.x+v.x)*s.sin-(l.ankle.z-surf.z+v.z)*s.cos-14.2
          let y=surf.sample(l.ankle.x+v.x,l.ankle.z+v.z)-v.y-l.ankle.y
          if(roll&&over<.019){
            const rim=surf.sample(l.ankle.x+v.x-over*s.sin,l.ankle.z+v.z+over*s.cos)-v.y-l.ankle.y
            y=Math.max(y,rim)
            ahead=Math.max(ahead,(.019-over+Math.min(0,rim)*.77)*(1-curve((rim-.267)/.49)))
          }
          high=Math.max(high,y+lift+.001-Math.max(0,over)*1.3)
        }
        l.target.y+=high*(1-curve((roll-.5)/.5))
        l.target.addScaledVector(forward,Math.min(.34,ahead)*roll*(1-curve((age-.3)/.089)))
        if(l.target.distanceToSquared(l.ankle)>1e-10){
          solve(l,0)
          l.a.updateMatrixWorld(true)
        }
        continue
      }
      // Set the right heel while the shoulder is still rising. The left
      // catches the next stride as the right knee drives through.
      const left=l.s<0,strike=left?.826:.684
      const land=curve((t-(left?.714:.464))/(left?.112:.22))
      const off=left?0:curve((t-.826)/.174)
      const stationAt=left?k.end-.208:mix(k.v,k.end,.69)+.276
      const ahead=(l.ankle.x-root.x)*s.sin-(l.ankle.z-root.z)*s.cos
      const target=off?.25:stationAt-station
      l.target.copy(l.ankle).addScaledVector(forward,(target-ahead)*land)
      if(!left)l.target.addScaledVector(delta.set(s.cos,0,s.sin),(.061+.11*curve((k.side||0)/.31))*land*(1-off))
      if(off){
        if(first)l.entry.set(l.ankle.x-surf.x,0,l.ankle.z-surf.z)
        l.target.lerp(v.copy(l.entry).add(delta.set(surf.x,0,surf.z)),1-off)
      }
      const roll=left?curve((t-.863)/.137):curve((t-.703)/.151)
      const pitch=.242-(left?1.11:.758)*roll
      q0.setFromAxisAngle(UP,-s.yaw).multiply(q1.setFromAxisAngle(axisX,pitch))
      l.foot.copy(l.flat).slerp(q0,land)
      const locked=t>=strike&&off===0
      // Pivot on the same bit of leather as weight rolls onto the toes.
      if(l.planted&&locked){
        v.copy(l.materialPoint).applyQuaternion(l.foot)
        l.target.x=l.pinned.x+surf.x-v.x
        l.target.z=l.pinned.z+surf.z-v.z
      }
      let floor=-Infinity
      for(const p of l.detail){
        v.copy(p).applyQuaternion(l.foot)
        const y=surf.sample(l.target.x+v.x,l.target.z+v.z)-v.y
        if(y>floor){floor=y;l.lowest.copy(v);l.materialPoint.copy(p)}
      }
      floor+=.001
      const lift=left?.052*curve((t-.633)/.067)*(1-land):.168*off
      l.target.y=mix(Math.max(l.ankle.y,floor),floor,land)+lift
      l.contact.weight=l.weight=land*(1-off)
      l.contact.locking=l.planted=locked
      solve(l,0)
      l.prior.set(l.goal.x-surf.x,0,l.goal.z-surf.z)
      l.lock.copy(l.prior)
      l.priorYaw=-s.yaw
      l.clearance=lift
      if(!off)l.entry.copy(l.prior)
      l.pinned.set(l.contact.point.x-surf.x,0,l.contact.point.z-surf.z)
      l.a.updateMatrixWorld(true)
    }
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
    return true
  }
  slide(g,t){
    const root=this.actor.root.position,s=g.section,surf=this.surface
    const seatHeight=this.hips.position.y
    this.slideSeat.copy(this.hips.position).negate()
    this.slideBank.copy(this.hips.quaternion).invert()
    const same=this.skid===g.act&&this.support===s
    if(!same){
      const l=this.legs[1]
      forward.set(0,0,-1).applyQuaternion(this.actor.root.quaternion)
      this.kickFrom=this.ready&&this.support===s?
        forward.x*(l.goal.x-surf.x-this.prev.x)+forward.z*(l.goal.z-surf.z-this.prev.z):.32
      this.reset();this.skid=g.act;this.support=s
      for(const l of this.legs)l.push=false
    }
    surf.update(s,g.time,root)
    forward.set(0,0,-1).applyQuaternion(this.actor.root.quaternion)
    const low=curve((t-.072)/.151)*(1-curve((t-.702)/.207))
    // The seat follows a moving deck. Let the spine bank with the slope
    // and sample the actual relief again under each foot. The palm pass
    // follows this solve and reaches the deck independently.
    for(const ch of this.channels)ch.fk.copy(ch.b)
    // AirPose follows longitudinal pitch. Across a roof, also bank
    // the seated pose laterally over the ridge.
    if(s.kind==='roof'){
      const seat=v.setFromMatrixPosition(this.hips.matrixWorld)
      const left=surf.sample(seat.x-.36*s.cos,seat.z-.36*s.sin)
      const right=surf.sample(seat.x+.36*s.cos,seat.z+.36*s.sin)
      const grade=clamp((right-left)/.72,-.88,.88)
      this.slideGrade=grade*low
      pole.set(-grade*s.cos,1,-grade*s.sin).normalize()
      let base=surf.sample(seat.x,seat.z)
      for(let i=-10;i<=10;i++){
        const w=i*.025
        base=Math.max(base,surf.sample(seat.x+s.cos*w,seat.z+s.sin*w)-w*grade)
      }
      const adjust=mix(surf.sample(seat.x,seat.z)-root.y,
        base-root.y+.031+.073*(Math.sqrt(1+grade*grade)-1),low)
      q0.setFromUnitVectors(UP,pole)
      q1.identity().slerp(q0,low)
      worldRotation(q2,this.hips.parent)
      q0.copy(q2).invert().multiply(q1).multiply(q2)
      this.hips.position.y+=adjust
      this.hips.quaternion.premultiply(q0)
      this.hips.updateMatrixWorld(true)
    }else if(surf.silk){
      // Fit the lower silhouette across the width of the fabric, including
      // the short raised seam where the awnings change height.
      const seat=v.setFromMatrixPosition(this.hips.matrixWorld)
      const x=seat.x,z=seat.z
      // A stall can end one step higher than its neighbour. Average
      // several grades to start lifting before the heel reaches that seam.
      let along=0,side=0
      for(let i=-3;i<=3;i++){
        const u=x+s.sin*.106*i,w=z-s.cos*.106*i
        along+=surf.sample(u+s.sin*.58,w-s.cos*.58)-surf.sample(u-s.sin*.32,w+s.cos*.32)
        side+=surf.sample(u+s.cos*.29,w+s.sin*.29)-surf.sample(u-s.cos*.29,w-s.sin*.29)
      }
      const rise=clamp(along/(7*.9),-.72,.8),bank=clamp(side/(7*.58),-.57,.57)
      this.slideGrade=low*bank;this.slideSlope=low*rise
      pole.set(-s.cos*bank-s.sin*rise,1,-s.sin*bank+s.cos*rise).normalize()
      let base=surf.sample(x,z)
      for(let j=-2;j<=2;j++)for(let k=-3;k<=14;k++){
        const u=.115*j,w=.08*k
        const y=surf.sample(x+s.cos*u+s.sin*w,z+s.sin*u-s.cos*w)
        base=Math.max(base,y-u*bank-w*rise-Math.max(0,Math.abs(w-.17)-.33)*.89)
      }
      worldRotation(q2,this.hips.parent)
      q0.setFromUnitVectors(aim.copy(UP).applyQuaternion(q2),pole)
      q1.identity().slerp(q0,low)
      q0.copy(q2).invert().multiply(q1).multiply(q2)
      this.seam=curve((base-root.y-.045)/.24)
      const adjust=(base-root.y+.012+.2*(1/pole.y-1)+.029*curve((rise-.21)/.23))*low
      this.hips.position.add(v.set(0,adjust,0).applyQuaternion(q2.invert()))
      this.hips.quaternion.premultiply(q0)
      this.hips.updateMatrixWorld(true)
    }
    this.skidLift=this.hips.position.y-seatHeight
    const body=this.actor.body
    this.slideSeat.add(v.copy(this.hips.position).applyQuaternion(body.quaternion)).add(body.position)
    this.slideBank.premultiply(this.hips.quaternion).premultiply(body.quaternion)
    // A slowing slide can send an unloaded toe off the edge of the
    // ridge cap and back over it before the next plant. Follow the cap
    // tangent over that arc to avoid a hard drop on both crossings.
    const braking=s.kind==='roof'&&!g.act.spring&&t>.878?curve((3.24-(g.speed??3.52))/1.34):0
    for(const l of this.legs){
      read(l)
      const right=l.s===1
      const weight=right?curve((t-.136)/.061)*(1-curve((t-.877)/.047)):
        curve((t-.148)/.064)*(1-curve((t-.638)/.077))
      l.contact.weight=l.weight=weight
      l.contact.locking=false
      l.outward=0
      l.target.copy(l.ankle)
      l.foot.copy(l.flat)
      if(right&&t<.235&&this.kickFrom<.19){
        // From the other half of the running gait the lead heel starts
        // far behind the body. Use the whole drop to swing it through.
        const launch=Math.min(.179,(g.act.dur||1.1)*.158)
        const elapsed=curve(.68*g.act.age/launch+.32*t/.214)
        const w=curve((.19-this.kickFrom)/.238)*(1-curve((t-.177)/.058))
        const lead=mix(this.kickFrom,.727,elapsed)
        const ahead=forward.x*(l.target.x-root.x)+forward.z*(l.target.z-root.z)
        l.target.addScaledVector(forward,(lead-ahead)*w)
      }
      // Both soles travel with the slide. Only the right boot grips
      // while the runner stands on it, rolling from the heel to the toe.
      const push=right&&t>=.696&&t<.937
      if(push&&l.push){
        v.copy(l.materialPoint).applyQuaternion(l.foot)
        const x=l.pinned.x+surf.x-v.x,z=l.pinned.z+surf.z-v.z
        const gap=Math.hypot(x-l.target.x,z-l.target.z)
        const load=(1-curve((t-.895)/.042))*(1-curve((gap-.159)/.128))
        l.target.x=mix(l.target.x,x,load)
        l.target.z=mix(l.target.z,z,load)
        l.contact.locking=load>.9999
      }
      l.push=push
      const points=s.kind==='roof'||surf.silk?l.roof:surf.fine?l.detail:l.probes
      if(surf.silk&&weight>0){
        const climb=weight*curve((this.slideSlope-.1)/.29)
        if(right&&!push)l.target.lerp(l.hip,.147*climb)
        l.pole.y+=weight*(.3*curve((Math.abs(this.slideSlope)-.11)/.24)+
          (right||surf.leadingSilk?0:.065+.24*this.seam))
        l.pole.addScaledVector(aim,-aim.dot(l.pole)).normalize()
      }
      if(s.kind==='roof'&&!right&&weight>0){
        const turn=curve((.37-Math.abs(surf.lane))/.29)*weight
        l.pole.y+=turn*.199
        l.pole.addScaledVector(aim,-aim.dot(l.pole)).normalize()
      }
      const reach=l.upper+l.lower-.001
      const limit=s.kind==='roof'||surf.silk?6:1
      for(let pass=0;pass<=limit;pass++){
        let floor=-Infinity
        for(const p of points){
          v.copy(p).applyQuaternion(l.foot)
          const y=surf.sample(l.target.x+v.x,l.target.z+v.z,true,braking*(1-weight))-v.y
          if(y>floor){floor=y;l.materialPoint.copy(p);l.lowest.copy(v)}
        }
        floor+=.001
        l.target.y=mix(Math.max(floor,l.ankle.y),floor,weight)
        // The loaded toe must clear the ground before the ankle comes
        // back from its wide lateral brace into the running stride.
        if(right&&t>.895)l.target.y=Math.max(l.target.y,floor+.045*curve((t-.895)/.025))
        // A downhill slide may otherwise ask for more than the length
        // of the extended leg. Let the heel come closer under the knee.
        const dy=l.target.y-l.hip.y
        const dx=l.target.x-l.hip.x,dz=l.target.z-l.hip.z
        const bound=reach*reach-dy*dy
        if(pass===limit||dx*dx+dz*dz<=bound||weight<.6)break
        const ratio=Math.sqrt(Math.max(.012,bound)/(dx*dx+dz*dz))
        l.target.x=l.hip.x+dx*ratio
        l.target.z=l.hip.z+dz*ratio
        l.contact.locking=false
      }
      solve(l,0)
      l.entry.copy(l.goal).sub(root)
      l.pinned.set(l.contact.point.x-surf.x,0,l.contact.point.z-surf.z)
      l.a.updateMatrixWorld(true)
    }
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  climb(k,time){
    this.reset()
    const {s,t}=k
    if(t<.527)return
    // Each boot clears the fascia, takes weight, then pushes off. Register
    // the two steps to the real crest, even when the second deck is moving.
    const surf=this.surface,root=this.actor.root.position
    const edge=k.edge||0
    // The runner is below the cloth as the knee first clears it. Keep
    // sampling the intended upper surface throughout this pull-up.
    surf.update(s,time,root,!!k.silk)
    const roof=s.kind==='roof'
    const crest=roof?curve((.39-Math.abs(surf.lane))/.265):0
    const rise=crest*(.075*curve((t-.671)/.177)-.035*curve((t-.864)/.106))
    forward.set(s.sin,0,-s.cos)
    for(const ch of this.channels)ch.fk.copy(ch.b)
    let balance=rise
    for(const l of this.legs){
      const right=l.s===1
      const arrive=right?curve((t-.527)/.046):curve((t-.643)/.069)
      l.climbing=arrive>0
      if(!arrive)continue
      const load=right?curve((t-.665)/.089)*(1-curve((t-.839)/.088)):
        curve((t-.809)/.082)
      read(l)
      l.outward=0
      const station=edge+(right?.45:1.157)-(roof?.104:0)
      const lane=k.u+l.s*.18
      const x=mix(l.ankle.x,surf.x+s.cos*lane+s.sin*station,load)
      const z=mix(l.ankle.z,surf.z+s.sin*lane-s.cos*station,load)
      surf.normal(x,z,l.normal)
      q0.setFromUnitVectors(UP,l.normal)
      q1.setFromAxisAngle(UP,-s.yaw-l.s*.11)
      l.foot.copy(l.flat).slerp(q0.multiply(q1),load)
      let low=-Infinity
      for(const p of surf.fine?l.detail:l.probes){
        v.copy(p).applyQuaternion(l.foot)
        const u=x+v.x,w=z+v.z
        const along=s.sin*(u-surf.x)-s.cos*(w-surf.z)-edge
        if(along<(roof?-.146:surf.silk&&!surf.leadingSilk?-.034:-.014))continue
        let floor=surf.sample(u,w)
        if(roof&&along<.149){
          const offset=s.cos*(u-surf.x)+s.sin*(w-surf.z)
          floor=Math.max(floor,surf.y+height(s,offset,0)+Math.sqrt(Math.max(0,.145**2-along**2)))
        }
        const y=floor-v.y
        if(y>low){low=y;l.lowest.copy(v);l.materialPoint.copy(p)}
      }
      const y=l.ankle.y+rise
      const heightAtFoot=Number.isFinite(low)?low+(roof?.006:.001):y
      const space=right?0:.041*(1-curve((t-.79)/.085))
      const lift=mix(y,Math.max(y,heightAtFoot+space),arrive)
      l.target.set(x,mix(lift,heightAtFoot,load),z)
      l.contact.weight=load
      if(load>0){
        // The cloth falls away from its front hem. Let the hips descend
        // enough for the leading knee to remain bent on the lower panel.
        const reach=l.upper+l.lower-reachMargin
        const dx=x-l.hip.x,dz=z-l.hip.z
        const top=l.target.y-l.hip.y+Math.sqrt(Math.max(.09,reach*reach-dx*dx-dz*dz))
        balance=Math.min(balance,mix(rise,Math.max(rise-.124,top),load))
      }
    }
    this.hips.position.y+=balance
    for(const l of this.legs){
      if(!l.climbing)continue
      solve(l,balance)
      l.contact.locking=l.contact.weight>.99999&&l.goal.distanceToSquared(l.target)<.000001
      if(l.s<0&&l.contact.locking){
        this.mount=s
        this.prev.set(root.x-surf.x,0,root.z-surf.z)
        l.lock.set(l.goal.x-surf.x,0,l.goal.z-surf.z)
        l.lockYaw=-s.yaw-l.s*.11
        l.pinned.set(l.contact.point.x-surf.x,0,l.contact.point.z-surf.z)
      }
    }
    this.hips.updateMatrixWorld(true)
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  wall(k,clock){
    this.reset()
    this.tread(k,clock)
    const {s,t}=k
    if(t<.08||t>.84)return
    // Do not scale the foot travel with the entire wall length. On long
    // approaches the root moves 12 m per cycle. The leg still only has about
    // 80 cm of useful reach across each of the two right-foot pushes.
    const first=t<.43
    const run=k.end-k.v
    const station=Math.max(s.wall[0]+.135,k.v+run*(first?.232:.615))
    const time=(station-k.v)/run
    const lead=station-mix(k.v,k.end,t)
    const land=Math.max(first?.167:.554,time-.316/run)
    const lift=Math.min(first?.35:.706,time+.316/run)
    // A steep entry needs a higher first foothold. Keep it stationary
    // through the push so the knee can extend without locking straight.
    const pitch=first?Math.max(0,wallLift(k,lift)-wallLift(k,time)-.042):0
    const weight=curve(1+(t-land)/(.071+pitch*.22))*curve(1+(lift-t)/.071)
    const l=this.legs[1]
    l.outward=0
    forward.set(s.sin,0,-s.cos)
    read(l)
    if(!this.modified)for(const ch of this.channels)ch.fk.copy(ch.b)
    q0.setFromAxisAngle(UP,-s.yaw)
    q1.setFromAxisAngle(axisZ,Math.PI*.5)
    l.foot.copy(l.flat).slerp(q0.multiply(q1),weight)
    // Aim into the wall along its local +u direction. Keeping v and y
    // constant prevents skating while the torso rises past the planted leg.
    const x=l.ankle.x-s.x,z=l.ankle.z-s.z
    const v0=s.sin*x-s.cos*z
    const u0=s.cos*x+s.sin*z
    // Blend through a bent-knee approach. An instant hard stop at extension
    // makes the shin snap when the root overtakes the supporting foot.
    const d=Math.abs(lead)
    const reach=d<=.316?lead:Math.sign(lead)*(.316+.057*Math.tanh((d-.316)/.057))
    const stationGoal=mix(v0,station+reach-lead,weight)
    const y=mix(l.ankle.y-s.y,wallLift(k,time)+.334+pitch,weight)
    let maxU=Infinity
    for(const p of l.roof){
      v.copy(p).multiplyScalar(l.scale).applyQuaternion(l.foot)
      const depth=wallDepth(s,stationGoal+s.sin*v.x-s.cos*v.z,y+v.y)
      const limit=WALL-depth-(s.cos*v.x+s.sin*v.z)
      if(limit<maxU){maxU=limit;l.lowest.copy(v)}
    }
    // Clear the raised siding through the recovery swing.
    maxU-=.001+.045*(1-weight)
    const u=Math.min(maxU,mix(u0,maxU,weight))
    if(weight===0&&u===u0)return
    l.target.set(s.x+s.cos*u+s.sin*stationGoal,s.y+y,s.z+s.sin*u-s.cos*stationGoal)
    solve(l,0)
    l.contact.weight=weight
    l.contact.locking=weight>.99999&&l.goal.distanceToSquared(l.target)<.000001
    l.a.updateMatrixWorld(true)
    for(const ch of this.channels)ch.applied.copy(ch.b)
    this.modified=true
  }
  place(l,root,dt,phase,change){
    const surf=this.surface,speed=this.speed,pose=this.pose,gait=this.gait
    const w=(phase+(l.side==='L'?.5:0))%1
    const run=pose==='Run'
    const start=this.beat,finish=start+this.stance,scale=l.scale
    const staticMove=pose==='Roll'||pose==='Blossom'||pose==='Hurt'
    let support=gait?(1+w-start)%1<=this.stance:!staticMove
    let airborne=0,approach=0,release=.105
    const arrival=this.recovery
    const left=l.s<0
    const timed=this.timed
    let spin=false,until=0
    const cut=this.cut,depart=this.depart
    const coast=!!this.check,check=l===this.check
    const first=depart&&l.s*depart.delta>0
    const open=first?.049:.269,catchAt=first?.306:.501
    const away=left?.631:first?.522:.564
    if(change){
      l.broken=0
      // A live run can enter load midway through the swing. Finish the
      // trailing toe only if that shoe was already near the ground.
      if(this.ready&&!this.shortRunup&&pose.startsWith('JumpLoad')&&left===(pose==='JumpLoadL')){
        const span=Math.hypot(l.pinned.x-this.prev.x,l.pinned.z-this.prev.z)
        if(!l.planted||span>.19*scale)l.broken=.12
      }
    }
    const cast=this.slideLeap,driving=cast&&l===this.pushOff
    const quick=cast&&cast.load<.17
    if(timed){
      // The start, pivot and sword takes share the same clock as root
      // displacement. The leading and trailing boots take weight separately.
      let lift=0,land=1
      support=false
      for(const [a,b,pivot] of this.plants[l.side]){
        if(phase<a-1e-6){land=a;break}
        if(phase<=b+1e-6){support=phase>=l.broken;spin=!!pivot;until=b;break}
        lift=b
      }
      // When struck in mid-stride the loaded leg carries the stumble
      // until the other boot has passed it and can catch the body.
      if(this.braceHit===l&&phase<.27){support=phase>=l.broken;until=.27}
      if(cast){
        land=driving?this.pushAt:1
        lift=0;until=1
        support=driving&&phase>=land-1e-6&&phase>=l.broken
      }
      if(this.shortRunup){
        support=l===this.spring&&phase>=this.springAt&&phase>=l.broken
        land=l===this.spring?this.springAt:1
        lift=this.springStart;until=1
      }
      if(this.hopPick){
        const first=l===this.hopPick
        const begin=first?0:.343,finish=first?.318:.678
        support=phase<begin||phase>=finish
        lift=begin;land=finish;until=finish
      }
      if(cut){
        support=phase>=l.strike&&phase<=l.peel&&phase>=l.broken
        lift=phase<l.strike?0:l.peel;land=phase<l.strike?l.strike:1
        until=l.peel;spin=true
      }else if(coast){
        // On a steep cross-slope the short downhill stride must release
        // sooner, while the ankle is still within reach of the pelvis.
        if(check&&l.planted&&this.lowering<-.133&&phase<l.peel)l.peel=phase-1e-6
        support=phase>=l.strike&&(!check||phase<=l.peel||phase>=.642)&&phase>=l.broken
        lift=phase<l.strike?0:l.peel;land=phase<l.strike?l.strike:.642
        until=check&&phase<.642?l.peel:1
      }else if(depart){
        support=(phase<open||phase>=catchAt&&phase<=away)&&phase>=l.broken
        lift=phase<catchAt?open:away;land=phase<catchAt?catchAt:1
        until=phase<open?open:away;spin=true
      }else if(pose==='Start'&&left&&phase>.573){
        // The live runner covers the Blender push distance earlier at a
        // full sprint. Release from the toe before the hip runs past it.
        support=false;lift=.573;land=1
      }
      if(this.lifted)support=false
      if(this.enterStep&&phase<l.strike){support=false;land=l.strike}
      if(this.replant){
        const loaded=l===this.replant
        until=loaded?l.peel:.762
        support=(loaded||phase>=l.strike)&&phase<=until&&phase>=l.broken
        lift=phase<until?0:until;land=phase<until?l.strike:1
        spin=loaded
      }
      if(this.gather&&phase<l.gatherAt){
        support=false;land=l.gatherAt
      }
      if(!support){
        const seconds=(this.actor.key?.dur||track[pose]?.duration||this.actor.active.getClip().duration)
        const span=Math.max(.001,land-lift)
        release=clamp(span*seconds*.51,.019,.099)
        if(this.enterStep&&land===1)release=.097
        if(cut&&land===1)release=.133
        if(this.replant===l)release=.129
        if(depart)release=land===1?.123:span*seconds*.985
        if(check&&lift)release=span*seconds*.981
        if(this.hopPick)release=.16
        // Braking in flight leaves the loaded shoe ahead of the pelvis.
        // Let it travel through the rest of the recovery before the next
        // swing, instead of trying to catch a full running stride at once.
        if(pose.startsWith('JumpLand')&&lift>.39)release+=.102*curve(1-speed/4.76)
        if(this.attackEntry)release=clamp((land-phase)*seconds,.061,.146)
        const t=clamp((phase-lift)/span)
        if(!this.lifted){
          const finish=land<1||!this.transition
          approach=finish?curve((t-.864)/.136):0
          if(surf.s.kind==='roof'&&pose.startsWith('JumpLoad')&&land===.5)approach=curve((t-.665)/.335)
          if(this.shortRunup)approach=l===this.spring?curve(t):0
          if(driving)approach=quick?1:curve((t-.705)/.295)
          airborne=driving&&quick?0:.018*scale*Math.sin(Math.PI*t)**.86
          // The passing heel crosses the deck at sprint speed. Leave
          // clearance until it starts to decelerate into its contact.
          if(pose.startsWith('JumpLand')&&land<1)airborne=Math.max(airborne,.052*curve((land-phase)/.149))
          if(this.hopPick){
            airborne*=2.5;approach=curve(t)
          }
        }
      }
    }else if(pose==='Hurt'){
      support=phase>.165&&speed<.5*scale
      if(!support)airborne=.021*curve(speed/.92)+.006*curve(1-phase/.18)
    }else if(pose==='Blossom'){
      spin=left&&phase>=.113&&phase<=.483&&speed<1.1
      support=spin||phase>(left?.681:.466)
    }
    if(this.guard&&l.planted&&this.transfer&&this.transfer!==l&&Math.abs(this.turn)>.36){
      // Pivot through the loaded forefoot while the free leg reorients.
      spin=true
      rot.setFromQuaternion(l.flat,'YXZ')
      rot.x=l.pitch-=.117*curve(Math.abs(this.turn)/2.7)*Math.abs(this.pressure)
      l.flat.setFromEuler(rot)
    }
    l.pivoting=spin
    l.outward=0
    l.swingHeight=0
    const aligned=w>.81?w-1:w
    const previousRoll=l.rollWeight
    l.rollWeight=gait?curve(1+(aligned-start)/.12)*curve(1-(aligned-finish)/(run?.135:.17)):1
    if(cut||depart){
      const end=cut?l.peel:away
      const step=clamp((phase-open)/(catchAt-open))
      const swing=depart?Math.sin(Math.PI*step):0
      const fade=curve((phase-(cut?0:open))/(cut?.152:.143))*(1-curve((phase-end)/.204))
      const yaw=this.actor.root.rotation.y-l.s*(cut?.38*cut.pivot:.187)
      const pitch=-.46*curve((phase-end+.14)/.165)-.171*swing
      rot.setFromQuaternion(l.flat,'YXZ')
      rot.x=l.pitch=mix(l.pitch,pitch,fade)
      rot.y=l.yaw=l.yaw+angleDelta(l.yaw,yaw)*fade
      rot.z*=1-fade
      l.flat.setFromEuler(rot)
      if(depart&&phase<catchAt)airborne=(surf.s.kind==='roof'?.107:.081)*swing**1.26*scale
      l.outward=l.s*.45*fade
    }
    if(coast){
      const lift=check?curve((phase-l.peel+.045)/.112)*(1-curve((phase-l.peel-.118)/.182)):0
      const settle=curve(phase/l.strike)
      const pitch=(check?.038:.117)*(1-curve((phase-l.strike)/.117))-.572*lift
      rot.setFromQuaternion(l.flat,'YXZ')
      rot.x=l.pitch=mix(l.pitch,pitch,settle)
      rot.y=l.yaw=l.yaw+angleDelta(l.yaw,this.actor.root.rotation.y-l.s*.102)*settle
      rot.z*=1-settle
      l.flat.setFromEuler(rot)
    }
    if(this.replant){
      const loaded=this.replant===l
      const heel=curve(phase/.174)*(1-curve((phase-.362)/.298))
      const lift=loaded?curve((phase-l.peel+.076)/.161):0
      rot.setFromQuaternion(l.flat,'YXZ')
      rot.x=l.pitch=mix(l.pitch,.038-.59*lift,heel)
      l.flat.setFromEuler(rot)
      l.outward=l.s*.59*heel
    }
    if(this.routeStep&&pose==='Walk'){
      const heel=curve((aligned+.109)/.082)*(1-curve((aligned-.01)/.095))
      const reach=.094*heel*curve(this.age/.158)*curve(speed/1.31)*(1-this.warp)
      rot.setFromQuaternion(l.flat,'YXZ')
      rot.x=l.pitch+=reach
      l.flat.setFromEuler(rot)
    }
    if(arrival)l.rollWeight=mix(l.rollWeight,1,arrival)
    if(this.stillCatch){
      q0.setFromEuler(rot.set(left?-.11:-.076,this.actor.root.rotation.y-l.s*.091,0,'YXZ'))
      l.flat.slerp(q0,this.stillCatch)
      rot.setFromQuaternion(l.flat,'YXZ')
      l.pitch=rot.x;l.yaw=rot.y
    }
    const push=curve((this.advance-this.arrival-.028)/.63)
    if(arrival){
      // During a moving landing the left leg takes the body weight and
      // rolls out over its toe. The right leg reaches for the first Run key.
      let tilt=left?mix(-.11,-1.10,push):mix(-.45,.04,curve((this.advance-.37)/1.36))
      if(this.second&&!left)tilt=-.45+.513*curve(this.advance/.924)-.936*curve((this.advance-1.22)/.52)
      if(run)tilt=left?-1.10-.13*Math.sin(phase*9):
        .04*(1-curve((phase-.096)/.08))-.456*curve((phase-.226)/.104)
      rot.setFromQuaternion(l.flat,'YXZ')
      rot.x=l.pitch=mix(l.pitch,tilt,arrival)
      l.flat.setFromEuler(rot)
    }
    // Separate the horizontal roll around the ball or heel from the step's
    // progression. Keep the pivot in place as the heel lifts at toe-off.
    // A stop can interrupt either half of a run. Blend from the actual
    // departing shoe and angle so the free leg need not cross the entire
    // stride during the short arm and torso fade.
    const brake=pose==='Stop'
    const strike=this.enterStep?l.strike:0
    // A downhill step may need more frames to reach the tiles than
    // the authored plant. Keep targeting that footprint until toe-off.
    const entry=!!strike&&(coast?(!check||phase<=l.peel):phase<=strike+.083||support)
    const connect=this.connect?1-curve(this.age/(run?.095:.141)):this.attackEntry?1-curve(this.age/l.join):0
    const enter=connect||(this.gather&&l.gatherAt?1-curve(phase/l.gatherAt):
      this.enterStep?1-curve(phase/strike):0)
    if(enter){
      l.flat.slerp(l.entryFoot,enter)
      rot.setFromQuaternion(l.flat,'YXZ')
      l.pitch=rot.x;l.yaw=rot.y
    }
    const offset=rollOffset(l,l.yaw,delta)
    const previousY=l.goal.y
    const goal=l.goal.copy(l.ankle).sub(offset)
    goal.y=0
    const skid=this.slideStop&&this.age<.34
    const settle=skid?curve(this.age/(left?.121:.236)):1
    if(skid){
      goal.x=root.x+mix(l.entry.x,l.brakeX,settle)-offset.x
      goal.z=root.z+mix(l.entry.z,l.brakeZ,settle)-offset.z
      support=settle===1
    }
    if(driving&&this.pushAt&&!l.planted){
      if(quick){
        // A last-instant cast does not have time for another step.
        // Integrate the slowing skid until the sole grips the surface.
        const coast=.75*cast.load,t=clamp(cast.age/coast)
        const drift=this.slideCoast*coast*t*t*t*(1-.5*t)
        goal.x=root.x+l.entry.x-this.travel.x*drift-offset.x
        goal.z=root.z+l.entry.z-this.travel.z*drift-offset.z
        if(left&&surf.s.kind==='roof'){
          // Pull the tucked boot up the slope as the hips clear the crest.
          const shift=this.drawIn*curve(t)*Math.max(0,l.entry.x*forward.z-l.entry.z*forward.x-.128)
          goal.x-=forward.z*shift;goal.z+=forward.x*shift
        }
      }else{
        // Place the ankle for the travel remaining over the toe. Allow
        // for the heel roll and keep the folded leg clear of the ridge.
        const remain=speed*(cast.load-cast.age)
        const x=l.ankle.x-root.x,z=l.ankle.z-root.z
        const ahead=x*forward.x+z*forward.z
        const reach=clamp(Math.min(remain-.445,.426)-ahead,0,.173)
        goal.addScaledVector(forward,reach*curve((phase-this.pushAt+.196)/.196))
        const wide=l.s*(z*forward.x-x*forward.z)
        const gather=this.drawIn*curve(this.age/.129)*l.s*Math.max(0,wide-.186)
        goal.x+=forward.z*gather;goal.z-=forward.x*gather
      }
    }
    if(this.gather&&l.gatherAt){
      const u=clamp(phase/.66)
      const remain=l.gatherRun*(.5-u+u*u*u*(1-.5*u))
      const lead=left?-.061:.064,width=.119*l.s
      goal.x=root.x+forward.x*lead-forward.z*width+l.gatherX*remain-offset.x
      goal.z=root.z+forward.z*lead+forward.x*width+l.gatherZ*remain-offset.z
    }
    if(entry){
      // If the cut starts halfway through the opposite stride, approaching a
      // still-blending FK target compresses the step into the last two frames.
      // Lead the first contact with the brake distance or the inside edge.
      const m=this.actor.key
      const total=.85*(m?.brake||1)
      const u=clamp(strike/total)
      const speed=Math.hypot(m?.vx||0,m?.vz||0)
      const leftToGo=speed*(m?.dur||.39)*total*(.5-u+u*u*u*(1-.5*u))
      const lead=coast?clamp(leftToGo+(check?-.109:.092),.074,check?.294:.376):
        brake?clamp(leftToGo+(left?-.084:.071),-.092,.392):left?.135:.095
      const catchWide=coast&&check&&this.brakeTurn
      const checkSpan=surf.s.kind==='roof'?.242:.346
      // On a cut short of 180 degrees, momentum can carry the second
      // foot back across the braking shoe. Offset that crossing only.
      const cross=coast&&this.brakeTurn&&!check&&speed>.3?
        .127*Math.max(0,l.s*(m.vx*forward.z-m.vz*forward.x)/speed):0
      const width=l.s*(catchWide?checkSpan:brake?.103+cross:this.replant?.266:.146)
      goal.x=root.x+forward.x*lead-forward.z*width-offset.x
      goal.z=root.z+forward.z*lead+forward.x*width-offset.z
      if(coast&&speed>.3){
        // Let the braking shoe receive the incoming velocity, including
        // a side step on the roof or a cancelled change of direction.
        goal.x+=.87*lead*(m.vx/speed-forward.x)
        goal.z+=.87*lead*(m.vz/speed-forward.z)
      }
      if(cut){
        const axis=cut.face+cut.delta*.5
        const span=l.s*mix(.18,l.outer?.399:.316,cut.pivot)
        goal.x=root.x+Math.cos(axis)*span+.018*Math.sin(axis)-offset.x
        goal.z=root.z+Math.sin(axis)*span-.018*Math.cos(axis)-offset.z
      }
    }
    if(cut&&l.outer&&phase>l.peel){
      // The free boot passes behind the loaded one, then makes room
      // for the new lead as the direction of travel reverses.
      const arc=curve((phase-l.peel)/.174)*(1-curve((phase-.706)/.191))
      const step=l.s*.296*arc*cut.pivot
      const heading=cut.face+cut.delta
      goal.x+=Math.cos(heading)*step
      goal.z+=Math.sin(heading)*step
    }
    if(this.replant===l&&phase>l.peel){
      // Clear the supporting boot in depth, then uncross before the
      // pelvis comes around. The old lock supplies the take-off point.
      const arc=1-curve((phase-.432)/.292)
      const width=l.s*.212
      goal.x=mix(goal.x,root.x-forward.x*.264-forward.z*width-offset.x,arc)
      goal.z=mix(goal.z,root.z-forward.z*.264+forward.x*width-offset.z,arc)
    }
    if(check&&phase>l.peel){
      if(!l.checked&&!l.planted){
        // The cap may have kept this foot aloft through the entire
        // check step. Carry that position into the final recovery.
        l.lock.copy(l.prior);l.lockYaw=l.priorYaw
        l.releaseTime=l.releaseLength=release
        l.carryHeight=l.clearance;l.followRelease=true
      }
      l.checked=true
      const width=l.s*.112
      goal.x=root.x-forward.x*.094-forward.z*width-offset.x
      goal.z=root.z-forward.z*.094+forward.x*width-offset.z
    }
    if(enter&&!connect){
      // Follow the outgoing contact through the first instant of braking.
      const ahead=l.entry.x*forward.x+l.entry.z*forward.z
      const drag=entry&&(coast?check:left||cut)?Math.min(Math.max(0,ahead+.369),phase*(brake?2.09:cut?1.83:.61)):0
      goal.x=mix(goal.x,root.x+l.entry.x-forward.x*drag-offset.x,enter)
      goal.z=mix(goal.z,root.z+l.entry.z-forward.z*drag-offset.z,enter)
      if(this.passWidth){
        // Both shoes can still be airborne when the player changes
        // direction. Pass either side of the old line of travel.
        const arc=l.s*this.passWidth*Math.sin(Math.PI*phase/strike)**2
        goal.x+=Math.cos(cut.face)*arc
        goal.z+=Math.sin(cut.face)*arc
      }
    }
    if(depart){
      const step=clamp((phase-open)/(catchAt-open))
      const fade=curve(step)*(1-curve((phase-away)/.21))
      const bearing=depart.face+depart.delta*(first?.916:1)
      const dx=Math.sin(bearing),dz=-Math.cos(bearing)
      const lead=first?.209:.109,width=l.s*(.161+.091*Math.sin(Math.PI*step))
      goal.x=mix(goal.x,root.x+dx*lead-dz*width-offset.x,fade)
      goal.z=mix(goal.z,root.z+dz*lead+dx*width-offset.z,fade)
    }
    if(surf.s.kind==='roof'&&pose.startsWith('JumpLoad')&&!this.shortRunup&&
        left===(pose==='JumpLoadL')&&l.s*surf.lane<0){
      // Thread the swinging boot between the supporting knee and the
      // raised ridge. Folding it back over the cap can collapse the knee.
      const lane=Math.abs(surf.lane)
      const near=curve((lane-.143)/.21)*curve((.67-lane)/.208)
      const swing=curve((phase-.106)/.226)*(1-curve((phase-.653)/.319))
      const shift=.123*Math.sign(surf.lane)*near*swing
      goal.x+=shift*surf.s.cos;goal.z+=shift*surf.s.sin
      airborne+=.034*near*swing
    }
    if(gait)stride(l,this,root,goal,w)
    if(this.jumpExit&&this.age<.11){
      const soft=1-curve(this.age/.11)
      goal.x=mix(goal.x,root.x+l.entry.x-offset.x,soft)
      goal.z=mix(goal.z,root.z+l.entry.z-offset.z,soft)
    }
    if(this.stillCatch){
      const lead=left?.072:-.058,width=l.s*.164
      goal.x=mix(goal.x,root.x+forward.x*lead-forward.z*width,this.stillCatch)
      goal.z=mix(goal.z,root.z+forward.z*lead+forward.x*width,this.stillCatch)
    }
    if(arrival){
      let lead=left?Math.max(-.55,this.arrival-this.advance):mix(-.21,.377,curve((this.advance-.05)/1.85))
      if(this.second){
        if(left)lead+=.265*curve((this.advance-1.043)/.775)
        else lead=this.advance<.925?hermite(this.advance,0,.925,-.21,.336,0,-.43):
            Math.max(-.511,1.261-this.advance)
      }
      if(run){
        // Carry the landing through the first running support. A short
        // transition sampled at high speed can otherwise pull the reaching
        // foot back under the body just as it is about to take weight.
        lead=left?mix(-.55,.279,curve(phase/.373)):clamp(this.distance*(.226-phase),-.48,.377)
      }
      const width=left?-.129:.127
      goal.x=mix(goal.x,root.x+lead*this.travel.x-width*this.travel.z,arrival)
      goal.z=mix(goal.z,root.z+lead*this.travel.z+width*this.travel.x,arrival)
      if(!gait&&arrival>.065)support=left?this.advance<=this.arrival+.488:this.second&&this.advance>=.925&&this.advance<1.736
    }
    if(pose==='BladeLoad'&&this.attackEntry&&l.strike){
      const f=curve(phase/l.strike)
      goal.x=root.x+mix(l.entry.x,l.gatherX,f)-offset.x
      goal.z=root.z+mix(l.entry.z,l.gatherZ,f)-offset.z
      support=phase>=l.strike
      if(!support){
        approach=curve(f**3)
        airborne=.034*Math.sin(Math.PI*f)
      }
    }else if(connect){
      // The outgoing gait may be facing a different direction from the
      // next action. Retain its actual support point through the first
      // strike and allow a lifted foot to finish approaching the ground.
      goal.x=mix(goal.x,root.x+l.entry.x-offset.x,connect)
      goal.z=mix(goal.z,root.z+l.entry.z-offset.z,connect)
      if(change&&this.attackEntry&&support&&!l.planted&&l.clearance<.066*scale){
        l.planted=true;l.lock.copy(l.prior);l.lockYaw=l.priorYaw
      }else if(!l.planted&&connect>.22)support=false
    }
    if(pose==='Roll'&&!timed&&speed>3){
      // The low dodge has a short push, a catch on the opposite side and a
      // final recovery step. Retain the authored lateral shape of the dodge.
      const middle=left?(phase<.5?.18:.927):.587
      const time=Math.abs(phase-middle)
      const hold=middle<.25?.059:middle>.8?.049:.071
      const ahead=(goal.x-root.x)*this.travel.x+(goal.z-root.z)*this.travel.z
      const step=clamp((middle-phase)*speed*.39,-.313,middle<.25?.213:.306)
      const align=curve((hold+.145-time)/.145)*curve((phase+.007)/.151)
      goal.addScaledVector(this.travel,(step-ahead)*align)
      support=time<=hold
      if(!support)airborne=.051*curve((time-hold)/.095)*curve(phase/.085)
    }
    if(surf.s.kind==='roof'&&(gait||this.enterStep||driving&&!quick)){
      // Shorten the uphill reach of a free shoe on steep pitches. Running
      // down a gable with a flat-ground stride can put the heel on the
      // crown, almost level with the hips, before it abruptly drops away.
      const {sin,cos,fold=2.45,w}=surf.s
      const sign=Math.sign(surf.lane)
      const uphill=-sign*((goal.x+offset.x-root.x)*cos+(goal.z+offset.z-root.z)*sin)
      if(uphill>.089){
        const slope=fold*(1.72-1.44*clamp(Math.abs(surf.lane)*2/w))*2/w
        const span=(this.enterStep?.099:.151)+.122*(1-curve((slope-.3)/.48))
        const cut=uphill-.089-span*Math.tanh((uphill-.089)/span)
        const blend=this.enterStep?1-enter:driving?curve(this.age/.16):1
        const ease=curve((Math.abs(surf.lane)-.046)/.26)*curve((slope-.135)/.384)*blend
        goal.x+=sign*cos*cut*ease
        goal.z+=sign*sin*cut*ease
      }
    }
    if(change&&this.routeStep&&(connect||this.enterStep)){
      // The connection already contains the previous roll and lift.
      // A second release from the old lock would replay the toe roll.
      l.stepTime=l.releaseTime=0
      if(!support||l.clearance>.066*scale)l.planted=false
    }else if(change&&timed){
      l.stepTime=l.releaseTime=0
      if(l.planted&&l.clearance>.066*scale)l.planted=false
    }else if(change&&(gait!==l.gait||staticMove||pose==='Land'||this.resuming)){
      if(!gait&&(l.gait||this.resuming)&&support&&this.ready){
        // Finish the swing before entering a guard or returning to idle.
        // Keep any shoe which is already bearing weight where it landed.
        if(!l.planted){
          l.lock.copy(l.prior);l.lockYaw=l.priorYaw
          l.stepHeight=Math.min(.42*scale,l.clearance)
          // Keeping the amount of toe roll stops a tucked heel jumping
          // forward when a rail forces an immediate return to idle.
          l.stepRoll=previousRoll
          l.stepTime=l.stepDuration=.119+.048*curve(l.clearance/(.23*scale))
        }
        l.releaseTime=0
      }else{
        l.planted=false;l.releaseTime=0;l.stepTime=0
      }
    }
    const x=goal.x-surf.x,z=goal.z-surf.z
    if(change&&(gait&&!l.gait||!timed&&staticMove)&&this.ready&&!arrival&&!this.exitStep&&!this.connect){
      // Resume from the actual sword stance, including any unfinished step.
      // The bind clip may start a boot several decimetres ahead of that pose.
      l.releaseTime=l.releaseLength=gait?.089:.053
      l.release.set(l.prior.x-x,0,l.prior.z-z)
      l.releaseYaw=angleDelta(l.yaw,l.priorYaw)
      l.carryHeight=l.clearance
    }
    l.gait=gait
    const error=Math.hypot(x-l.lock.x,z-l.lock.z)
    const turn=Math.abs(angleDelta(l.lockYaw,l.yaw))
    const extension=Math.hypot(l.hip.x-l.lock.x-surf.x,l.hip.z-l.lock.z-surf.z)
    let step=0
    if(!gait&&!timed&&support&&!spin&&pose!=='Roll'&&arrival<=.42&&!this.stillCatch){
      // One boot at a time may reposition while the actor pivots or leans in.
      const mate=this.legs[l.s===1?0:1]
      const move=this.guard?this.transfer===l:
        (error>.19*scale||turn>.56)&&(mate.stepTime<=0||extension>.404*scale)
      if(l.planted&&move){
        l.planted=false
        l.stepDuration=clamp(.22/Math.max(speed/scale,Math.abs(this.turn)*.382,.25),.069,.165)
        l.stepTime=l.stepDuration
        l.stepHeight=0;l.stepRoll=1
      }
      if(l.stepTime>0){
        l.stepTime=Math.max(0,l.stepTime-dt)
        step=1-l.stepTime/l.stepDuration
        l.rollWeight=mix(l.stepRoll??1,1,curve(step))
        airborne=Math.max(.068*scale*Math.sin(Math.PI*step),l.stepHeight*(1-curve(step)))
        support=l.stepTime===0
        if(this.guard){
          rot.setFromQuaternion(l.flat,'YXZ')
          rot.x=l.pitch+=-.17*Math.sin(Math.PI*step)-.134*Math.sin(2*Math.PI*step)
          l.flat.setFromEuler(rot)
        }
      }
    }
    const landing=pose.startsWith('JumpLand')
    if(l.planted&&support&&landing&&speed>2.2){
      // The pose was filmed at one speed. Count how far the hips have
      // travelled over the shoe to time heel lift on boosted landings and
      // on turns. Unlock before the ankle runs out of reach.
      const trail=forward.x*(this.prev.x-l.pinned.x)+forward.z*(this.prev.z-l.pinned.z)
      const limit=.246-.183*curve((speed-3.2)/3.42)
      if(trail>limit||trail>0&&extension>.246){
        support=false;l.broken=until+1e-5;release=.118
      }
    }
    if(l.planted&&support&&!this.slideLeap&&(landing||pose.startsWith('JumpLoad'))&&surf.s.kind==='roof'){
      // On an uphill diagonal, the trailing sole is well below the hip
      // and must leave the tiles sooner than it does on a flat deck.
      const back=forward.x*(this.prev.x-l.pinned.x)+forward.z*(this.prev.z-l.pinned.z)
      const grade=curve((root.y-l.contact.point.y-.023)/.106)
      if(back>.387-.446*grade){
        support=false;l.broken=until+1e-5;release=.126
      }
    }
    if(gait&&l.planted&&(error>.34*scale||turn>1.13))support=false
    if(gait&&l.planted&&extension>.531*scale&&error>.12*scale)support=false
    if(pose==='Walk'&&this.age<.126&&l.s>0){
      // During the initial blend from idle the leading shoe is still by the
      // pelvis. Let it step forward before acquiring its first stance.
      support=false;airborne=.054*Math.sin(Math.PI*this.age/.126)
    }
    if(!timed&&!l.planted&&l.releaseTime>0)support=false
    const rolling=support&&l.planted
    l.impact=false
    if(support&&!l.planted){
      l.lock.set(x,0,z);l.lockYaw=l.yaw
      l.planted=true;l.releaseTime=0
      l.impact=(gait||this.transition&&pose!=='FlipLoad'&&pose!=='HopLoad')&&speed>.5&&this.ready&&!change
    }else if(!support&&l.planted){
      l.planted=false
      l.followRelease=gait&&this.age<.186&&!run||depart&&phase<catchAt||check||this.replant===l
      l.releaseTime=gait?(l.followRelease?.119:.079):landing?Math.max(.118,release):release
      l.carryHeight=0
      l.downhill=pose.startsWith('Jump')&&surf.s.kind==='roof'
      l.releaseLength=l.releaseTime
      l.release.set(l.lock.x-x,0,l.lock.z-z)
      l.releaseYaw=angleDelta(l.yaw,l.lockYaw)
    }
    let yaw=l.yaw
    if(l.planted){
      goal.x=l.lock.x+surf.x;goal.z=l.lock.z+surf.z
      if(spin)l.lockYaw=l.yaw
      yaw=l.lockYaw
    }else if(step){
      const alpha=curve(step)
      goal.x=mix(l.lock.x+surf.x,goal.x,alpha)
      goal.z=mix(l.lock.z+surf.z,goal.z,alpha)
      yaw=l.lockYaw+angleDelta(l.lockYaw,l.yaw)*alpha
    }else if(l.releaseTime>0){
      l.releaseTime=Math.max(0,l.releaseTime-dt)
      const gain=curve(l.releaseTime/l.releaseLength)
      if(this.attackEntry||(gait||depart||check||this.replant===l)&&l.followRelease){
        goal.x=mix(goal.x,surf.x+l.lock.x,gain)
        goal.z=mix(goal.z,surf.z+l.lock.z,gain)
        yaw+=angleDelta(yaw,l.lockYaw)*gain
      }else{
        goal.addScaledVector(l.release,gain)
        yaw+=l.releaseYaw*gain
      }
      airborne=Math.max(airborne,l.carryHeight*gain)
    }
    const stance=l.planted?1:0
    let weight=stance||approach
    if(!stance&&gait){
      const relative=(w+.25)%1-.25
      weight=relative<start?curve(1-(start-relative)/(run?.066:.085)):curve(1-(relative-finish)/(run?.065:.075))
      if(pose==='Walk'&&l.s>0)weight*=curve(this.age/.126)
    }
    // Carry the last fraction of support through toe-off. Dropping it
    // in one draw can straighten a bent knee before the heel has risen.
    if(landing&&!stance&&l.releaseTime>0)weight=Math.max(weight,.39*curve(l.releaseTime/l.releaseLength))
    if(step)weight=1
    // Emergency release keeps an abrupt reversal from wrenching the hip.
    const offset2=rollOffset(l,yaw,delta)
    l.target.copy(goal).add(offset2)
    const hdist=Math.hypot(l.target.x-l.hip.x,l.target.z-l.hip.z)
    if(hdist>(driving&&quick&&!left?.745:pose==='Start'?.619:.565)*scale&&l.planted){
      l.planted=false
      // Never snap to a new pin inside the broken stance. The next
      // authored strike can take weight again after the swing.
      if(timed)l.broken=until+1e-5
      l.releaseLength=l.releaseTime=.084
      l.carryHeight=0
      l.release.set(l.lock.x-x,0,l.lock.z-z)
      l.releaseYaw=angleDelta(l.yaw,l.lockYaw)
    }
    l.weight=weight
    l.priorYaw=yaw
    l.contact.weight=weight;l.contact.locking=l.planted
    surf.normal(l.target.x,l.target.z,l.normal)
    q0.setFromUnitVectors(UP,l.normal)
    let align=gait?Math.max(.11,weight)*(1-this.ridgeLand):1
    if(landing||pose.startsWith('JumpLoad')){
      // Flow carries the outgoing slope rotation as part of the actual
      // shoe orientation. Bring the incoming bank back in with the sole.
      align=curve(this.age/(landing?.063:.137))*(.13+.87*weight)
    }
    // The climb already oriented this boot to the fabric. As its old
    // rotation blends out, ease back in the live terrain correction.
    const uphill=left&&this.mounted?curve(this.age/.114):1
    // entryFoot is already aligned to the outgoing slope.
    q1.identity().slerp(q0,align*uphill*(this.routeStep?1-enter:1))
    q0.setFromAxisAngle(UP,yaw-l.yaw)
    q2.copy(l.foot)
    l.foot.copy(q1).multiply(q0).multiply(l.flat)
    if(skid)l.foot.slerp(l.entryFoot,1-settle)
    if(this.routeStep||this.relax&&this.ready&&this.age<.173){
      // Use the full orientation through a vertical toe. Yaw on its own
      // has two equally valid representations there, a half turn apart.
      const angle=q2.angleTo(l.foot)
      const travel=dt*20
      if(angle>travel)l.foot.slerp(q2,1-travel/angle)
    }
    if(rolling&&l.planted){
      // Preserve the exact piece of sole touching the surface in the last
      // frame. As the heel rises, the contact moves forward around the boot.
      v.copy(l.materialPoint).multiplyScalar(l.scale).applyQuaternion(l.foot)
      l.target.x=l.pinned.x+surf.x-v.x
      l.target.z=l.pinned.z+surf.z-v.z
    }
    // Evaluate low points on the real heel and toe against the same moving
    // section. This handles straddling the crest and preserves toe roll.
    const margin=skid&&!l.planted?1-settle**4:
      surf.s.kind==='roof'&&driving&&!l.planted?
        (quick?this.drawIn*curve(this.age/.042):curve((this.age-.041)/.066))*(1-curve((phase-this.pushAt+.10)/.10)):
      surf.s.kind==='roof'&&!l.planted&&pose.startsWith('JumpLoad')&&
      left===(pose==='JumpLoadL')&&!this.shortRunup?curve((phase-.102)/.082)*(1-curve((phase-.755)/.185)):
      surf.s.kind==='roof'&&!l.planted&&(gait||this.enterStep||depart)?
      (1-weight)*(l.releaseTime>0?curve(1.83*(1-l.releaseTime/l.releaseLength)):1):0
    let floor=-Infinity
    const crest=surf.s.kind==='roof'&&(skid||l.planted||pose.startsWith('JumpLoad'))
    // A short cast can still load the edge of a sideways, folded boot.
    for(const p of surf.fine||crest||quick?l.detail:l.probes){
      v.copy(p).multiplyScalar(l.scale).applyQuaternion(l.foot)
      const f=surf.sample(l.target.x+v.x,l.target.z+v.z,true,margin)-v.y
      if(f>floor){floor=f;l.lowest.copy(v);l.materialPoint.copy(p)}
    }
    floor+=.001
    // A rising deck can meet a free foot before its actual heel strike.
    // Lift its swing instead of dragging an unlocked sole along the ramp.
    if(gait&&!l.planted){
      const sinceLift=(w-finish+1)%1,toImpact=(start-w+1)%1
      const clear=run?.079*curve(sinceLift/.119)*curve(toImpact/.128):.032*curve(sinceLift/.092)*curve(toImpact/.106)
      floor+=clear*curve(this.age/.079)*scale*(1-this.warp)
    }
    l.minY=floor
    l.target.y=mix(Math.max(floor,l.ankle.y+this.floor),floor,weight)
    if(skid&&!l.planted){
      l.target.y=mix(Math.max(floor,root.y+l.entry.y),floor,settle)
      l.weight=l.contact.weight=settle
    }
    if(l.downhill&&l.releaseTime>0&&pose.startsWith('JumpLoad')){
      const early=curve(l.releaseTime/l.releaseLength)
      l.target.y=mix(l.target.y,floor,early)
    }
    if(driving&&!l.planted&&!quick){
      // Leave room for knee flexion over the raised cap before impact.
      const rise=curve((phase-.16)/.24)*(1-approach)
      const length=l.upper+l.lower-.025-.086*rise
      const span=(l.target.x-l.hip.x)**2+(l.target.z-l.hip.z)**2
      const safe=l.hip.y+this.floor-Math.sqrt(Math.max(.02,length**2-span))
      l.target.y=Math.max(l.target.y,mix(l.target.y,safe,rise))
    }
    if(timed)l.target.y=Math.max(l.target.y,floor+airborne)
    else l.target.y+=airborne
    if(depart&&phase<catchAt){
      // A standing turn rolls off the back toe and catches on the new
      // line before the sprint. Let the complete arc follow that step.
      l.target.y=floor+airborne
    }else if((cut||depart||landing)&&l.releaseTime>0&&!l.planted){
      // At the last loaded sample the animation may already have raised
      // this boot. Unwind the height discrepancy with the same toe-off
      // envelope as the horizontal lock, while preserving the terrain.
      const lift=1-curve(l.releaseTime/l.releaseLength)
      l.target.y=mix(floor,l.target.y,lift)
    }
    if(landing&&!l.planted&&l.releaseTime>0)l.target.y=Math.max(l.target.y,floor+.081*curve((l.releaseLength-l.releaseTime)/.086))
    if(enter&&!connect){
      const airborneStart=Math.max(floor,root.y+l.entry.y)
      if(entry){
        // A shoe swinging over the ridge clears both the crest and
        // the heel of the boot already bearing weight across it.
        const reach=surf.s.kind==='roof'?.123:.093
        const arc=coast?(check?l.brakeLift:reach):left?(brake?.181:.105):.025
        l.target.y=mix(floor,airborneStart,enter)+arc*Math.sin(Math.PI*phase/strike)**2
      }else l.target.y=mix(l.target.y,airborneStart,enter)
    }
    if(gait&&!l.planted)l.target.y=mix(l.target.y,floor+l.swingHeight+airborne,this.warp)
    if(this.replant===l&&phase>l.peel){
      const pass=clamp((phase-l.peel)/(.711-l.peel))
      l.target.y=Math.max(l.target.y,floor+.109*scale*Math.sin(Math.PI*pass)**1.29)
    }
    if(cut&&phase>l.peel){
      // Unload the trailing toe before crossing over the supporting foot.
      const pass=clamp((phase-l.peel)/(.973-l.peel))
      const clear=(l.outer?.109:.069)*Math.sin(Math.PI*pass)**1.24
      l.target.y=Math.max(l.target.y,floor+clear*scale)
    }
    if(check&&phase>l.peel){
      const settle=clamp((phase-l.peel)/(.642-l.peel))
      l.target.y=floor+.099*scale*Math.sin(Math.PI*settle)**1.22
    }
    if(arrival){
      let lift=left?.173*curve((this.advance-this.arrival-.488)/.89):.052+.10*Math.sin(Math.PI*curve(this.advance/1.99))
      if(this.second){
        if(left)lift=.258*curve((this.advance-this.arrival-.488)/.922)
        else lift=(.052+.108*Math.sin(Math.PI*curve(this.advance/.925)))*(1-curve((this.advance-.531)/.394))
      }
      if(run)lift=left?.173+.137*curve(phase/.183):
        .052*(1-curve(phase/.154))+.079*curve((phase-.329)/.115)
      l.target.y=mix(l.target.y,floor+lift,arrival)
      l.contact.weight=l.weight=Math.max(weight,arrival)
    }
    if(connect&&!l.planted){
      const carry=pose==='BladeLoad'&&l.strike?1-curve(phase/l.strike):connect
      l.target.y=mix(l.target.y,Math.max(floor,root.y+l.entry.y),carry)
    }
    const cloth=this.rollGait&&surf.silk&&this.age<.236
    if(this.routeStep&&(surf.s.kind==='roof'||cloth)&&!rolling){
      // Follow the descending shoe over the roof cap or a fold in the
      // silk. A roll can change from Walk to Run midway through this
      // reach. Keep some knee flexion through that first step.
      const dx=l.target.x-l.hip.x,dz=l.target.z-l.hip.z
      const reserve=cloth?.024*(1-curve(this.age/.145)):0
      const span=l.upper+l.lower-(reachMargin+reserve)*scale
      const reach=Math.sqrt(Math.max(.09*scale*scale,span*span-dx*dx-dz*dz))
      const drop=previousY-5.04*dt*scale-this.lowering*(1-l.weight)
      const extend=l.hip.y+this.floor+this.lowering-reach-1.96*dt*scale
      const step=Math.max(drop,extend)
      if(l.target.y<step){
        l.target.y=step
        l.impact=l.planted=l.contact.locking=false
      }
    }
  }
}

