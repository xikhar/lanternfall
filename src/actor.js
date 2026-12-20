import {Stride} from './stride.js'
import {fitPortrait} from './neck-fit.js'
import {LinePose} from './line-pose.js'
import {Poise} from './poise.js'
import {expression} from './expression.js'
import {Stance} from './stance.js'
import {Jian,loadJian} from './jian.js'
import {cuff} from './cuff.js'
import {JianGrip} from './jian-grip.js'
import {detailHands} from './hand-detail.js'
import {loadRegalia,Regalia} from './regalia.js'
import {Flow,matchedPhase} from './flow.js'
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {clamp,mix,curve,local,angleDelta} from './route.js'
import {Drapery} from './drapery.js'
import {styleHair} from './hair-silk.js'
import {Footwork,strideRate} from './footwork.js'
import {track,houses} from './choreography.js'
import {HandContact} from './arms.js'
import {IronPose} from './iron-pose.js'
import {AirPose} from './airy.js'
import {slidePhase} from './parkour.js'
import {swingPhase} from './swing.js'
import {actionPhase,unwind} from './performance.js'
export async function loadActors(lightweight=false){
  const loader=new GLTFLoader()
  const load=n=>loader.loadAsync('models/'+n+'.glb')
  const figure=n=>lightweight?load(n+'-light').catch(()=>load(n)):load(n)
  const [courier,keeper,relics,regalia,jian]=await Promise.all([
    figure('courier'),figure('keeper'),load('relics'),loadRegalia(lightweight),loadJian()
  ])
  return {courier,keeper,relics:relics.scene,regalia,jian,lightweight}
}
// SkeletonUtils clones a new palette per layer. Cloth, skin, hair and
// rigid armor are independently removable but usually bind to one rig.
// Reuse its GPU bone texture only when both order and bind space agree.
export function shareSkinning(root){
  const palettes=[]
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const s=mesh.skeleton
    const match=palettes.find(p=>p===s||p.bones.length===s.bones.length&&
      p.bones.every((b,i)=>b===s.bones[i]&&p.boneInverses[i].equals(s.boneInverses[i])))
    if(match)mesh.skeleton=match
    else palettes.push(s)
  })
}
export class Actor{
  constructor(bundle,keeper=false){
    this.keeper=keeper
    const data=keeper?bundle.keeper:bundle.courier
    const body=clone(data.scene)
    const root=this.root=new T.Group()
    root.name=keeper?'Gate keeper':'Lantern courier'
    root.add(body)
    this.body=body
    this.skins=[]
    this.bones=new Map()
    const mats=new Map()
    body.traverse(o=>{
      if(o.isBone)this.bones.set(o.name,o)
      if(!o.isMesh)return
      const tag=o.userData.assemblyLayer
      o.frustumCulled=false
      this.skins.push(o)
      if(['Jacket','Sash','Trousers','CuffL','Ponytail','Robe','Tunic','SockR'].includes(tag))o.geometry=o.geometry.clone()
      const key=o.material.name+'_'+tag
      if(!mats.has(key)){
        const m=o.material.clone()
        m.side=T.DoubleSide
        if(o.userData.premium&&!keeper){
          if(tag==='Trousers'||tag==='Sash')m.color.setRGB(.52,1.42,2.89)
          if(tag==='Jacket')m.color.setRGB(1.22,1.305,1.05)
          if(tag.startsWith('Boot'))m.color.setRGB(.67,.71,.74)
        }
        if(!o.userData.premium&&tag==='Trousers')m.color.setRGB(.40,1.13,2.21)
        if(!o.userData.premium&&tag==='Jacket')m.color.setRGB(.91,1.27,1.08)
        if(!o.userData.premium&&(tag==='BootR'||tag==='BootL'))m.color.setRGB(.52,.74,.82)
        if(!o.userData.premium&&tag==='Satchel')m.color.setRGB(.78,.86,.92)
        if(o.userData.isHair)m.roughness=.52
        m.userData.day=m.color.clone()
        mats.set(key,m)
      }
      o.material=mats.get(key)
      if(!keeper&&o.userData.isHair)styleHair(o,bundle.lightweight)
    })
    this.materials=[...mats.values()]
    if(!keeper)detailHands(this.skins)
    this.face=expression(this.skins.find(m=>m.userData.assemblyLayer==='Skull'))
    this.swapGrip=keeper&&this.skins.some(o=>o.userData.premium)
    this.mixer=new T.AnimationMixer(body)
    this.clips=new Map()
    for(let clip of data.animations){
      const a=this.mixer.clipAction(clip)
      if(!track[clip.name]?.loop){a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true}
      this.clips.set(clip.name,a)
    }
    this.jian=new Jian(bundle.jian)
    this.sword=this.jian.root
    this.bone('Sword').add(this.sword)
    this.cuff=keeper?null:cuff(this.bone('RForearm'))
    if(this.cuff)this.cuff.position.y=this.bone('RHand').position.length()-.034
    this.drape=new Drapery(this,this.skins)
    this.feet=new Footwork(this)
    this.hands=new HandContact(this)
    this.air=new AirPose(this)
    this.fit(false,true,false)
    this.flow=new Flow(this)
    this.stance=new Stance(this)
    this.poise=new Poise(this)
    this.hilt=this.poise.grasp?new JianGrip(this.bones,this.poise.grasp):null
    this.stride=new Stride(this)
    this.linePose=new LinePose(this)
    this.regalia=keeper&&bundle.regalia?new Regalia(this,bundle.regalia):null
    shareSkinning(root)
    fitPortrait(root,keeper,this.drape.chains)
    this.play('Idle')
  }
  fit(base=false,hair=true,drawn=false){
    this.base=base;this.hair=hair
    for(let m of this.skins){
      const d=m.userData
      m.visible=d.isHair?hair:d.assemblyLayer==='Skull'||base===!!d.defaultHidden
    }
    for(let o of this.root.children)if(o.userData.ribbon)o.visible=o.userData.isHair?hair:!base
    this.sword.visible=drawn&&!base
    if(this.cuff)this.cuff.visible=!base
  }
  bone(name){return this.bones.get(name)}
  grip(out){return this.bone('RGrip').getWorldPosition(out)}
  tip(out){return this.sword.localToWorld(out.set(0,this.regalia?.tipLength??1.19,0))}
  reset(){
    this.iron?.restore()
    this.hands.reset()
    this.hilt?.reset()
    this.feet.restore();this.feet.reset()
    this.air.reset()
    this.flow.reset()
    this.linePose.restore()
    this.stride.reset()
    this.poise.reset()
    this.stance.reset()
    this.face?.reset()
    this.drape.ready=false;this.key=null;this.spinning=null
    this.mixer.stopAllAction()
    this.active=null;this.lastKeeper=null;this.name=null;this.gaitSpeed=undefined
  }
  play(name,token=null){
    if(this.name===name&&this.key===token)return
    const a=this.clips.get(name)
    if(!a)return
    const landing=this.name==='FlipLand'||this.name==='Land'
    const phase=landing&&name.startsWith('Run')?(this.feet.runPhase||0):
      matchedPhase(this.active,this.name,name,this.regalia?.id??-1)
    this.flow.seed(name,token,this.name)
    if(this.active)this.active.stop()
    a.stopFading().reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play()
    a.time=phase*a.getClip().duration
    this.active=a;this.name=name;this.key=token
  }
  pose(dt,time,pose,speed=1,key=null,hook=null,reach=0,mock=0,g=null,preview=null,lockedPhase=null){
    this.iron?.restore()
    this.hands.restore()
    this.hilt?.restore()
    this.feet.restore()
    this.air.restore()
    this.flow.restore()
    this.linePose.restore()
    this.stride.restore()
    this.poise.restore()
    this.stance.restore()
    this.play(pose,key)
    // Locked clips sample the very same clock as contacts and invulnerability,
    // even when a draw spans more than one simulation step.
    const transit=!this.keeper?g?.traverse:null,act=!this.keeper?g?.act:null
    const keeper=this.keeper?g?.keeper:null
    let phase=transit?.t??(act&&!track[pose]?.loop?actionPhase(act):null)
    if(act?.slide)phase=slidePhase(g,act)
    if(!this.keeper&&g?.jumpMotion?.pose===pose)phase=g.jumpMotion.t
    if(!this.keeper&&g?.forge?.pose===pose)phase=g.forge.age/g.forge.dur
    if(!this.keeper&&g?.flight){
      const f=g.flight
      if(pose==='Hook'||pose==='Swing'||pose==='Release')phase=swingPhase(f,pose)
      // Drive the return from the physical arc. At the turnarounds both
      // halves converge at the exact same tucked or outstretched key.
      if(pose==='SwingHold'){
        const q=Math.atan2(Math.abs(f.omega),Math.sqrt(13.6/f.radius)*f.angle)/(2*Math.PI)
        phase=f.omega<0?q:1-q
      }
    }
    if(pose==='Land'&&!this.keeper&&g?.landing>0)phase=1-g.landing/.28
    if(!this.keeper&&g?.move?.pose===pose){
      phase=g.move.t
      if(pose==='Flip'&&g.move.mid)phase=.107+.797*phase
    }
    if(g?.pair)phase=g.pair.t
    else if(keeper?.attack?.active)phase=Math.max(0,keeper.attack.age-(g.catchLag||0))/keeper.attack.duration
    else if(keeper&&['bow','aim','slash','surge','stun'].includes(keeper.state))phase=keeper.elapsed/keeper.duration
    if(this.spinning&&key===this.spinning)phase=unwind(key,this.spinAge,track[pose].hits.at(-1)[2])
    if(lockedPhase!=null)phase=lockedPhase
    if(phase!=null)this.active.time=clamp(phase)*this.active.getClip().duration
    this.active.setEffectiveTimeScale(phase!=null?0:speed)
    this.mixer.update(dt)
    this.stance.sample(pose,g,dt,this.active.time/this.active.getClip().duration)
    this.poise.sample(pose,g,dt,this.active.time/this.active.getClip().duration)
    this.stride.sample(pose,g,dt,this.active.time/this.active.getClip().duration)
    this.linePose.sample(pose,g)
    if(hook&&g.flight.flipping&&pose==='Hook')this.hands.orientCast()
    this.flow.sample(this.mixer,this.active,dt,speed,!g||g.section?.kind==='studio'||!!preview)
    this.air.apply(g,dt,phase??0)
    this.root.updateMatrixWorld(true)
    this.phase=this.active.time/this.active.getClip().duration
    this.face?.update(dt,time,pose,this.phase,lockedPhase!=null,this.poise?.signals)
    this.support=this.feet.update(g,dt,{pose:pose.replace(/Blade$/,''),phase:this.phase,speed:this.keeper?(this.keeperSpeed||0):(g?.speed||0),
      grounded:this.keeper?(!keeper||keeper.y<=g.section.y+.022):!!g?.grounded&&pose!=='Slide',preview:!g})
    this.flow.holdLegs(dt,this.feet)
    this.hands.update(g,preview)
    const groundedMaul=pose==='SilkIron'&&g?.pair?.pose===pose&&!!g.pair.origin
    if(hook&&reach>0){
      const two=curve((g.flight.age-g.flight.grab+.097)/.372)
      this.hands.cable(hook,reach,two,g.flight)
    }else if(keeper?.style>=2)this.hands.shaft(keeper.style,dt,!!g&&!g.pair?.preview&&g.section?.kind!=='studio',groundedMaul)
    else if(this.hilt)this.hilt.sample(pose,this.phase,g,dt,!g||g.section?.kind==='studio'||!!preview)
    if(groundedMaul){
      this.iron??=new IronPose(this)
      this.iron.apply(g)
    }else if(keeper?.style===2&&g.fight&&!g.pair&&(pose==='IronSweep'||g.act?.pose==='Cross')){
      this.iron??=new IronPose(this)
      this.iron.guard(g)
    }
    // During the one-hand counter the visible wrist is the outgoing pose.
    // A hilt roll would instead seed the next step from its unturned arm.
    if(this.hands.modified||this.hilt?.modified||this.iron?.dirty)this.flow.holdArms(dt,!!hook&&reach>0,!!this.hilt?.modified&&!this.iron?.dirty)
    this.drape.update(dt,time,-this.root.rotation.y,false,mock,g)
    this.sword.updateWorldMatrix(true,true)
    this.regalia?.update(dt,time,this.flash||0)
    const forge=!this.keeper&&g?.forge
    this.jian.reveal(forge?.pose||pose,forge?clamp(forge.age/forge.dur):this.phase)
    this.jian.update(dt,time,this)
  }
  grade(warm,blink){
    const w=clamp(warm)
    for(let m of this.materials){
      const c=m.userData.day
      m.color.setRGB(c.r*mix(1,1.05,w),c.g*mix(1,1.04,w),c.b*mix(1,.98,w))
      m.emissive.setRGB(blink*.022,blink*.006,blink*.0024)
    }
  }
  update(g,dt,warm=0){
    const k=this.keeper?g.keeper:null
    this.root.visible=!this.keeper||!!k
    if(!this.root.visible)return
    const a=this.keeper?k:g.p
    const speed=k?(this.lastKeeper===k&&dt>0?Math.hypot(a.x-this.root.position.x,a.z-this.root.position.z)/dt:0):g.speed
    const scale=k?houses[k.style??k.level-1]?.scale||1:1
    if(k){
      this.regalia?.equip(k.style??k.level-1)
      this.keeperSpeed=speed
    }
    const oldX=this.root.position.x,oldZ=this.root.position.z
    const vx=k&&dt>0?(a.x-oldX)/dt:a.vx||0,vz=k&&dt>0?(a.z-oldZ)/dt:a.vz||0
    const dot=(vx*Math.sin(a.face)-vz*Math.cos(a.face))/Math.max(.001,Math.hypot(vx,vz))
    this.lastKeeper=k
    this.root.position.copy(a);this.root.rotation.y=-a.face
    let pose=k?g.enemyAnim:g.anim
    // A single high-speed frame caused by separating two bodies can
    // otherwise launch and abandon a running stride between walk plants.
    const gait=pose==='Run'||pose==='Walk'
    this.gaitSpeed=gait&&this.gaitSpeed!=null?
      mix(this.gaitSpeed,speed,1-Math.exp(-28*dt)):gait?speed:undefined
    if(k&&pose==='Walk'){
      const running=this.name==='RunBlade'||this.name==='Run'
      const idle=this.name?.endsWith('Guard')
      pose=this.gaitSpeed>(running?2.99:3.62)*scale?'Run':speed<(idle?.63:.23)*scale?k.guardPose:'Walk'
    }else if(gait&&g.fight){
      pose=this.gaitSpeed>(this.name==='RunBlade'?3.31:3.81)?'Run':'Walk'
    }
    if(!k&&g.section?.kind!=='studio'&&(pose==='Whirl'||pose==='WhirlL')&&g.act?.source){
      this.spinning=g.act;this.spinAge=g.act.age
    }else if(!k&&pose==='Guard'&&this.spinning&&!g.act&&!g.pair&&this.phase<.9999){
      this.spinAge+=dt
      pose=this.spinning.pose
    }else this.spinning=null
    if(!k&&pose==='Guard'){
      // Follow the last strike only while the player is neutral. The next
      // combat or movement input interrupts this as freely as idle.
      if(this.name?.endsWith('Exit')&&this.phase<.9999)pose=this.name
      else if(this.phase>.78&&this.clips.has(this.name+'Exit'))pose=this.name+'Exit'
    }
    if(k&&pose&&(pose.endsWith('Stun')||pose.endsWith('Flinch'))&&!this.clips.has(pose))pose='Hurt'
    if((g.fight||g.forge||k)&&(pose==='Run'||pose==='Walk')&&this.clips.has(pose+'Blade'))pose+='Blade'
    if(!this.clips.has(pose))pose=pose.startsWith('Blade')?'Guard':pose==='Slide'?'Roll':pose==='SwingHold'?'Swing':k?'Guard':'Glide'
    this.sword.visible=!this.base&&(!!k||g.wield||!!g.forge||!!track[g.act?.pose]?.blade)
    const blink=k?clamp(k.flash*8-.32):g.act?.name==='hurt'?clamp(1-g.act.age*4):0
    this.flash=blink*.14;this.grade(warm,blink)
    const f=g.flight
    let key=g.pair||(k?(k.attack?.active?k.attack:k.motionId??k.state):g.traverse||g.act||g.jumpMotion||g.move||g.forge),rate=1
    if(!k&&f&&(pose==='Hook'||pose==='Release'))key=f
    if(track[pose]?.loop)key=null
    const clip=this.clips.get(pose)
    if(!k&&g.move&&pose===g.move.pose)rate=clip.getClip().duration/g.move.dur
    else if(!k&&g.jumpMotion?.pose===pose)rate=clip.getClip().duration/g.jumpMotion.dur
    else if(g.traverse&&!k&&g.traverse.pose!=='Ledge')rate=clip.getClip().duration/g.traverse.dur
    else if(g.act&&!k&&!track[pose]?.loop)rate=clip.getClip().duration/g.act.dur
    else if(k?.attack?.active)rate=clip.getClip().duration/k.attack.duration
    else if(k&&['slash','aim','bow','surge'].includes(k.state))rate=clip.getClip().duration/k.duration
    else if(pose.startsWith('Run')||pose.startsWith('Walk'))rate=strideRate(pose,speed,scale,dot)
    else if(pose==='Swing')rate=1.06
    this.root.scale.setScalar(scale)
    const holding=!k&&f?.mode==='tether'&&!f.plant
    const reach=!holding?0:f.leg?curve(f.age/(f.flipping?.17:f.cast+.060)):
      curve((f.age-f.load-.024)/(f.cast-f.load-.082))
    this.pose(dt,g.time,pose,rate,this.spinning||key,holding?g.anchor:null,reach,0,g)
    // Tell the next takeoff which foot was actually supporting this stride.
    // This is a visual choice only. Both leads use the same trajectory.
    if(!k&&pose==='Run'&&this.clips.has('JumpLoadL')){
      g.strideHint={phase:this.phase,time:g.time,hz:rate/clip.getClip().duration}
    }
    if(!k&&pose==='Start'&&this.phase>.273&&this.clips.has('JumpLoadL')){
      g.strideHint={phase:.92,time:g.time,hz:0}
    }
    if(!k&&pose.startsWith('JumpLand')&&this.clips.has('JumpLoadL')){
      const sameLead=this.phase<.66
      g.strideHint={phase:(pose==='JumpLandL')===sameLead?.87:.41,time:g.time,hz:0}
    }
  }
}
