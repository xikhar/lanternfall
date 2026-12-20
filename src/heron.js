import {Quaternion,Vector3} from 'three'
import {curve} from './route.js'
import {courierDrop,keeperDrop,portraitPoint} from './neck-fit.js'
import {HeronTransfer} from './heron-palm.js'

const up=new Vector3(0,1,0),axis=new Vector3(),line=new Vector3(),pin=new Vector3(),to=new Vector3(),origin=new Vector3()
const tilt=new Quaternion(),rotation=new Quaternion(),parent=new Quaternion()

// Swivel a bent limb in its socket. The endpoint keeps both its position
// and orientation, whether it is a planted sole or the hand on the shaft.
function swivel(root,end,angle){
  end.getWorldQuaternion(rotation)
  end.getWorldPosition(to).sub(root.getWorldPosition(origin)).normalize()
  to.applyQuaternion(root.parent.getWorldQuaternion(parent).invert())
  root.quaternion.premultiply(parent.setFromAxisAngle(to,angle))
  end.quaternion.copy(end.parent.getWorldQuaternion(parent).invert()).multiply(rotation)
  root.updateWorldMatrix(false,true)
}

// Guide the face toward the other fighter as the guard settles. Keep some
// of the downward glance at the steel, especially under the heron mask.
export function watchRival(actor,g,gain){
  const head=actor.bone('Head'),rival=actor.keeper?g.p:g.keeper
  head.getWorldQuaternion(rotation)
  axis.set(0,0,-1).applyQuaternion(rotation)
  to.copy(rival).sub(portraitPoint(actor,pin))
  to.y+=actor.keeper?1.36-courierDrop:1.54-keeperDrop*(rival.scale||1)
  const angle=axis.angleTo(to)
  tilt.setFromUnitVectors(axis,to.normalize())
  tilt.slerp(parent.identity(),1-gain*Math.min(1,.44/Math.max(.001,angle)))
  head.quaternion.copy(head.parent.getWorldQuaternion(parent).invert()).multiply(tilt).multiply(rotation)
}

export function recoverGuard(actor,g,gain){
  if(actor.keeper)swivel(actor.bone('LThigh'),actor.bone('LFoot'),-.68*gain)
  watchRival(actor,g,gain*(actor.keeper?.84:.76))
  // Follow the courier's steel under the beak as the spear settles.
  // Wait until the open hand has cleared the mask on the way down.
  if(actor.keeper)actor.bone('Head').rotateX(-.16*gain*gain)
}

// The right hand takes the weight. As the left catches up, the right
// palm rolls over the shaft. Both grips retain the original slide.
export function openGuard(hands,plant,frame,exchange,seat){
  // Lift after the pommel check, then retrace the pass on the way back
  // to guard. Both passes use a single curve in the keeper's own axes.
  const t=Math.min(1,(frame-75)/18,(114.5-frame)/15)
  if(t<=0)return false
  const {actor,chains,forward}=hands
  axis.setFromMatrixColumn(actor.sword.matrixWorld,1).normalize()
  const weight=exchange*curve((.805-Math.abs(axis.y))/.785)
  const right=actor.bone('RGrip'),left=actor.bone('LGrip')
  right.getWorldPosition(pin)
  tilt.setFromAxisAngle(line.crossVectors(axis,up).normalize(),.098*weight)
  tilt.premultiply(parent.setFromAxisAngle(up,-.302*weight))
  line.multiplyScalar(.233*weight)
  // Bring the butt round the outside of both legs. A straight interpolation
  // between the crossed grips would drive it through the trailing hip.
  const pass=curve(t/.35)*curve((1-t)/.32),u=t*2-1
  to.crossVectors(up,forward)
  line.addScaledVector(forward,pass*(.151-.279*u)).addScaledVector(to,pass*(-.163-.049*u))
  origin.copy(up).addScaledVector(forward,-.1545+.165*u+2.508*u*u)
    .addScaledVector(to,-.0615-3.025*u-3.173*u*u).normalize()
  to.copy(axis).applyQuaternion(tilt)
  origin.lerpVectors(to,origin,pass).normalize()
  tilt.premultiply(parent.setFromUnitVectors(to,origin))
  const carry=hands.heronTransfer??=new HeronTransfer(actor)
  const lift=carry.pose(actor,frame,weight,curve(t/.15)*curve((1-t)/.2),axis,pin)
  for(const c of chains){
    const palm=c.palm,rear=c.side==='L'
    c.palm=rear?left:right
    if(rear&&seat!=null)actor.sword.localToWorld(c.target.set(0,seat,0))
    else c.target.copy(rear?carry.left:pin)
    c.target.sub(pin)
    if(rear)c.target.addScaledVector(axis,-.219*weight)
    c.target.applyQuaternion(tilt).add(pin).add(line)
    c.weight=1
    c.start.copy(c.upper.quaternion);c.mid.copy(c.lower.quaternion);c.end.copy(c.wrist.quaternion)
    c.wrist.quaternion.copy(c.lower.getWorldQuaternion(parent).invert()).multiply(tilt).multiply(carry[c.side])
    c.wrist.updateWorldMatrix(false,true)
    // Carry the elbow plane through the turn instead of reprojecting a
    // deeply bent forearm onto a nearly perpendicular reach.
    plant(c,1,forward,true)
    // Sink the elbows, then take the twist through the forearms so the
    // wrists stay supple and the forward fingers wrap across the pole.
    swivel(c.upper,c.wrist,rear?-2.23*weight:.52*lift-.09*weight)
    swivel(c.lower,c.wrist,(rear?.86:-.9)*weight)
    c.palm=palm
  }
  // The spear hangs from the right hand. Counter its roll at the socket
  // so the blade, tassel and both seats keep their original world paths.
  if(exchange){
    actor.sword.position.applyQuaternion(carry.counter)
    actor.sword.quaternion.premultiply(carry.counter)
    actor.sword.updateWorldMatrix(false,true)
  }
  hands.modified=true
  return true
}
