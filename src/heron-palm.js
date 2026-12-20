import {Quaternion,Vector3} from 'three'
import {clamp,curve} from './route.js'

// Local hinge axes and extensions on the keeper's articulated hand. The
// thumb opposes the fingers. It stays under the shaft until the heel of the
// hand takes it, then lets go last. Both directions use the same movement.
const flex=new Vector3(.69,0,-.724)
const digits=['Index','Middle','Ring','Pinky','Thumb']
const extension=[[1.5,.53,.63],[1.61,.526,.71],[1.59,.43,.63],[1.47,.4,.27]]
const thumb=[[.92,.143,-.082],[.48,-.02,.17],[.072,0,.093]]
// At the start of the pass hold the same thumb opposition as the seated
// grip. Following the loose hand pose here puts the tip inside the wood.
const seat=[
  [.258325,-.051603,.262429,.928297],
  [-.465064,.155844,.001326,.871451],
  [-.128119,.324607,-.233971,.907454]
].map(v=>new Quaternion(...v).normalize())
const palmAngle=.828
const normal=new Vector3(),temp=new Quaternion(),socket=new Quaternion(),look=new Quaternion()

export class HeronTransfer{
  constructor(actor){
    this.saved=[]
    const keep=name=>{
      const bone=actor.bone(name)
      this.saved.push({bone,raw:new Quaternion()})
      return bone
    }
    this.spine=keep('Spine')
    this.head=keep('Head')
    this.fingers=digits.map((digit,i)=>[0,1,2].map(j=>{
      const hinge=i===4?new Vector3(...thumb[j]):flex.clone().multiplyScalar(extension[i][j])
      const angle=hinge.length()
      return {bone:keep('R'+digit+(j+1)),axis:hinge.normalize(),angle}
    }))
    this.L=new Quaternion()
    this.R=new Quaternion()
    this.left=new Vector3()
    this.counter=new Quaternion()
  }
  restore(){
    if(!this.active)return
    for(const item of this.saved)item.bone.quaternion.copy(item.raw)
    this.active=false
  }
  pose(actor,frame,weight,support,axis,pin){
    for(const item of this.saved)item.raw.copy(item.bone.quaternion)
    this.active=true
    const phase=clamp(Math.min((frame-84.5)/9,(105-frame)/7))
    const turn=curve((phase-.14)/.72)
    const lift=curve(phase/.305)*curve((1-phase)/.305)
    for(let i=0;i<5;i++){
      const spread=i===4?curve((phase-.416)/.271)*curve((.968-phase)/.253):
        curve((phase-.15-.029*i)/.261)*curve((.775+.049*i-phase)/.32)
      for(let j=0;j<3;j++){
        const finger=this.fingers[i][j],bone=finger.bone
        if(i===4){
          bone.quaternion.slerp(seat[j],support)
          if(!j)bone.rotateZ(-.068*curve(turn/.166)*curve((.358-turn)/.131))
        }
        bone.rotateOnAxis(finger.axis,finger.angle*spread)
      }
    }
    // Turn around the palm normal with the spear tangent to its surface.
    // Conjugate the inverse into the socket to preserve both the tip and
    // the axial position of the grip, even while the hands are sliding.
    const wrist=actor.bone('RHand')
    wrist.getWorldPosition(normal).sub(pin).projectOnPlane(axis).normalize().applyAxisAngle(axis,palmAngle)
    wrist.getWorldQuaternion(this.R)
    actor.bone('LGrip').getWorldPosition(this.left)
    actor.bone('LHand').getWorldQuaternion(this.L).premultiply(temp.setFromAxisAngle(axis,1.1*weight))
    actor.sword.getWorldQuaternion(socket)
    // Bring the knuckles over only as the grip closes. Turning them
    // earlier kinks the wrist when the spear is still rising.
    const roll=(-.47+.58*turn*(1-lift))*weight-2*palmAngle*turn+1.13*lift
    look.setFromAxisAngle(normal,Math.PI*turn).premultiply(temp.setFromAxisAngle(axis,roll))
    this.R.premultiply(look)
    this.counter.copy(socket).invert().multiply(look.invert()).multiply(socket)

    // Take the weight on the forward leg without turning the mask away.
    const lean=weight*weight
    this.head.getWorldQuaternion(look)
    this.spine.rotateZ(-.11*lean).rotateY(-.16*lean).rotateX(-.05*lean)
    this.spine.updateWorldMatrix(false,true)
    this.head.quaternion.copy(this.head.parent.getWorldQuaternion(temp).invert()).multiply(look)
    this.head.rotateY(-.05*lean).rotateX(-.01*lean).rotateZ(.048*lean)
    // Lift and turn the beak clear as the cuff comes back across the face.
    const clear=curve((frame-100)/7)*curve((114.5-frame)/5.1)
    this.head.rotateX(.18*clear).rotateY(.265*clear)
    this.head.updateWorldMatrix(false,true)
    return lift
  }
}
