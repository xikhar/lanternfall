import {techniques} from './techniques.js'
import {gripMode} from './hilt.js'
import {sourceSeconds,sourceFragments,movingClock} from './source-clock.js'
// Source of truth for input, pose ownership and the event track. Times in this file
// are phases in [0,1], except duration/strike/parry below which are seconds.
// Markers marked "observe" describe an event resolved by physics, e.g. a boot
// plant measured by Footwork. The rest are emitted by advanceTrack at 120 Hz.
import {clamp,curve} from './route.js'
export const PARRY_TIME=.23, STRIKE_TIME=.145, LUNGE_TIME=.11
export const groundHits={Plunge:[.65,1.24],IronSmash:[.63,1.78],HeronVault:[.694,2.30],SilkPlunge:[68/120,.83],SilkIron:[64/120,.356]}
// Contact frames in the 24 fps paired takes. Motion is evaluated between
// integer frames at 120 Hz, audio and VFX fire only on a crossing.
export const silkBeats={
  SilkChain:[0,32,53,78],
  SilkWhirl:[0,37,87],
  SilkPlunge:[0,13,63,90,105],
  SilkMoth:[15,42,74,91],SilkIron:[35,58,85],SilkHeron:[30,59,72],
  ReadReed:[0,30,56,70],ReadMoth:[44,71],ReadIron:[21,42,62],ReadHeron:[24,62,76]
}
export const RELEASE=[.712,.902]
// Bell finale shared by trail rendering and the delayed sound of each burst.
// Seconds after the strike, side, range in metres, height/range and power.
export const fireworks=[
  [.91,-1,84,.322,1.03],[1.46,1,94,.294,.91],[2.47,-1,103,.244,1.14],
  [3.57,1,76,.291,.88],[4.76,-1,91,.247,1.04],[5.55,1,108,.268,1.28],
  [6.01,-1,83,.296,.93]
]
export const moves={cut:'Cut',return:'Return',finish:'Finish',parry:'Parry',dodge:'Roll',hurt:'Hurt',bloom:'Blossom',storm:'PetalStorm',rush:'Rush',whirl:'Whirl',plunge:'Plunge',rising:'Rising',riposte:'Riposte',cross:'Cross',brace:'Brace'}
const cue=(at,event,observe=true,side='')=>({at,event,observe,side})
const fire=(at,event,side='')=>cue(at,event,false,side)
const phase=(trigger,options={})=>({trigger,fade:.115,markers:[],hands:{},feet:'Support',...options})
const blade=(trigger,duration,side,damage,angle,reach)=>phase(trigger,{
  blade:true,fade:.058,duration,hit:[.465,.638],power:damage,reach,arc:angle,side,
  markers:[cue(0,'draw'),cue(.465,'strike'),cue(.638,'recover')],hands:{R:'Sword'}
})
export const track={
  Idle:phase('At rest',{loop:true}),
  Walk:phase('Short stride',{loop:true,feet:'Heel to toe',markers:[cue(.029,'foot',true,'R'),cue(.529,'foot',true,'L')]}),
  Run:phase('Full stride',{loop:true,feet:'Toe plant',markers:[cue(.154,'foot',true,'R'),cue(.654,'foot',true,'L')]}),
  Start:phase('Accelerate from rest',{duration:sourceSeconds('Start'),fade:.131,feet:'Push off',plants:{R:[[0,.36]],L:[[0,.75]]}}),
  Stop:phase('Release movement at speed',{duration:sourceSeconds('Stop'),fade:.177,feet:'Brake',plants:{R:[[.30,1]],L:[[.61,1]]}}),
  TurnL:phase('Cut left at speed',{duration:.475,fade:.159,feet:'Outside plant',plants:{R:[[.14,.49]],L:[[.43,.80]]}}),
  TurnR:phase('Cut right at speed',{duration:.475,fade:.159,feet:'Outside plant',plants:{R:[[.14,.49]],L:[[.43,.80]]}}),
  FlipLoad:phase('Shift and Space together',{duration:.375,fade:.132,feet:'Load',plants:{R:[[0,1]],L:[[0,1]]}}),
  Flip:phase('Jump again in the air with room to turn',{duration:.82,fade:.11,feet:'Tuck',markers:[cue(0,'flip'),cue(.49,'invert')]}),
  FlipLand:phase('Absorb a backflip landing',{duration:.516667,fade:.069,feet:'Brace',plants:{R:[[0,1]],L:[[0,1]]}}),
  DriftL:phase('Steer left during flight',{loop:true,duration:.96,fade:.156,feet:'Free'}),
  DriftR:phase('Steer right during flight',{loop:true,duration:.96,fade:.156,feet:'Free'}),
  JumpLoad:phase('Last two running steps before takeoff',{duration:8/24,fade:.142,feet:'Load',
    plants:{R:[[0,.09]],L:[[.50,1]]},markers:[cue(.5,'plant',true,'L'),cue(1,'jump')]}),
  Leap:phase('Drive the right knee through',{duration:10/24,feet:'Free',fade:.048,markers:[cue(1,'apex')]}),
  Fall:phase('Set the right foot for the landing',{duration:14/24,feet:'Free',fade:.044}),
  JumpLand:phase('Absorb the step and catch the next stride',{duration:10/24,fade:.053,feet:'Recover',
    plants:{R:[[0,.40]],L:[[.60,1]]},markers:[cue(0,'land'),cue(.6,'plant',true,'L')]}),
  HopLoad:phase('Settle into a standing jump',{duration:12/24,fade:.135,feet:'Load',
    plants:{R:[[0,1]],L:[[0,1]]},markers:[cue(.667,'load'),cue(1,'jump')]}),
  Hop:phase('Lift off both toes',{duration:6/24,feet:'Free',fade:.045,markers:[cue(1,'apex')]}),
  HopFall:phase('Drop onto the balls of both feet',{duration:6/24,feet:'Free',fade:.045}),
  HopLand:phase('Cushion the landing and stand tall',{duration:22/24,fade:.05,feet:'Settle',
    plants:{R:[[0,1]],L:[[0,1]]},markers:[cue(0,'land'),cue(.182,'load')]}),
  Jump:phase('Spring from a ledge',{feet:'Free',markers:[cue(0,'jump')]}),
  BladeLoad:phase('Coil behind the guard',{blade:true,duration:7/60,fade:.111,feet:'Load',
    plants:{R:[[0,1]],L:[[0,1]]},markers:[cue(1,'jump')]}),
  BladeHop:phase('Keep the sword over the rising knee',{blade:true,duration:46/60,feet:'Free',fade:.065}),
  BladeLand:phase('Take weight behind the point',{blade:true,duration:13/60,feet:'Recover',fade:.052,
    plants:{R:[[0,1]],L:[[.235,1]]},markers:[cue(0,'land')]}),
  Hook:phase('Latch the tow eye',{duration:.52,fade:.211,feet:'Free',hands:{R:'Cable'},markers:[cue(0,'hook')]}),
  Swing:phase('Tension on the line',{feet:'Free',hands:{R:'Cable',L:'Cable'},markers:[cue(RELEASE[0],'releaseCue'),cue(RELEASE[1],'release')]}),
  SwingHold:phase('Keep the line in hand through the returning arc',{loop:true,feet:'Free',hands:{L:'Cable',R:'Cable'}}),
  Release:phase('Let go of the line',{duration:.55,feet:'Free',markers:[cue(0,'release')]}),
  Glide:phase('In flight',{feet:'Free',loop:true}),
  Land:phase('Meet the ground',{fade:.068,markers:[cue(0,'land')]}),
  Vault:phase('Approach the bound timber at a run',{duration:.68,fade:.064,feet:'Tuck',hands:{R:'Rail'},
    lock:{R:[.21,.339,.448,.567]},markers:[cue(0,'vault'),fire(.369,'palm','R'),cue(1,'land')]}),
  Ledge:phase('Catch a short jump',{fade:.04,feet:'Hang',loop:true,hands:{R:'Lip',L:'Lip'},
    lock:{R:[0,0,1,1],L:[0,0,1,1]},markers:[cue(0,'catch')]}),
  Mantle:phase('Pull onto the far edge',{duration:.92,fade:.074,feet:'Lead knee',hands:{R:'Lip',L:'Lip'},
    lock:{L:[0,0,.48,.661],R:[0,0,.522,.688]},markers:[cue(0,'mantle'),fire(.39,'pull'),cue(1,'land')]}),
  WallRun:phase('Jump into a marked wall',{duration:.84,fade:.076,feet:'Wall',hands:{R:'Wall'},
    lock:{R:[.175,.30,.592,.738]},markers:[cue(0,'wallRun'),fire(.24,'wallStep','R'),fire(.59,'wallStep','R'),fire(.70,'wallLeap','R'),cue(1,'land')]}),
  Tumble:phase('Roll out of a long drop',{duration:.72,fade:.047,feet:'Tuck',markers:[cue(0,'tumble'),fire(.415,'shoulder')]}),
  Roll:phase('Dodge along the movement direction',{fade:.052,duration:.4,feet:'Low step',markers:[cue(0,'dodge')]}),
  Slide:phase('Slide on the leading heel and push back to a run',{fade:.148,duration:1.10,feet:'Glide',
    lock:{L:[.145,.222,.724,.765]},hands:{L:'Ground'},
    markers:[cue(0,'dodge'),cue(.222,'palm',true,'L'),cue(.646,'gather'),cue(.765,'rise')]}),
  Draw:phase('Draw the light out of the cuff',{duration:.52,fade:.118,blade:true,
    hands:{R:'Sword'},feet:'Set guard',markers:[cue(.09,'cuff'),cue(.32,'draw'),cue(.73,'salute')],
    plants:{R:[[0,.095],[.414,1]],L:[[0,.456],[.80,1]]}}),
  Dismiss:phase('Close the sword into the cuff',{duration:.72,fade:.158,blade:true,
    hands:{R:'Sword',L:'Cuff'},feet:'Settle',markers:[cue(.14,'release'),cue(.55,'cuff'),cue(.88,'settle')],
    plants:{L:[[0,.154],[.452,1]],R:[[0,.523],[.82,1]]}}),
  Guard:phase('Watch the opposing blade',{loop:true,blade:true,hands:{R:'Sword'}}),
  RunBlade:phase('Close the gap with sword drawn',{loop:true,blade:true,feet:'Toe plant',hands:{R:'Sword'},markers:[cue(.154,'foot',true,'R'),cue(.654,'foot',true,'L')]}),
  WalkBlade:phase('Circle with sword drawn',{loop:true,blade:true,feet:'Heel to toe',hands:{R:'Sword'},markers:[cue(.029,'foot',true,'R'),cue(.529,'foot',true,'L')]}),
  Windup:phase('Keeper prepares a strike',{blade:true,hands:{R:'Sword'},markers:[cue(0,'wind'),cue(1,'enemySlash')]}),
  Cut:blade('Opening cut',.37,1,9,1.58,2.85),
  Return:blade('Follow with a reverse cut',.41,-1,11,1.56,2.85),
  Finish:blade('Descending finishing strike',.53,1,17,1.22,2.92),
  Parry:phase('Turn an incoming cut',{fade:.042,duration:.46,blade:true,hands:{R:'Sword'},guard:[0,PARRY_TIME/.46],
    markers:[cue(0,'parry'),cue(PARRY_TIME/.46,'close')]}),
  Blossom:phase('Spend captured petals',{fade:.058,blade:true,duration:.66,hands:{R:'Sword'},hit:[.465,.466],reach:12,markers:[cue(0,'bloom'),cue(.465,'burstHit')]}),
  Hurt:phase('Absorb the impulse',{fade:.039,duration:.38,markers:[cue(0,'hurt')]}),
  Bow:phase('Offer respect',{markers:[cue(0,'bow')]}),
  Defeat:phase('Keeper yields',{blade:true,hands:{R:'Sword'},feet:'Kneel',markers:[cue(0,'win')]})
}
// Mirror the boot and cue names along with the baked left-knee lead.
for(const pose of ['JumpLoad','Leap','Fall','JumpLand']){
  const a=track[pose]
  track[pose+'L']={...a,trigger:a.trigger.replace('right','left'),
    plants:a.plants?{R:a.plants.L,L:a.plants.R}:undefined,
    markers:a.markers.map(e=>e.side?{...e,side:e.side==='L'?'R':'L'}:e)}
}
// Weapon and motion profiles are indexed by the animation name. Each hit
// has an active interval and the phase of its central crossing, in that order.
export const houses=[
  {name:'Reed',title:'The Reed',scale:1,guard:'ReedGuard',edge:[0,1.19]},
  {name:'Moth',title:'The Moth',scale:.86,guard:'MothGuard',edge:[.145,.78]},
  {name:'Iron',title:'Iron Bell',scale:1.29,guard:'IronGuard',edge:[.888,1.30]},
  {name:'Heron',title:'White Heron',scale:1.12,guard:'HeronGuard',edge:[1.56,2.1358]}
]
const properties={
  Cut:[10,1,2.15],Return:[12,-1,2.14],Finish:[19,1,2.24],
  Rush:[14,1,2.22],Whirl:[16,-1,2.22],WhirlL:[16,1,2.22],Plunge:[24,1,2.34],
  Rising:[14,-1,2.18],Cross:[12,1,2.19],Riposte:[23,-1,2.25],Blossom:[24,1,11.8],
  ReedCounter:[16,1],ReedThrust:[19,-1],MothRight:[11,1],MothLeft:[11,-1],MothLeap:[13,1],
  IronSweep:[23,1],IronSmash:[29,-1],HeronThrust:[19,-1],HeronSpin:[21,1],HeronVault:[25,1]
}
export function heavyAttack(name){
  return ['Finish','Plunge','Whirl','WhirlL','Riposte','Blossom','IronSweep','IronSmash','HeronVault','MothLeap'].includes(name)
}
// These gestures were baked with nonuniform source landmarks. Keep the
// relative time of every landmark while giving the player an actionable
// window between the sword's approach and its follow-through. The longer
// paired takes retain their complete 24 fps clocks.
const gestureBeats={Cut:52,Return:57,Finish:70,Whirl:114,WhirlL:114,Plunge:86}
for(const [pose,spec] of Object.entries(techniques)){
  const enemy=spec.style!=null,step=pose.startsWith('Step'),hits=spec.hits
  const [power,side,reach]=properties[pose]||[]
  const movesWithBlade=pose!=='Hurt'
  const hands=pose==='MothGuard'||enemy&&spec.style>0?{R:'Weapon',L:spec.style===1?'Sickle':'Shaft'}:{R:'Sword'}
  const markers=hits.flatMap(([from,center,to,hand],i)=>[
    cue(from,'active',true,hand),cue(center,'strike',true,hand),cue(to,'recover',true,hand)
  ]).sort((a,b)=>a.at-b.at)
  const fresh=phase(spec.description||pose.replace(/([a-z])([A-Z])/g,'$1 $2'),{
    ...track[pose],...spec,
    ...hits.length?{hit:[hits[0][0],hits[0][2]],power,side,reach:reach??spec.reach,
      markers:[cue(0,enemy?'wind':'draw'),...markers]}:{},
    hands:movesWithBlade?hands:{},blade:movesWithBlade,
    loop:pose.endsWith('Guard')||pose==='Brace',heavy:heavyAttack(pose),
    feet:step?'Bound':spec.air?'Launch and land':hits.length?'Weight transfer':'Support',
    fade:pose==='Parry'?.07:step?.086:hits.length?.112:.154
  })
  if(gestureBeats[pose]){
    fresh.source=movingClock(pose)
    fresh.duration=gestureBeats[pose]/120
  }
  if(pose==='Parry')fresh.guard=[0,PARRY_TIME/fresh.duration]
  if(pose==='Blossom'){
    const orbit=sourceFragments.Blossom[0]
    fresh.duration=orbit.seconds/(orbit.keys.at(-1)[1]-orbit.keys[0][1])
    fresh.markers=[cue(0,'bloom'),cue(.465,'burstHit')]
  }
  track[pose]=fresh
}
// The two crossings in the original bloom take discharge the stored
// petals. Their range comes from the travelling petals, not the steel.
track.PetalStorm=phase('Release two or more captured petals',{
  duration:sourceSeconds('PetalStorm'),fade:.16,blade:true,heavy:true,
  feet:'Turn and settle',hands:{R:'Sword'},reach:12,
  hits:[[57/90,57/90,58/90,'R'],[72/90,72/90,74/90,'R']],
  root:[[52/90,72/90,0,.78]],
  plants:{R:[[0,10/90,true],[27/90,55/90,true],[68/90,1,true]],
    L:[[0,27/90,true],[30/90,63/90,true],[69/90,1,true]]},
  markers:[cue(0,'storm'),cue(57/90,'petalCross'),cue(72/90,'burstHit')]
})
// Paired motion, 24 fps. The rival and the court always come from the
// same school. Damage is paid per contact, never on entry to a take.
export const sequences={
  SilkChain:{style:0,title:'Crossing blades',power:[0,12,13,23]},
  SilkWhirl:{style:0,title:'Turning cut',power:[0,15,31]},
  SilkPlunge:{style:0,title:'Falling star',power:[0,4,19,10,19]},
  SilkMoth:{style:1,title:'Between the hooks',power:[0,12,16,26],hands:'LRLR',body:{91:'Chest'}},
  SilkIron:{style:2,title:'Over the bell',power:[0,21,44],body:{58:'Arm',85:'Head'}},
  SilkHeron:{style:3,title:'Inside the spear',power:[0,27,39],body:{72:'Chest'}},
  ReadReed:{style:0,title:'Point in line',threat:89,damage:18,enter:0,hold:[57,68],end:95},
  ReadMoth:{style:1,title:'Hook and sweep',threat:90,damage:17,enter:27,hold:[48,66],end:102,hands:'LL'},
  ReadIron:{style:2,title:'Break the guard',threat:103,damage:27,enter:14,hold:[46,58],end:110},
  ReadHeron:{style:3,title:'Beat and thrust',threat:89,damage:22,enter:16,hold:[34,49],end:96}
}
for(const [pose,v] of Object.entries(sequences)){
  const markers=silkBeats[pose].map((f,n)=>cue(f/120,v.body?.[f]?'hit':'clash',true,v.hands?.[n]||'R'))
  if(v.threat)markers.push(cue(v.threat/120,pose==='ReadIron'?'groundHit':'return',true,'R'))
  if(groundHits[pose]){
    markers.push(cue(groundHits[pose][0],'groundHit',true,'R'))
    markers.sort((a,b)=>a.at-b.at)
  }
  const who=houses[v.style].title
  track[pose]=phase(v.threat?who+' parries repeated attacks':who+' · Hold guard and cut after a parry',{
    duration:5,paired:true,rival:v.style,title:v.title,blade:true,
    fade:.102,feet:'Paired steps',hands:{R:'Sword'},markers})
}
// Recoveries are visual follow-through only. Releasing movement allows the
// blade to decelerate. A new command takes the player out on any frame.
export const recoveryDurations={
  PetalStormExit:.75,
  SilkChainExit:.50,SilkWhirlExit:.60,SilkPlungeExit:.55,
  CutExit:.35,ReturnExit:.40,RisingExit:.35,CrossExit:.35,RushExit:.30
}
const returns={
  PetalStormExit:{R:[[0,.58],[.86,1]],L:[[0,.20],[.46,1]]},
  SilkChainExit:{R:[[0,.12],[.53,1]],L:[[0,.64],[.88,1]]},
  SilkWhirlExit:{R:[[0,.17],[.49,1]],L:[[0,.58],[.88,1]]},
  SilkPlungeExit:{R:[[0,.55],[.84,1]],L:[[0,.04],[.47,1]]}
}
for(const [clip,duration] of Object.entries(recoveryDurations)){
  track[clip]=phase('Let the last strike settle into guard',{duration,blade:true,hands:{R:'Sword'},
    feet:'Settle',fade:.036,plants:returns[clip]||{R:[[0,1]],L:[[0,1]]}})
}
for(const [style,h] of houses.entries())for(const long of [false,true]){
  const front=long?[[0,.218,true],[.523,1,false]]:[[0,.206,true],[.615,1,false]]
  const back=long?[[0,.045,true],[.283,1,false]]:[[0,.015,true],[.347,1,false]]
  const base=track[h.guard]
  track[h.name+(long?'Stun':'Flinch')]=phase(long?'Reel after guard breaks':'Check a blow from the side',{
    blade:true,style,hands:base.hands,duration:long?1.09+.06*style:.27,fade:long?.113:.073,
    feet:'Recover balance',plants:style<2?{R:front,L:back}:{L:front,R:back}
  })
}
for(const [name,info] of Object.entries(track)){
  const mode=gripMode(name)
  if(!mode)continue
  info.grip=mode
  info.hands={...info.hands,R:'Sword',L:mode==='two'?'Pommel':'Release and catch'}
}
export const clipNames=Object.keys(track)
export function pinWeight(name,side,t){
  const w=track[name]?.lock?.[side]
  if(!w)return 0
  return (w[1]===w[0]?1:curve((t-w[0])/(w[1]-w[0])))*
    (w[3]===w[2]?1:1-curve((t-w[2])/(w[3]-w[2])))
}
export function advanceTrack(g,state,dt,location){
  const info=track[state.pose]
  const before=state.t
  state.age+=dt
  state.t=clamp(state.age/state.dur)
  for(const mark of info.markers){
    if(!mark.observe&&before<mark.at&&state.t>=mark.at){
      g.emit(mark.event,{where:location(mark),side:mark.side,kind:g.section.kind,pose:state.pose,phase:mark.at})
    }
  }
  return state.t
}
export const follow=phase=>phase>.54
