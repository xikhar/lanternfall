import {Vector3 as V,Quaternion as Q} from 'three'
import {REAR_GRIP} from './hilt.js'

// The hand can leave the sword on a spin, use the free side to balance,
// then collect it again. Solve these clearances in chest space, after the
// staged palms. Keep both the blade path and the extended fingers intact.
const shoulder=new V(),elbow=new V(),fore=new V(),wrist=new V(),palm=new V()
const desired=new V(),handle=new V(),direction=new V(),offset=new V()
const unit=new V(),axis=new V(),pole=new V(),goal=new V(),side=new V()
const upper=new Q(),lower=new Q(),hand=new Q(),swap=new Q(),tool=new Q(),seatPalm=new Q()
const ease=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
const windowAt=(t,a,b,c,d)=>ease(a,b,t)*(1-ease(c,d,t))

function transport(h){
  // Carry the animated elbow plane with the new shoulder-to-wrist direction.
  // This preserves forearm twist when the torso rotates past the wrist.
  axis.subVectors(wrist,shoulder).normalize()
  goal.subVectors(desired,palm).add(wrist).sub(shoulder)
  const length=Math.min(h.a+h.b-.0003,Math.max(Math.abs(h.a-h.b)+.003,goal.length()))
  unit.copy(goal).normalize()
  pole.copy(elbow).addScaledVector(axis,-elbow.dot(axis))
  if(pole.lengthSq()<1e-8)pole.copy(h.outside).addScaledVector(axis,-h.outside.dot(axis))
  pole.applyQuaternion(swap.setFromUnitVectors(axis,unit))
  const along=(h.a*h.a-h.b*h.b+length*length)/(2*length)
  goal.copy(unit).multiplyScalar(along).add(pole.setLength(Math.sqrt(Math.max(0,h.a*h.a-along*along))))
  unit.multiplyScalar(length).sub(goal).normalize()
  upper.premultiply(swap.setFromUnitVectors(elbow.normalize(),goal.normalize()))
  lower.premultiply(swap.setFromUnitVectors(fore.normalize(),unit))
  h.arm.quaternion.copy(upper)
  h.elbow.quaternion.copy(upper).invert().multiply(lower)
  h.hand.quaternion.copy(lower).invert().multiply(hand)
}

export function clearFreeHand(hilt,name,t,weight){
  if(weight>=.99999||name==='Dismiss'&&t>.47)return
  const {L,R,sword}=hilt
  shoulder.copy(L.arm.position)
  upper.copy(L.arm.quaternion)
  lower.copy(upper).multiply(L.elbow.quaternion)
  hand.copy(lower).multiply(L.hand.quaternion)
  elbow.copy(L.elbow.position).applyQuaternion(upper)
  fore.copy(L.hand.position).applyQuaternion(lower)
  wrist.copy(shoulder).add(elbow).add(fore)
  palm.copy(L.lever).applyQuaternion(hand).add(wrist)
  desired.copy(palm)

  // The camera foreshortens the withdrawing arm across the front of the
  // coat. Give it depth between the filmed contact and recovery markers.
  const f=120*t,free=1-weight
  if(name==='SilkPlunge'){
    const reach=windowAt(f,29.6,32.9,34.5,37)+.65*windowAt(f,76,79,80,82.8)
    desired.x-=.207*reach*free
    desired.z-=.162*windowAt(f,95,98.5,100.2,103.25)*free
  }else if(name==='SilkHeron'){
    desired.z-=.118*windowAt(f,63.6,66.9,68.7,72)*free
  }else if(name==='SilkChain'){
    desired.z-=.056*windowAt(f,98,103,109,114)*free
  }else if(name==='SilkWhirl'){
    desired.x-=.168*windowAt(f,6.5,9.6,12,16.2)*free
  }else if(name==='WhirlL'){
    // As the hips turn back the left elbow leads, collecting the open
    // palm in front of the ribs before the blade arrives on the right.
    const reach=ease(.67,.998,t)
    desired.lerp(offset.set(-.19+.32*reach,-.244+.104*reach,-.33-.04*reach),.86*windowAt(t,.617,.807,.866,.985))
  }

  // Inspect the actual handle after the right-hand solve. The visible steel
  // has a fixed axial roll that does not affect the socket or the palm seat.
  tool.copy(R.arm.quaternion)
  handle.copy(R.elbow.position).applyQuaternion(tool).add(R.arm.position)
  tool.multiply(R.elbow.quaternion)
  handle.add(offset.copy(R.hand.position).applyQuaternion(tool))
  tool.multiply(R.hand.quaternion)
  handle.add(offset.copy(sword.position).applyQuaternion(tool))
  direction.set(0,1,0).applyQuaternion(tool.multiply(sword.quaternion))
  handle.addScaledVector(direction,REAR_GRIP)
  offset.subVectors(desired,handle)
  const distance=offset.length(),active=1-ease(.126,.298,distance)
  if(active>0){
    // On approach align the heel of the palm first. A longitudinal approach
    // would drag the little finger across the pommel or the near thumb.
    const align=active*ease(.04,.47,weight)
    const slip=offset.dot(direction)
    const precision=1/(1+(distance/.139)**4)
    desired.addScaledVector(direction,-slip*align*precision)
    const away=free*active
    side.set(-.101,0,-.036)
    if(name==='PetalStorm'){
      // Pass below the guard while the second petal turns over.
      const carry=windowAt(90*t,68.2,69.2,71.2,72)
      side.y-=.23*carry
      side.x-=.14*carry
    }
    side.addScaledVector(direction,-direction.dot(side)*align)
    desired.addScaledVector(side,away)
    if(name==='PetalStorm'){
      // The little finger clears the pommel first on the rising cut.
      desired.addScaledVector(direction,.003*windowAt(90*t,52.04,52.8,53.55,54.05))
      desired.addScaledVector(offset.set(0,0,1).applyQuaternion(tool),.037*windowAt(90*t,53.34,53.81,54.34,55.52))
    }
  }
  if(name==='PetalStorm'&&t>24.3/90&&t<28.8/90){
    // The wrist turns over the pommel as the fingers close on the first
    // catch. Line up the palm before the heel of the glove reaches the cap.
    const catchUp=windowAt(90*t,24.3,27.9,28.2,28.8)
    seatPalm.copy(tool).multiply(L.axis).premultiply(swap.setFromAxisAngle(direction,hilt.leftRoll))
    hand.slerp(seatPalm,catchUp)
    palm.copy(wrist).add(offset.copy(L.lever).applyQuaternion(hand))
    desired.addScaledVector(direction,.00225*catchUp)
  }
  if(name==='Riposte'){
    const peel=free*windowAt(t,.02,.104,.19,.32)
    desired.x-=.066*peel;desired.y-=.014*peel
  }
  if(name==='Dismiss')desired.lerp(palm,ease(.29,.47,t))
  if(desired.distanceToSquared(palm)>1e-12)transport(L)
}
