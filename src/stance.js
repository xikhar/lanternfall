import {Quaternion as Q,Vector3 as V} from 'three'
import {clamp,curve} from './route.js'
import {houses} from './choreography.js'
import {recoverGuard,watchRival} from './heron.js'
import {rearSeat} from './pole-grip.js'

const up=new V(0,1,0),side=new V(1,0,0),along=new V(0,0,1)
const armature=new Q(),roll=new Q(),tilt=new Q(),bias=new Q(),sample=new Q(),inverse=new Q()

// The spear shaft, maul grip and two crescent blades each impose different
// wrist frames. Replace the whole carrying chain from one instant in its
// own guard, retaining the traveling hips and leg poses underneath.
export class Stance{
  constructor(actor){
    this.actor=actor
    this.upper=[]
    this.exchange=(actor.keeper?['Head','LThigh','LFoot']:['Head']).map(name=>({bone:actor.bone(name),raw:new Q()}))
    for(const [name,bone] of actor.bones){
      if(/Thigh|Shin|Foot|Toe|Satchel|Hips/.test(name))continue
      this.upper.push({bone,raw:new Q()})
    }
    this.hips=actor.bone('Hips')
    this.spine=actor.bone('Spine')
    this.clips=new Map()
    const names=actor.keeper?houses.map(x=>x.guard):['Guard','Brace','Draw','Dismiss']
    for(const name of names){
      const action=actor.clips.get(name)
      if(!action)continue
      const clip=action.getClip(),curves=[]
      for(const track of clip.tracks){
        const [joint,type]=track.name.split('.')
        if(type!=='quaternion')continue
        const bone=actor.bone(joint)
        if(!bone||/Thigh|Shin|Foot|Toe|Satchel/.test(joint))continue
        curves.push({bone,curve:track.createInterpolant()})
      }
      this.clips.set(name,{curves,duration:clip.duration})
    }
    this.reset()
  }
  restore(){
    if(!this.modified)return
    for(const k of this.modified)k.bone.quaternion.copy(k.raw)
    this.modified=null
  }
  reset(){
    this.restore()
    this.clock=0
    this.sinceDraw=1
    this.last=null
  }
  sample(pose,g,dt,phase){
    if(!g||g.section.kind==='studio')return
    const actor=this.actor,k=actor.keeper?g.keeper:null
    if(pose==='SilkHeron'&&g.keeper){
      const carry=rearSeat(pose,120*phase)/.5068
      if(carry){
        for(const j of this.exchange)j.raw.copy(j.bone.quaternion)
        this.modified=this.exchange
        recoverGuard(actor,g,carry)
      }
      this.last=null
      return
    }
    const forge=!k&&g.forge&&g.forge.pose!==pose?g.forge:null
    const walking=pose==='WalkBlade'||pose==='RunBlade'||!!forge
    const bow=k&&pose==='Bow',kneel=k&&pose==='Defeat'
    const ready=forge?.pose||(k?k.guardPose:g.act?.name==='brace'?'Brace':'Guard')
    const set=this.clips.get(ready)
    if(!set||(!walking&&!bow&&!kneel&&pose!==ready)){
      this.last=null
      return
    }
    this.modified=this.upper
    if(this.last!==ready)this.clock=0
    this.clock=forge?clamp(forge.age/forge.dur)*set.duration:(this.clock+dt)%set.duration
    this.last=ready
    for(const k of this.upper)k.raw.copy(k.bone.quaternion)
    const axial=pose==='RunBlade'?.48:.27
    this.sinceDraw=forge?0:Math.min(1,this.sinceDraw+dt)
    const gain=k||forge||ready==='Brace'||!walking?1:1-curve(this.sinceDraw/.203)*clamp((g.speed-1.3)*.13,0,.57)
    for(const lane of set.curves){
      sample.fromArray(lane.curve.evaluate(this.clock)).normalize()
      if(lane.bone===this.hips){armature.copy(sample);continue}
      lane.bone.quaternion.slerp(sample,gain)
    }
    const stride=walking?Math.sin(Math.PI*phase*2):0
    const bend=bow?Math.pow(Math.sin(Math.PI*phase),1.62)*.655:
      kneel?curve((phase-.11)/.56)*.62:walking?axial*.193:0
    // Stabilise the grip against the pelvis. A trace of counterrotation,
    // rhythmic heave and forward pitch remains with each push from the toes.
    inverse.copy(this.hips.quaternion).invert()
    armature.slerp(this.hips.quaternion,walking?.153:kneel?.42:0)
    tilt.setFromAxisAngle(side,-bend)
    roll.setFromAxisAngle(along,walking?stride*.032:0)
    bias.setFromAxisAngle(up,walking?-stride*.052:0)
    inverse.multiply(tilt).multiply(roll).multiply(bias).multiply(armature)
    inverse.slerp(armature.identity(),1-gain)
    this.spine.quaternion.premultiply(inverse)
    if(ready==='HeronGuard'&&!bow&&!kneel)watchRival(actor,g,.45)
  }
}
