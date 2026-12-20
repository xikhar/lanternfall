import {Vector3 as V,Quaternion as Q} from 'three'
import {curve} from './route.js'

const turn=new Q(),rest=new Q()
const radians=Math.PI/180
const spins=new Set(['Whirl','WhirlL','Blossom','SilkWhirl','SilkWhirlExit','PetalStorm','PetalStormExit'])

// Local rotations fitted to the three right thumb joints against the
// 34 mm wrap. The other four pads stay planted. Under one-handed load
// the thumb opposes the gap between the index and middle fingertips.
const opposed=[
  new Q(-.121296,-.019574,.030791,.991946).normalize(),
  new Q(.23999,.025373,.018766,.970262).normalize(),
  new Q(.117703,.059081,.096531,.986579).normalize()
]

function profile(hilt){
  const joints=(rows,name)=>[1,2,3].map(i=>rows.find(r=>r.b.name===name+i))
  const left=['LIndex','LMiddle','LRing','LPinky'].map(name=>{
    const keys=joints(hilt.fingers,name)
    const {x,y,z}=keys[1].q
    return {bones:keys.map(row=>row.b),axis:new V(x,y,z).normalize()}
  })
  return {left,thumb:joints(hilt.fingers,'LThumb'),right:joints(hilt.front,'RThumb'),loaded:0}
}

// In the rear grip, the heel sits at a different angle to the wrap.
// Fit its five pads independently to the outer wrap in the held pose.
const rearFlex=[[2.775,3.61,-7.69],[.515,2.181,-4.096],[-1.856,2.454,-1.666],[-7.126,2.237,1.552]]
const rearThumb=[
  new Q(-.068429,.01706,-.056445,.995912).normalize(),
  new Q(.096782,.05963,.001875,.993516).normalize(),
  new Q(.103314,-.0012,-.015114,.994533).normalize()
]
// Abduction axes from the left digit bind frames. Angles are degrees.
const fanAxis=new V(.697,0,-.717).normalize()
const thumbAxis=new V(.94,0,-.35).normalize()
const spacing=[7.5,1.9,-2.7,-8.7]
export function jianFingers(hilt,name,t,weight){
  const fingers=hilt.spinFingers??=profile(hilt)
  // Keep the thumb in phase with the grasp on Draw and Dismiss.
  const draw=name==='Draw'?curve((t-.085)/.246):name==='Dismiss'?1-curve((t-.32)/.207):1
  const load=draw*(.76+.24*(1-curve(weight)))
  const closure=curve((weight-.69)/.3)
  for(let i=0;i<3;i++){
    fingers.right[i].b.quaternion.multiply(turn.identity().slerp(opposed[i],load))
    if(closure>0)fingers.thumb[i].b.quaternion.multiply(turn.identity().slerp(rearThumb[i],closure))
  }
  if(closure>0){
    for(let i=0;i<4;i++){
      const {bones,axis}=fingers.left[i]
      for(let j=0;j<3;j++)bones[j].quaternion.multiply(turn.setFromAxisAngle(axis,radians*closure*rearFlex[i][j]))
    }
  }
  // A block can interrupt a spin. Carry the previous amount of free
  // flexion into the catch until the lower hand is back on the handle.
  const spin=spins.has(name)
  const paired=name==='SilkMoth'||name==='SilkHeron'||name==='SilkIron'
  const carry=fingers.loaded&&hilt.incoming>0
  if(weight>=1||(!paired&&!spin&&!carry)){
    fingers.loaded=0
    return
  }
  const amount=paired?.16:spin?1:fingers.loaded
  fingers.loaded=amount
  // Wait until the thumb has opened in the bound SilkWhirl entrance.
  const angle=fingers.thumb[1].b.quaternion.angleTo(rest)/radians
  const release=(1-curve(weight/.82))*(1-curve((angle-26)/23))
  if(!release)return
  const fan=release*(1+.11*Math.cos(t*2*Math.PI-.35))
  for(let i=0;i<4;i++){
    const {bones,axis}=fingers.left[i]
    const w=radians*release*amount*(.91+.11*Math.cos(t*2*Math.PI-.27*i))
    bones[0].quaternion.multiply(turn.setFromAxisAngle(fanAxis,radians*fan*spacing[i]))
    bones[0].quaternion.multiply(turn.setFromAxisAngle(axis,w*(10+3*i)))
    bones[1].quaternion.multiply(turn.setFromAxisAngle(axis,w*(14+5*i)))
    bones[2].quaternion.multiply(turn.setFromAxisAngle(axis,w*(6+3*i)))
  }
  for(const {b,q}of fingers.thumb)b.quaternion.slerp(q,.22*amount*release)
  fingers.thumb[0].b.quaternion.multiply(turn.setFromAxisAngle(thumbAxis,radians*fan*5.8))
}
