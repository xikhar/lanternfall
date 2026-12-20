// Measured blade segments, sampled from the authored Blender actions with
// tools/sample-motion.mjs. Units in game are metres, y is up, forward is -z.
// The simulation needs no render state, graphics driver or previous drawn frame.
import paths from './blade-paths.js'
import impacts from './impact-points.js'
import {sequences} from './choreography.js'
export const hasDuel=pose=>!!(paths.courier[pose]&&paths.keeper[pose])
import {clamp,mix} from './route.js'
import {Vector3 as V} from 'three'

export const zones=[
  {name:'Head',lo:1.49,hi:1.62,r:.158},
  {name:'Chest',lo:.728,hi:1.31,r:.303},
  {name:'Legs',lo:.213,hi:.714,r:.225}
]
export const edge=.072
function asWorld(a,p,x,y,z){
  const scale=p.scale||1,co=Math.cos(p.face)*scale,si=Math.sin(p.face)*scale
  return a.set(p.x+(co*x-si*z)*.001,p.y+y*.001*scale,p.z+(si*x+co*z)*.001)
}
export function segment(role,clip,phase,p,base,tip,hand='R'){
  const table=paths[role]?.[clip]
  if(!table||!Number.isFinite(phase))return false
  const step=clamp(phase)*(table.length-1),k=Math.min(table.length-2,Math.floor(step))
  const start=hand==='L'&&table[0].length>6?6:0
  const value=i=>mix(table[k][i+start],table[k+1][i+start],step-k)
  asWorld(base,p,value(0),value(1),value(2))
  asWorld(tip,p,value(3),value(4),value(5))
  return true
}
const hilt=new V(),tip=new V(),target=new V(),bladePoint=new V(),hit=new V(),normal=new V()
const d=new V(),v=new V(),gap=new V()
// Minimum separation between two *finite* line segments. Clamping either
// closest parameter can move the other to the end of a segment.
function closest(a,b,c,e){
  d.subVectors(b,a);v.subVectors(e,c);gap.subVectors(a,c)
  const A=d.lengthSq(),B=d.dot(v),C=v.lengthSq(),D=d.dot(gap),E=v.dot(gap)
  const det=A*C-B*B
  let s=det>1e-10?clamp((B*E-C*D)/det):0
  let t=(s*B+E)/C
  if(t<0){s=clamp(-D/A);t=0}
  if(t>1){s=clamp((B-D)/A);t=1}
  hit.copy(c).addScaledVector(v,t)
  bladePoint.copy(a).addScaledVector(d,s)
  return bladePoint.distanceToSquared(hit)
}
const low=new V(),high=new V()
export function bodyContact(origin,to,role,clip,t,previous=t,parry=false,hand='R'){
  if(Math.hypot(origin.x-to.x,origin.z-to.z)>3.78*(origin.scale||1))return null
  const stature=role==='courier'?1.042*(to.scale||1):1
  const width=clip.startsWith('Iron')?.194:clip.startsWith('Moth')?.106:clip.startsWith('Heron')?.122:edge
  // At 120 Hz a fast reverse cut covers up to 24 cm per tick. Subdivide
  // the active arc to ensure contact on a thin capsule near the blade tip.
  const sub=Math.max(1,Math.ceil(Math.abs(t-previous)*160))
  for(let n=0;n<=sub;n++){
    const at=mix(previous,t,n/sub)
    if(!segment(role,clip,at,origin,hilt,tip,hand))return null
    for(const z of zones){
      low.set(to.x,to.y+z.lo*stature,to.z)
      high.set(to.x,to.y+z.hi*stature,to.z)
      const r=z.r*stature+width*(origin.scale||1)+(parry&&z.name==='Chest'?.187:0)
      const sq=closest(hilt,tip,low,high)
      if(sq>r*r)continue
      normal.subVectors(bladePoint,hit).normalize()
      const location=target.copy(hit).addScaledVector(normal,z.r*stature)
      return {zone:z.name,point:{x:location.x,y:location.y,z:location.z},
        normal:{x:normal.x,y:normal.y,z:normal.z},phase:at,clip,source:role,hand}
    }
  }
  return null
}

// Finite edge against finite edge. Both transforms are from the same
// simulation tick, even when a presentation frame spans several ticks.
export function bladeContact(p,k,name,phase,hand='R'){
  if(!segment('courier',name,phase,p,hilt,tip)||!segment('keeper',name,phase,k,low,high,hand))return null
  const gap=Math.sqrt(closest(hilt,tip,low,high))
  const point=target.lerpVectors(bladePoint,hit,.5)
  normal.subVectors(tip,hilt).normalize().cross(v.subVectors(high,low).normalize())
  // Exact surface measurements take precedence over the two centre lines
  // for curved hooks, the maul's broad head, checked shoulders and pommels.
  const frame=Math.round(phase*120),seq=sequences[name],mark=impacts[name]?.[frame]
  if(mark)asWorld(point,p,mark[0]*1000,mark[1]*1000,mark[2]*1000)
  const zone=seq?.body?.[frame]||'Steel'
  if(zone!=='Steel')normal.set(p.x-k.x,0,p.z-k.z).normalize()
  return {point:{x:point.x,y:point.y,z:point.z},normal:{x:normal.x,y:normal.y,z:normal.z},
    zone,hand,source:seq?.threat?'keeper':'courier',clip:name,phase,gap:mark?0:gap,axisGap:gap,measured:!!mark}
}
