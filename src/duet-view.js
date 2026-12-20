import * as T from 'three'
import {Game} from './game.js'
import {sequences,silkBeats,groundHits} from './choreography.js'
import {world,clamp} from './route.js'
import {makeTake,playTake} from './silk.js'
import {BladeFX} from './blade-fx.js'
import {courtStages,pairedLens,takePadding} from './lens.js'
import {portraitPoint} from './neck-fit.js'

// Replay at half-frame intervals aligned to the film. Sparks and maul
// spray need a short lead-in. Two takes have loose petals still falling
// at the final frame, so include the step that raised them.
const replayHz=48
function historyStart(clip,time){
  const impact=clip==='SilkPlunge'?groundHits[clip][0]*120:
    clip==='SilkMoth'?silkBeats[clip].at(-1):Infinity
  const end=Math.floor(time*replayHz+1e-7)
  return Math.max(0,Math.min(end-.75*replayHz,impact*2-1))/replayHz
}

// Replay a counter without advancing the campaign or adding to the save.
// Only city geometry, textures, and render targets are shared with play.
export class DuetView{
  constructor(stage,display){
    this.stage=stage
    this.display=display
    this.sim=new Game(undefined,{version:1,index:3})
    this.camera=new T.PerspectiveCamera(45,1,.145,370)
    this.center=new T.Vector3()
    this.takeLens={}
    this.root=new T.Group()
    this.root.name='Duel rehearsal'
    this.fx=new BladeFX(this.root,null,stage.frame)
    this.time=0
  }
  start(clip){
    const g=this.sim,style=sequences[clip].style
    g.index=g.route.findIndex(s=>s.duel===style+1)
    g.time=21;g.spawn();g.events.length=0
    g.fight=g.wield=true;g.keeper.state='paired'
    const stage=courtStages[clip],yaw=stage?.yaw??(style?Math.PI*.5:.54)
    const origin=stage?world(g.section,-stage.half*Math.sin(yaw),13.25-stage.half*Math.cos(yaw),g.time):
      world(g.section,style?-1.36:-.86,12.25,g.time)
    const q=g.pair=makeTake(clip,origin,g.section.yaw+yaw)
    q.preview=true;q.approach=q.blend=0
    g.act={name:q.read?'read':'silk',pose:clip,age:0,dur:5,face:q.face}
    this.fx.reset()
    this.time=0;this.seek=true
  }
  scrub(x){
    const g=this.sim,target=5*clamp(x)
    // Adjacent forward steps already have the exact lead-in. A layer
    // change resets the actors' animation keys and needs a fresh pass.
    const sample=g.pair.age*replayHz
    if(!this.seek&&target>=g.pair.age-1e-8&&target-g.pair.age<=.25&&
      Math.abs(sample-Math.round(sample))<1e-7&&this.stage.actors.every(a=>a.key===g.pair)){
      this.time=target
      this.stepping=true
      return
    }
    this.start(g.pair.pose)
    this.time=target
  }
  sample(dt,first=false){
    const st=this.stage,g=this.sim
    playTake(g,dt,{},()=>{})
    g.time=21+g.pair.age
    for(const actor of st.actors){
      actor.update(g,first?0:dt)
      if(st.base)actor.sword.visible=false
    }
    for(const e of g.events.splice(0)){
      if(first&&g.pair.frame>1&&Math.abs(e.frame-g.pair.frame)>.05)continue
      this.events.push(e)
      this.fx.event(e,g,...st.actors)
    }
    this.fx.update(g,first?0:dt,...st.actors)
  }
  tick(dt){
    const st=this.stage,g=this.sim,step=dt*st.speed
    const target=this.time+step
    if(target>5+1e-8){
      this.start(st.clip)
      this.time=target%5
    }else this.time=Math.min(5,target)
    this.events=[]
    if(this.seek){
      for(const a of st.actors){
        a.reset();a.play(st.clip,g.pair)
        a.fit(st.base,st.hair,true)
      }
      const e={type:'silk',pose:st.clip,where:g.pair.origin,face:g.pair.face,style:g.keeper.style}
      this.events.push(e)
      this.fx.event(e,g,...st.actors)
      // Reconstruct the lead-in to a sought frame. With a lone stationary
      // pose, silk, sword ribbons, foot pressure and sparks have no history.
      const start=historyStart(st.clip,this.time)
      this.fx.clock=start
      g.pair.cursor=silkBeats[st.clip].filter(f=>f<24*start-.001).length
      this.sample(start,true)
    }
    if(this.seek||this.stepping){
      const steps=Math.floor((this.time-g.pair.age)*replayHz+1e-7)
      for(let i=0;i<steps;i++)this.sample(1/replayHz)
      this.stepping=false
    }
    const delta=Math.max(0,this.time-g.pair.age)
    if(delta>1e-8){
      const count=Math.ceil(delta*30-.0001)
      for(let f=0;f<count;f++)this.sample(delta/count)
    }
    for(const layer of st.overlays)layer.update(st.joints,st.volumes)
    if(step>0&&!document.hidden)this.display.sound?.rehearse?.(g,dt,this.events,this.seek&&this.time>.1)
    else this.display.sound?.endRehearsal?.()
    this.seek=false
  }
  compose(){
    const st=this.stage,g=this.sim,c=this.camera
    const box=document.getElementById('lab').getBoundingClientRect()
    const portrait=box.width>innerWidth*.78
    const w=innerWidth-(portrait?0:box.width),h=innerHeight-(portrait?box.height:0)
    const aspect=Math.max(.21,w/h)
    c.clearViewOffset();c.aspect=aspect
    const center=this.center.set((g.p.x+g.keeper.x)/2,g.section.y+1.06+Math.max(0,g.p.y-g.section.y)*.54,(g.p.z+g.keeper.z)/2)
    const focus=st.focus
    if(st.auto){
      const lens=pairedLens(g,aspect,this.takeLens)
      c.position.copy(lens)
      c.rotation.set(-lens.pitch,-lens.face,0,'YXZ')
      c.fov=lens.fov+(courtStages[st.clip]?takePadding(aspect):
        clamp((1.47-aspect)/.99)*(st.clip==='SilkPlunge'?38:29))
    }else{
      let distance=6.9
      if(focus!=='Figure'){
        if(focus==='Face')portraitPoint(st.actor,center,.088)
        else st.actor.bone(focus==='Hand'?'RGrip':'RFoot').getWorldPosition(center)
        distance=focus==='Hand'?1.42:1.64
      }
      c.fov=34+clamp(1.46-aspect)*34
      const t=st.tilt+.19
      c.position.set(Math.sin(st.angle)*Math.cos(t),Math.sin(t),Math.cos(st.angle)*Math.cos(t)).multiplyScalar(distance).add(center)
      c.position.y=Math.max(g.section.y+.08,c.position.y)
      c.lookAt(center)
    }
    c.zoom=st.zoom
    c.setViewOffset(w,h,0,0,innerWidth,innerHeight)
    c.aspect=aspect
    c.updateProjectionMatrix();c.updateMatrixWorld(true)
  }
  draw(dt,renderer){
    const st=this.stage,{scene,city,film,hide}=this.display
    const hidden=hide.map(o=>o.visible)
    for(const o of hide)o.visible=false
    const items=[...st.actors.map(a=>a.root),...st.overlays.map(o=>o.lines)]
    this.root.add(...items)
    scene.add(this.root)
    try{
      this.tick(dt);this.compose()
      st.frame.duel.value=1
      city.update(this.sim,dt*st.speed,this.camera)
      st.shade.draw(renderer,scene,this.sim,city.warm)
      film.render(scene,this.camera,this.sim,true,city.warm)
    }finally{
      scene.remove(this.root);st.scene.add(...items)
      hide.forEach((o,i)=>o.visible=hidden[i])
    }
    return this.time/5
  }
}
