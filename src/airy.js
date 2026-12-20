import {Quaternion, Vector3} from 'three'
import {clamp,curve,ease,angleDelta,local,height} from './route.js'
const pivot=new Vector3(0,.895,0)
const x=new Vector3(1,0,0),axis=new Vector3(),rot=new Quaternion(),parent=new Quaternion()
const loop=t=>Math.sin(Math.PI*clamp(t))
function addTurn(joint,dir,radians){
  joint.parent.getWorldQuaternion(parent).invert()
  axis.copy(dir).applyQuaternion(parent)
  joint.quaternion.premultiply(rot.setFromAxisAngle(axis,radians))
  joint.updateWorldMatrix(false,true)
}

// Sling tension rotates the torso around the pelvis. The right leg leads the
// kick and the free leg follows later. Local authored knuckle, foot roll and
// wrist rotations remain intact. Save FK before writing an additive offset.
export class AirPose{
  constructor(actor){
    this.actor=actor
    this.channels=['RThigh','RShin','LThigh','LShin','RUpperArm','RForearm'].map(name=>({
      bone:actor.bone(name),fk:new Quaternion()
    }))
    this.reset()
  }
  restore(){
    if(!this.modified)return
    for(let channel of this.channels)channel.bone.quaternion.copy(channel.fk)
    this.modified=false
  }
  reset(){
    this.restore()
    this.pitch=this.bank=this.turn=0
    this.actor.body.rotation.set(0,0,0);this.actor.body.position.set(0,0,0)
  }
  apply(g,dt,phase=0){
    if(!this.actor.keeper&&g?.act?.slide){
      this.reset()
      const s=g.section,p=g.p
      if(['ropeway','bridge','split','ship'].includes(s.kind)){
        const {u,v,y}=local(s,p,g.time)
        const slope=clamp((height(s,u,v+.32,y)-height(s,u,v-.32,y))/.64,-.45,.45)
        const gain=clamp(Math.min(phase/.16,(1-phase)/.11))
        const phi=s.yaw-p.face
        axis.set(-Math.sin(phi)*slope*gain,1,Math.cos(phi)*slope*gain).normalize()
        this.actor.body.quaternion.setFromUnitVectors(x.set(0,1,0),axis)
        this.actor.body.position.y=.004*gain
      }
      return
    }
    if(this.actor.keeper||!g?.flight){
      // Finish rotating over the leading foot instead of snapping a tilted
      // body to identity as soon as simulation reports a landing.
      if(!this.actor.keeper&&g&&g.grounded&&dt>0&&Math.abs(this.pitch)+Math.abs(this.bank)+Math.abs(this.turn)>.0003){
        const d=Math.exp(-25*dt),body=this.actor.body
        this.pitch*=d;this.bank*=d;this.turn*=d
        body.rotation.set(this.pitch,this.turn,this.bank,'YXZ')
        body.position.copy(pivot).applyQuaternion(body.quaternion).negate().add(pivot)
      }else this.reset()
      return
    }
    const {flight:f,p}=g,active=f.mode==='tether'
    const t=f.t
    const launch=f.age-(f.load||0)
    const cast=active?curve(launch/.49):1-curve(t/.17)
    const tension=active?curve(launch/.54)*loop((t+.11)/1.23)*clamp(Math.abs(f.omega)/1.33):0
    const rise=active?curve((t-.4)/.47):1-curve(t/.13)
    const body=this.actor.body
    const twist=clamp(angleDelta(f.inFace,p.face),-1,1)
    const settle=active?1:1-curve((t-.64)/.28)
    const airborne=!active?Math.sin(Math.PI*clamp(t/.92)):0
    const rolling=g.move?.pose==='Flip'
    const pitch=rolling?0:cast*(-.091+.238*rise)-.189*airborne
    const bank=rolling?0:cast*(-.128-.185*twist)+.121*airborne-f.lean*.169*settle
    const yaw=rolling?0:cast*(.13+twist*.25)+airborne*.17
    this.pitch=ease(this.pitch,pitch,15,dt)
    this.bank=ease(this.bank,bank,14,dt)
    this.turn=ease(this.turn,yaw,12,dt)
    body.rotation.set(this.pitch,this.turn,this.bank,'YXZ')
    body.position.copy(pivot).applyQuaternion(body.quaternion).negate().add(pivot)
    this.actor.root.updateMatrixWorld(true)
    if(active){
      for(const c of this.channels)c.fk.copy(c.bone.quaternion)
      this.modified=true
      const [rt,rs,lt,ls]=this.channels
      const right=x.set(1,0,0).applyQuaternion(this.actor.root.quaternion)
      addTurn(rt.bone,right,.16*tension+.025*rise)
      addTurn(rs.bone,right,-.145*tension)
      addTurn(lt.bone,right,-.075*tension+rise*.089)
      addTurn(ls.bone,right,-.184*tension)
    }
  }
}
