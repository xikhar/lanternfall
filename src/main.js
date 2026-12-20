import {nightProbe,dressForNight} from './actor-light.js'
import {preloadGarden} from './trees.js'
import * as T from 'three'
import {Game,DT} from './game.js'
import {spawnKeeper} from './strikes.js'
import {bindParry} from './bind.js'
import {makeMaterials} from './materials.js'
import {loadActors,Actor} from './actor.js'
import {loadCrowd} from './crowd.js'
import {sky} from './sky.js'
import {World} from './world.js'
import {Chase} from './camera.js'
import {Controls} from './input.js'
import {Tether} from './tether.js'
import {BladeFX} from './blade-fx.js'
import {showContact} from './blade-pose.js'
import {TrailFX} from './trail.js'
import {AudioDirector} from './audio.js'
import {clamp} from './route.js'
import {Interface} from './interface.js'
import {Profile} from './profile.js'
import {Studio} from './studio.js'
import {RigLens} from './rig-lens.js'
import {Film} from './film.js'
import {outputLook} from './tune/film.js'
import {lightLook,updateMaterials} from './tune/world.js'
import {Silhouette} from './shadow.js'

const params=new URLSearchParams(location.search)
const lightDevice=matchMedia('(pointer:coarse)').matches||(navigator.deviceMemory||8)<6
const profile=new Profile()
const prefs=profile.data
if(!profile.loaded)prefs.level=outputLook.quality
const scene=new T.Scene(),game=new Game(undefined,prefs.checkpoint)
game.saveHandler=data=>{if(!game.finished)profile.save(data)}
const camera=new T.PerspectiveCamera(52,innerWidth/innerHeight,.145,370)
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
renderer.setSize(innerWidth,innerHeight)
document.querySelector('#game').append(renderer.domElement)
const loading=document.querySelector('#loading')
const progress=(p,label)=>{
  loading.style.setProperty('--load',p+'%')
  if(label)document.querySelector('#loadingNote').textContent=label
}
progress(12)
const sound=new AudioDirector()
sound.setMuted(prefs.muted)
const [mats,bundle]=await Promise.all([makeMaterials(),loadActors(lightDevice||prefs.level===0)])
progress(29,'Gathering the festival')
const [crowd]=await Promise.all([loadCrowd(mats),sky(scene,mats),preloadGarden()])
const hero=new Actor(bundle),enemy=new Actor(bundle,true)
nightProbe(renderer,scene,lightDevice)
for(const actor of [hero,enemy])dressForNight(actor,mats)
scene.add(hero.root,enemy.root)
const city=new World(scene,game,mats,bundle,crowd)
updateMaterials(mats)
const chase=new Chase(camera)
const line=new Tether(scene,mats,city.flare)
const blade=new BladeFX(scene,city.flare,mats.frame)
const trail=new TrailFX(scene,mats)
const overlay=[new RigLens(scene,hero),new RigLens(scene,enemy)]
const film=new Film(renderer)
const shade=new Silhouette(mats,[hero,enemy])
let budget=0,studio=null,fromStudio='play',priorGuide='pause',previous=0,dirty=true,ready=false
const controls=new Controls(renderer.domElement,choice,()=>sound.unlock())
const ui=new Interface(game,profile,controls,choice)
controls.inPlay=true
controls.sensitivity=prefs.sensitivity
const canLock=()=>!navigator.webdriver&&prefs.capture&&!ui.isTouch&&!game.finished&&ui.view==='play'
function open(view){
  if(view==='studio'&&!studio)studio=new Studio(bundle,mats,{scene,city,film,sound,
    hide:[hero.root,enemy.root,line.root,line.aim,blade.root,trail.root,...overlay.map(l=>l.lines)]})
  if(ui.view==='studio'&&view!=='studio'){
    sound.endRehearsal?.()
    mats.frame.duel.value=chase.combat
    city.update(game,0,camera);line.update(game,hero,camera)
  }
  if(view==='play'&&game.finished&&game.endingTime>9.65)view='win'
  controls.clear()
  ui.menu(view,studio)
  controls.inPlay=view==='play'
  controls.playing(canLock(),true)
  sound.pause(!controls.inPlay)
  dirty=true
}
function restart(){
  budget=0
  chase.reset();hero.reset();enemy.reset();blade.reset();trail.reset()
  ui.restore();open('play');pose(DT)
}
function choice(b){
  if(!ready)return
  const view=ui.view
  if(b==='locked'){ui.sync();return}
  if(b==='lostPointer'){if(view==='play'&&!game.finished)open('pause');return}
  if(b==='noPointer'){
    ui.sync()
    return
  }
  if(b==='capture'||b==='sensitivity'){
    if(b==='capture'){prefs.capture=!prefs.capture;controls.wantsCapture=prefs.capture}
    else{
      const stops=[.5,.75,1,1.25,1.5,2]
      controls.sensitivity=prefs.sensitivity=stops[(stops.indexOf(prefs.sensitivity)+1)%stops.length]
    }
    profile.write();ui.menu('options',studio);return
  }
  if(b==='mute'||b==='hud'||b==='lens'||b==='calm'||b==='slow'||b==='hints'||b==='quality'){
    if(b==='mute'){prefs.muted=!prefs.muted;sound.setMuted(prefs.muted)}
    if(b==='hud')ui.show=!ui.show
    if(b==='lens'){ui.lens=!ui.lens;if(ui.lens)ui.show=true}
    if(b==='calm'||b==='slow'||b==='hints')prefs[b]=!prefs[b]
    if(b==='quality'){prefs.level=(prefs.level+1)%3;resize()}
    if(view==='options')ui.menu(view,studio)
    profile.write();ui.sync()
    return
  }
  if(game.dead&&view==='play'&&b!=='retry')return
  if(b==='studio'){
    if(view==='studio')return open(fromStudio)
    fromStudio=game.finished?'win':view
    return open('studio')
  }
  if(b==='pause'||b==='back'){
    if(view==='studio')return open(fromStudio)
    if(view==='guide')return open(priorGuide)
    if(view==='confirm'||view==='revisit')return open('route')
    if(view==='options'||view==='route')return open(game.finished?'win':'pause')
    if(game.finished)return open('win')
    return open(view==='play'?'pause':'play')
  }
  if(view==='studio'){
    if(b==='toggle'||b==='duet'||b==='rate')sound.unlock()
    let st=studio
    if(['courier','keeper','duet'].includes(b)){
      st.switchTo(['courier','keeper','duet'].indexOf(b))
      ui.studioPanel(st);return
    }
    if(b==='resetView')st.reset()
    if(b==='toggle')st.speed=st.speed?0:st.lastSpeed||1
    if(b==='rate'){
      const speeds=[.25,.5,1,1.5]
      st.speed=st.lastSpeed=speeds[(speeds.indexOf(st.lastSpeed||1)+1)%speeds.length]
    }
    if(b.startsWith('beat-'))st.scrub(Number(b.slice(5))/120)
    if(b==='previous'||b==='next'){
      st.stepFrame(b==='previous'?-1:1)
    }
    if(b==='coat'){st.base=!st.base;st.next()}
    if(b==='hair'){st.hair=!st.hair;st.next()}
    if(b==='in'||b==='out')st.zoom=clamp(st.zoom*(b==='in'?1.16:1/1.16),.65,2.71)
    if(['wind','joints','volumes','auto','ik'].includes(b))st[b]=!st[b]
    ui.refreshStudio(st)
    return
  }
  if(b==='guide'){
    if(view==='guide')return open(priorGuide)
    priorGuide=view;return open('guide')
  }
  if(['play','options','route','confirm'].includes(b))return open(b)
  if(b.startsWith('section-')){
    ui.selected=Number(b.slice(8))
    if(ui.selected>prefs.travel)return
    if(game.finished||!game.played)b='travel'
    else return open('revisit')
  }
  if(b==='travel'&&profile.travel(game,ui.selected))return restart()
  if(b==='new'){profile.begin(game);return restart()}
  if(b==='retry'&&!game.finished&&['play','pause'].includes(view)){
    game.spawn();game.flame=100;return restart()
  }
  if(b==='resetView')chase.recenter()
}
renderer.domElement.addEventListener('wheel',e=>{
  if(ui.view!=='studio')return
  e.preventDefault()
  studio.zoom=clamp(studio.zoom*Math.exp(-e.deltaY*.001),.65,2.71)
},{passive:false})
function resize(){
  const ratio=[.79,1.1,1.65][prefs.level]
  const cap=Math.sqrt([1150000,2350000,4080000][prefs.level]/Math.max(1,innerWidth*innerHeight))
  const scale=outputLook.scale
  const max=Math.sqrt(6200000/Math.max(1,innerHeight*innerWidth))
  renderer.setPixelRatio(Math.min(max,Math.min(devicePixelRatio,ratio,cap)*scale))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/Math.max(innerHeight,1)
  camera.updateProjectionMatrix()
  mats.frame.resolutionY.value=renderer.domElement.height
  mats.frame.level.value=prefs.level
  film.resize(prefs.level)
  dirty=true
}
resize()
addEventListener('resize',resize)
function blur(){
  if(ui.view==='studio')sound.endRehearsal?.()
  if(ready&&ui.view==='play'&&game.played&&!game.finished&&!game.dead)open('pause')
  previous=0
}
addEventListener('blur',blur)
document.addEventListener('visibilitychange',()=>{if(document.hidden)blur()})

// A quiet opponent is already standing in the next court as we approach it.
// This separate pose context can't aggro, take damage or change checkpoints.
let approach=null
function keeperScene(g){
  if(g.keeper||!g.next?.duel||g.opened.has(g.next.id)){
    approach=null
    return g
  }
  if(approach?.section!==g.next){
    const keeper=spawnKeeper(g.next,g.time)
    approach={keeper,section:g.next,enemyAnim:keeper.guardPose}
  }
  approach.time=g.time
  return approach
}
function pose(dt){
  const events=game.events.splice(0)
  for(const e of events){
    if(e.type==='spawn'){hero.reset();enemy.reset();blade.reset()}
    if(e.type==='section'&&approach?.section!==game.section)enemy.reset()
    if(e.type==='victory'){profile.win(game);controls.release()}
    ui.event(e,game)
    film.event(e)
    chase.event(e,game)
    if(e.type!=='foot')sound.event(e,game)
  }
  chase.update(game,dt,controls,prefs.calm)
  mats.frame.duel.value=chase.combat
  city.update(game,dt,camera)
  const presented=showContact(game,events)
  hero.update(presented,dt,city.warm)
  enemy.update(keeperScene(presented),dt,0)
  bindParry(game,hero,enemy,dt,events)
  if(hero.support?.plant){
    const side=hero.support.plant
    const boot={type:'foot',side,where:hero.support.contacts[side].point,kind:game.section.kind}
    events.push(boot);sound.event(boot,game)
  }
  line.update(game,hero,camera)
  for(let e of events){
    blade.event(e,presented,hero,enemy)
    if(e.type!=='foot'||e.side)trail.event(e,game,hero)
  }
  trail.update(game,dt,hero,camera)
  blade.update(presented,dt,hero,enemy)
  film.update(dt)
  sound.update(game,dt,enemy.support)
  if(game.finished&&game.endingTime>=9.65&&ui.view==='play'&&ui.enabled)open('win')
}
function draw(){
  if(ui.view==='studio'){
    ui.studioFrame(studio,studio.draw(0,controls,renderer));return
  }
  if(overlay[0].lines.visible||ui.lens)for(let l of overlay)l.update(ui.lens,ui.lens)
  shade.draw(renderer,scene,game,city.warm)
  const brightness=city.flare.intensity
  city.flare.intensity=brightness*lightLook.flash
  film.render(scene,camera,game,prefs.calm,city.warm)
  city.flare.intensity=brightness
  ui.hudFrame(camera,hero)
  dirty=false
}
function update(seconds){
  controls.poll(seconds)
  if(ui.view==='studio'){
    const rotating=studio.auto
    ui.studioFrame(studio,studio.draw(seconds,controls,renderer))
    if(studio.auto!==rotating)ui.refreshStudio(studio)
    return
  }
  if(ui.view==='play'){
    const rate=!prefs.slow?1:game.pauseHit>0?.065:game.relayReady?.62:1
    game.pauseHit=Math.max(0,game.pauseHit-seconds)
    budget+=seconds*rate
    let delta=0
    while(budget>=DT-.00000001){
      const i=controls.read(chase.yaw)
      game.tick(DT,i)
      delta+=DT;budget-=DT
    }
    if(delta>0)pose(delta)
    draw()
  }else if(dirty)draw()
}
function next(t){
  let dt=previous?Math.min(.078,(t-previous)*.001):1/60
  previous=t
  update(dt)
  requestAnimationFrame(next)
}
async function prime(){
  // A separate simulation prevents the warm pass from granting items, changing
  // autosaves, advancing the clock or enabling sound before a gesture.
  const sim=new Game(game.route),cam=camera.clone(),preview=new Chase(cam)
  renderer.setRenderTarget(film.view||null)
  // Compile the city, actors, tether and dormant effects while the
  // loader prepares the road. First contact must not stall on a shader.
  const sceneReady=renderer.compileAsync(scene,cam)
  renderer.setRenderTarget(null)
  const ids=sim.route.map(s=>s.id)
  const all=!lightDevice&&!params.has('stream')
  const samples=all?ids:ids.filter(i=>i>=game.index-1&&i<=game.index+3)
  const repaint=()=>new Promise(r=>requestAnimationFrame(r))
  for(let id of samples){
    if(id%3===0){progress(38+26*id/sim.route.length,'Lighting the city');await repaint()}
    city.load(id)
  }
  for(let [j,id] of samples.entries()){
    if(j%4===0){progress(65+32*j/samples.length,'Preparing the crossing');await repaint()}
    sim.index=id;sim.spawn();sim.events.length=0
    preview.reset();preview.update(sim,DT,{look:{x:0,y:0}})
    city.update(sim,DT,cam);hero.update(sim,DT,city.warm);enemy.update(sim,DT)
    line.update(sim,hero,cam)
    shade.draw(renderer,scene,sim,city.warm)
    film.render(scene,cam,sim,prefs.calm,city.warm)
  }
  await sceneReady
  hero.reset();enemy.reset()
  if(!all){
    let prepared=-1
    const more=()=>{
      if(prepared!==game.index&&ui.view==='play'){
        city.prepare(game);prepared=game.index
      }
      if(!document.hidden)setTimeout(()=>('requestIdleCallback' in window?requestIdleCallback(more,{timeout:1200}):more()),660)
      else document.addEventListener('visibilitychange',more,{once:true})
    }
    setTimeout(more,850)
  }
}
await prime()
progress(100,'The road is open')
pose(1/60);draw()
ready=true
if(params.has('studio')){
  const name=params.get('studio')
  open('studio')
  studio.switchTo(studio.actors[1].clips.has(name)&&/^(Read|Silk)/.test(name)&&!name.endsWith('Exit')?2:
    !studio.actors[0].clips.has(name)&&studio.actors[1].clips.has(name)?1:0)
  if(studio.actions.includes(name)){
    studio.clip=name
    studio.next()
  }
  const focus=params.get('focus')
  if(!studio.paired&&['Face','Hand','Foot','Figure'].includes(focus))studio.focus=focus
  ui.studioPanel(studio)
  draw()
}
controls.playing(canLock())
loading.classList.add('gone')
setTimeout(()=>loading.hidden=true,650)
requestAnimationFrame(next)
