// Contacts are sampled after the actors have been posed. These helpers
// orient the visible effects only. Hit detection remains in combat.js.
import {Line3,Vector3} from 'three'
import {clamp} from './route.js'
import {track} from './choreography.js'
import {segment} from './contact.js'
import {weaponEdge} from './blade-techniques.js'

const vec=()=>new Vector3()
const toWorld=(obj,x,y,z)=>new Vector3(x,y,z).applyMatrix4(obj.matrixWorld)

// Test finite edges, including their end caps. Checking an infinite line can
// put a spark on a phantom extension beyond the tip of a thrust.
function near(steel,a,b,radius,ref,best){
  const h=steel.start,d=steel.delta(vec()),v=vec().subVectors(b,a),r=vec().subVectors(h,a)
  const A=d.lengthSq(),B=d.dot(v),C=v.lengthSq(),D=d.dot(r),E=v.dot(r)
  if(A<1e-8||C<1e-8)return
  const det=A*C-B*B
  let u=det>1e-9?clamp((B*E-C*D)/det):steel.closestPointToPointParameter(ref,true)
  const t=clamp((B*u+E)/C)
  u=clamp((B*t-D)/A)
  const guard=steel.at(u,vec()),edge=v.multiplyScalar(t).add(a)
  const distance=guard.distanceTo(edge)
  const gap=Math.max(0,distance-radius)
  const score=gap+.075*ref.distanceTo(guard)
  if(score>=best.score)return
  best.score=score;best.gap=gap
  best.guard=guard
  best.edge=edge.lerp(guard,Math.min(1,radius/Math.max(.001,distance)))
}

export function deflection(g,hero,enemy,parry,e){
  // A close solved bind has a measured crossing on the final posed meshes.
  if(e.bindPoint)return vec().copy(e.bindPoint)
  const p=g.p,k=g.keeper
  const midpoint=vec().lerpVectors(p,k,.52)
  midpoint.y+=1.077
  const ref=e.contact?.point?vec().copy(e.contact.point):midpoint
  const steel=new Line3(),edge=new Line3(),best={score:Infinity}
  const hit=track[e.contact?.clip]?.hits?.[e.strike??0]
  const left=e.hand==='L'||hit?.[3]==='L'||e.contact?.hand==='L'
  if(!weaponEdge(hero,steel.start,steel.end)||!weaponEdge(enemy,edge.start,edge.end,left))return ref
  const weapon=left?enemy.regalia?.offhand:enemy.sword
  const scale=k.scale||1
  if(weapon&&k.style===1){
    // Approximate the bowed cutting surface with short tapered segments.
    // The middle of the crescent can be .25 m from its grip-to-tip axis.
    const sign=left?-1:1
    let a=toWorld(weapon,sign*.036,.145,0)
    for(let j=1;j<=10;j++){
      const u=j*.1
      const b=toWorld(weapon,sign*(.036+.637*u)*(1-u),.145+.635*u,0)
      near(steel,a,b,scale*(.012+.057*u*(1-u)*4),ref,best)
      a=b
    }
  }else if(weapon&&k.style===2){
    // The maul can be caught on its haft or across the barrel.
    near(steel,toWorld(weapon,0,.075,0),toWorld(weapon,0,.958,0),.03*scale,ref,best)
    near(steel,toWorld(weapon,0,1.095,-.292),toWorld(weapon,0,1.095,.292),.15*scale,ref,best)
  }else{
    if(weapon&&k.style===3)near(steel,toWorld(weapon,0,.067,0),edge.start,.026*scale,ref,best)
    near(steel,edge.start,edge.end,.022*scale,ref,best)
  }
  if(!best.guard||!parry&&best.gap>.42)return ref
  // A guard can succeed slightly ahead of the incoming mesh. Keep the hot
  // centre on the receiving blade when there is no close steel crossing.
  const share=clamp(.15/Math.max(.001,best.gap),0,.5)
  return best.guard.lerp(best.edge,share)
}

// Estimate motion at the fraction of the blade that actually touched the
// capsule. Its projection onto the target surface gives the cut direction.
// Thrusts can arrive head-on, with almost no tangential velocity.
export function strikeFrame(g,contact){
  if(!contact?.normal||!contact.point||!Number.isFinite(contact.phase))return null
  const {source,clip,phase,hand,point}=contact
  const normal=vec().copy(contact.normal)
  if(normal.lengthSq()<1e-8)return null
  normal.normalize()
  const actor=source==='keeper'?g.keeper:g.p
  const h=vec(),t=vec(),endH=vec(),endT=vec()
  if(!segment(source,clip,phase-.004,actor,h,t,hand)||
     !segment(source,clip,phase+.004,actor,endH,endT,hand))return null
  if(h.distanceToSquared(t)<1e-10)return null
  const u=new Line3(h,t).closestPointToPointParameter(point,true)
  const drag=endH.sub(h).lerp(endT.sub(t),u)
  drag.addScaledVector(normal,-normal.dot(drag))
  if(drag.lengthSq()<1e-6){
    drag.set(normal.z,0,-normal.x)
    if(drag.lengthSq()<1e-6)drag.set(1,0,0)
  }
  drag.normalize()
  const across=vec().crossVectors(normal,drag).normalize()
  return {normal,drag,across}
}
