import {dressForNight} from './actor-light.js'
import {DuetView} from './duet-view.js'
import {portraitPoint} from './neck-fit.js'
import * as T from 'three'
import {Actor} from './actor.js'
import {Batch,shade} from './batch.js'
import {GOLD,BRONZE,JADE,DARK,RUST,lantern,garland,rail,column} from './kit.js'
import {clamp,TAU,PI,seed} from './route.js'
import {haloMap} from './tether.js'
import {track,clipNames} from './choreography.js'
import {hasDuel} from './contact.js'
import {previewHold} from './parkour.js'
import {RigLens} from './rig-lens.js'
import {Silhouette} from './shadow.js'
import {sourceRanges,sampleSource,timeAtPhase} from './source-clock.js'

export const studyClips=clipNames
function stage(mats,scene){
  const b=new Batch(mats,36845)
  b.lathe('stone',0x35424c,0,0,0,[[-.45,1.47],[-.21,1.46],[-.16,1.56],[-.075,1.56],[-.051,1.49],[0,1.47],[0,.0001]],88)
  for(let r of [.77,.83,1.36,1.39,1.443]){
    b.lathe('metal',0xdb9750,0,.003,0,[[0,r],[0,r+.007]],96)
  }
  for(let i=0;i<20;i++){
    b.frame(0,0,0,TAU*i/20,()=>{
      const r=i%5===0?.103:.043
      b.quad('metal',BRONZE,[0,.003,1.3+r*.31],[r*.43,.003,1.27],[0,.003,1.24-r],[r*-.43,.003,1.27])
    })
  }
  b.lathe('metal',BRONZE,0,0,0,[[-.09,1.566],[-.068,1.567]],88)
  for(let i=0;i<12;i++){
    b.frame(0,0,0,TAU*i/12,()=>{
      const r=6.7
      column(b,0,-.82,r,5,.14,DARK)
      for(let k=0;k<10;k++){
        let x=3.47*(k+.5)/10
        const y=x*Math.tan(PI/12)
        b.box('wood',0x23191d,x,1.13,r-y,.056,4.76,.069)
        if(i%2===0)b.box('light',shade(0xd47936,.073),x+.176,1.14,r-y+.08,.294,3.52,.03)
      }
      b.beam('wood',RUST,[0,.35,r],[3.4,.35,r-.91],.112,.126)
      b.beam('wood',RUST,[0,2.41,r],[3.4,2.41,r-.91],.145,.126)
      lantern(b,1.36,1.74+(i%3)*.31,r-1.24,.255,{tall:true,paper:i%2===0})
      lantern(b,2.37,.57+(i%2)*.61,r-1.29,.126,{paper:true})
    })
  }
  const room=b.finish('Costume pavilion')
  scene.add(room)
  const rand=seed(787),dust=new Float32Array(270*3)
  for(let i=0;i<dust.length;i+=3){
    dust[i]=rand()*7-3.5;dust[i+1]=rand()*3.4;dust[i+2]=rand()*6-3
  }
  let geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(dust,3))
  let specks=new T.Points(geo,new T.PointsMaterial({color:0xffb457,size:.015,transparent:true,opacity:.54,depthWrite:false,map:haloMap(),blending:T.AdditiveBlending}))
  scene.add(specks)
  return specks
}
const cooldown=new T.Color(0x17253a)
export class Studio{
  constructor(bundle,mats,display){
    this.display=display
    this.scene=new T.Scene()
    this.scene.background=cooldown
    this.scene.environment=display.scene.environment
    this.scene.environmentIntensity=.52
    this.camera=new T.PerspectiveCamera(31,1,.035,32)
    this.current=0;this.clip='Idle';this.hair=true;this.base=false;this.wind=false
    this.speed=1;this.angle=.36;this.zoom=1;this.tilt=.034
    this.joints=false;this.volumes=false;this.ik=true;this.focus='Figure'
    this.plane={x:0,y:0,z:0,w:4,l:36,cos:1,sin:0,kind:'studio'}
    this.aim=new T.Vector3()
    this.frame=mats.frame
    this.specks=stage(mats,this.scene)
    this.actors=[new Actor(bundle),new Actor(bundle,true)]
    this.overlays=this.actors.map(o=>new RigLens(this.scene,o))
    this.shade=new Silhouette(mats,this.actors)
    for(let a of this.actors){
      dressForNight(a,mats)
      this.scene.add(a.root)
      a.root.rotation.y=PI
    }
    const light=(color,amount,x,y,z)=>{
      const m=new T.DirectionalLight(color,amount)
      m.position.set(x,y,z)
      this.scene.add(m)
    }
    this.scene.add(new T.HemisphereLight(0xe1ebff,0xe1a37d,1.18))
    light(0xffe0af,1.78,-2,3,3)
    light(0x76bfff,2.32,1.2,2,-3)
    light(0xff954d,.92,-1,1,-1)
    this.rim=new T.PointLight(0xffc177,1.12,3,2);this.rim.position.set(1.61,1.37,.18);this.scene.add(this.rim)
    this.time=0;this.auto=true;this.next()
  }
  get paired(){return this.current===2}
  get actor(){return this.actors[this.paired?0:this.current]}
  get actions(){
    return clipNames.filter(name=>this.actor.clips.has(name)&&!!track[name].paired===this.paired&&
      (!this.paired||this.actors[1].clips.has(name)&&hasDuel(name)))
  }
  // A shared clip name does not mean both rigs drew on the same film.
  // The optical gestures and the two measured idles belong to the courier.
  get source(){
    const r=sourceRanges[this.clip]
    return this.current===1&&(r?.kind==='gesture'||r?.kind==='poise')?undefined:r
  }
  // Native takes are authored at 60 Hz. Reconstruct the integer span
  // before stepping so a float32 GLB endpoint cannot add a phantom frame.
  get duration(){
    if(this.clip==='Blossom')return track.Blossom.duration
    return this.source?.seconds??Math.round(this.actor.active.getClip().duration*60)/60
  }
  get elapsed(){return this.paired?this.duet.time:this.playhead}
  get phase(){return this.elapsed/this.duration}
  get clipPhase(){return sampleSource(this.source,this.elapsed)??this.phase}
  get fps(){return this.source?.fps??60}
  get frameNumber(){return (this.source?.start??0)+this.fps*this.elapsed}
  timelineAt(phase){
    return this.source?timeAtPhase(this.source,phase)/this.duration:phase
  }
  switchTo(index){
    if(this.current===index)return
    this.display.sound?.endRehearsal?.()
    this.current=index
    this.speed=this.lastSpeed||1
    this.reset()
    if(this.paired)this.clip='SilkChain'
    this.next()
  }
  next(){
    if(!this.actions.includes(this.clip))this.clip=this.paired?'SilkChain':'Idle'
    if(this.lastClip!==this.clip||this.lastActor!==this.current){
      this.playhead=0
      if(this.solo)this.display.sound?.endRehearsal?.()
      this.solo=this.current===0&&this.clip==='PetalStorm'?{
        section:this.plane,events:[],fight:true,
        act:{pose:this.clip,dur:track[this.clip].duration,count:2}
      }:null
    }
    this.lastClip=this.clip;this.lastActor=this.current
    for(const [i,a] of this.actors.entries()){
      a.root.visible=this.paired||a===this.actor
      this.overlays[i].lines.visible=false
      if(!a.root.visible)continue
      const pattern=this.clip
      const outfit=track[pattern].rival??track[pattern].style??0
      a.regalia?.equip(outfit)
      a.fit(this.base,this.hair,track[this.clip].blade)
      if(this.paired||a.key||a.name!==this.clip)a.reset()
      a.root.position.set(0,0,0);a.root.rotation.y=PI;a.root.scale.setScalar(1)
      a.play(this.clip)
      a.active.clampWhenFinished=false
      a.active.setLoop(T.LoopRepeat,Infinity)
      a.active.enabled=true;a.active.paused=false
      a.drape.ready=false
    }
    if(this.paired){
      if(!this.duet)this.duet=new DuetView(this,this.display)
      if(this.clip===this.duet.sim.pair?.pose)this.duet.scrub(this.phase)
      else this.duet.start(this.clip)
    }
  }
  reset(){
    this.tilt=.034;this.angle=this.paired?1.21:this.current?-.28:.37
    this.auto=true;this.zoom=1;this.focus='Figure'
  }
  scrub(value){
    this.speed=0
    if(this.paired){this.duet.scrub(value);return}
    if(this.solo)this.display.sound?.endRehearsal?.()
    this.actor.hands.reset();this.actor.feet.restore();this.actor.feet.reset()
    this.playhead=clamp(value)*this.duration
    this.actor.active.time=this.clipPhase*this.actor.active.getClip().duration
    this.actor.drape.ready=false
  }
  stepFrame(direction){
    // A gesture can begin between film frames. Select the neighboring
    // integer sample on the original timeline and retain fractional ends.
    const f=this.frameNumber
    const target=direction<0?Math.ceil(f-1e-5)-1:Math.floor(f+1e-5)+1
    const span=this.fps*this.duration,offset=target-(this.source?.start??0)
    this.scrub(offset>=span-1e-5?1:clamp(offset/span))
  }
  soloSound(from,dt){
    const sound=this.display.sound
    if(!sound||!this.solo)return
    if(!(this.speed>0)||document.hidden){sound.endRehearsal?.();return}
    // Only forward playback may cross a hit. A scrub sets the playhead
    // directly, so skipping over a flash cannot replay an earlier impact.
    const {act,events}=this.solo
    act.age=this.playhead
    act.previewSpeed=this.speed
    events.length=0
    const start=from>act.age?0:from
    for(const mark of track[act.pose].markers){
      if(mark.event==='storm')continue
      const at=this.timelineAt(mark.at)*this.duration
      if(start<at&&act.age>=at)events.push({type:mark.event,pose:act.pose,power:act.count,
        frame:Math.round(this.source.start+at*this.fps)})
    }
    sound.rehearse?.(this.solo,dt,events)
  }
  draw(dt,controls,renderer){
    const actor=this.actor
    const touch=innerWidth<755||innerHeight<520
    if(controls.look.x||controls.look.y){
      this.auto=false
      this.angle+=controls.look.x
      this.tilt=clamp(this.tilt+controls.look.y,-.44,.53)
      controls.look.x=controls.look.y=0
    }
    if(this.paired)return this.duet.draw(dt,renderer)
    this.frame.duel.value=0
    if(this.auto)this.angle+=dt*.204
    this.time+=dt
    this.frame.clock.value=this.time
    this.frame.primary.value.set(0,.05,0)
    this.frame.secondary.value.set(0,-90,0)
    this.frame.beacon.value.set(0,-90,0)
    const clip=this.clip,info=track[clip]
    const active=this.wind?6.4:clip.startsWith('Run')?3.9:0
    const duration=this.duration,step=dt*this.speed
    const from=this.playhead,target=from+step
    this.playhead=target>duration+1e-8?target%duration:target>=duration-1e-10?duration:target
    if(this.solo)this.soloSound(from,dt)
    const fraction=this.clipPhase
    const contact=this.ik&&info.lock?previewHold(clip,fraction):null
    const speed=clip.startsWith('Run')?5.7:clip.startsWith('Walk')?1.6:0
    this.plane.z-=speed*step
    const sim=this.ik&&!['Free','Tuck','Lead knee','Kneel','Hang','Wall','Glide'].includes(info.feet)?
      {section:this.plane,time:this.time,grounded:true,speed}:null
    actor.pose(this.speed===0&&!this.wind?0:dt,this.time,clip,this.speed,null,null,0,active,sim,contact,fraction)
    this.overlays[this.current].update(this.joints,this.volumes)
    this.specks.rotation.y=this.time*.052
    const screen=innerWidth/innerHeight
    const c=this.camera
    c.aspect=screen
    c.clearViewOffset()
    const far=['Swing','Hook','SwingHold','Release','Blossom','Finish','Windup','Glide','Flip','DriftL','DriftR'].includes(clip)||actor.regalia?.id>0
    const y=(far?1.061:.94)+clamp((this.zoom-1)/1.3)*.53
    const aim=this.aim.set(0,y,0)
    let size=4.26*(actor.regalia?.id>0?1.68:far?1.22:1)
    if(this.focus!=='Figure'){
      if(this.focus==='Face')portraitPoint(actor,aim,.088)
      else actor.bone(this.focus==='Hand'?'RGrip':'RFoot').getWorldPosition(aim)
      size=this.focus==='Face'?1.12:this.focus==='Foot'?1.31:.95
    }
    const d=size/this.zoom*(touch&&screen<1?1.64:touch?1.2:1)
    c.position.set(d*Math.sin(this.angle)*Math.cos(this.tilt),d*Math.sin(this.tilt),d*Math.cos(this.angle)*Math.cos(this.tilt)).add(aim)
    c.lookAt(aim)
    const portrait=screen<1&&touch
    const shift=portrait?0:Math.min(.25,(touch?246:Math.max(312,innerWidth*.30))/innerWidth*.5)
    c.setViewOffset(innerWidth,innerHeight,shift*innerWidth,portrait?innerHeight*.185:0,innerWidth,innerHeight)
    c.near=Math.max(.035,d-3.15)
    c.updateProjectionMatrix()
    this.shade.draw(renderer,this.scene,null,.36)
    renderer.render(this.scene,c)
    return this.phase
  }
}
