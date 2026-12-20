// A key is [film frame, normalized GLB phase]. Times are local to the
// window. Both endpoints are samples, so frames 0–120 span five seconds.
// See design/motion/clock-review.md for the distinct secondary cameras.
const fps=24
const slopes=new WeakMap()
const windows=new WeakSet()
function windowOf(source,frames,phases,curve='hermite',kind='travel'){
  const keys=frames.map((f,i)=>Object.freeze([f,phases[i]]))
  const start=frames[0],end=frames.at(-1)
  const record=Object.freeze({source,start,end,fps,seconds:(end-start)/fps,
    keys:Object.freeze(keys),curve,kind})
  windows.add(record)
  if(curve==='hermite'||curve==='gesture'){
    // Match tools/parkour.py and the interval-weighted tools/duel.py.
    // Both use a stationary tangent at either end of a one-shot clip.
    const m=keys.map(([frame,t],i)=>{
      if(!i||i===keys.length-1)return 0
      const h=t-phases[i-1],k=phases[i+1]-t
      const a=(frame-frames[i-1])/h,b=(frames[i+1]-frame)/k
      return curve==='gesture'?3*(h+k)*a*b/((2*k+h)*b+(k+2*h)*a):2*a*b/(a+b)
    })
    slopes.set(record,m)
  }
  return record
}
const linear=(file,a,b,kind='travel')=>windowOf(file,[a,b],[0,1],'linear',kind)
const paired=file=>linear(file,0,120,'paired')
// The optical windows in tools/duel.py use seconds. They constrain measured
// gestures. Blade trajectory, contact and root displacement are authored.
const gesture=(file,seconds,phases)=>windowOf(file,seconds.map(t=>t*fps),phases,'gesture','gesture')
const petals='05-petalblade-kling'
const turn=linear('turn',28,47)
const step=gesture(petals,[10.1,10.61,11.13,11.51],[0,.39,.75,1])
const whirl=gesture('whirl',[1.21,1.63,1.95,2.54,2.71,2.88],[0,.29,.43,.625,.75,1])
const skid=[0,.058,.115,.167,.222,.295,.407,.535,.65,.716,.77,.826,.892,.944,1]
const runningJump={
  JumpLoad:linear('jump-profile',102,110),
  Leap:linear('jump-profile',110,120),
  Fall:linear('jump-profile',120,134),
  JumpLand:linear('jump-profile',134,144)
}

export const sourceRanges=Object.freeze({
  PetalStorm:linear('bloom',30,120),
  // tools/travel.py. Fractional anchors are intentional subframe samples.
  Start:linear('stride',67.5,84.375),
  Stop:linear('turn',55,83),
  TurnL:turn,TurnR:turn,
  FlipLoad:windowOf('flip',[37,42,47,50,52,54,56,57.6,58.55],[0,.1,.232,.314,.442,.597,.765,.91,1]),
  Flip:linear('flip',58.55,81.68),
  FlipLand:windowOf('flip',[81.68,83,85,87.5,92,103,120,133,136],[0,.112,.256,.398,.521,.636,.75,.878,1]),

  // tools/leap.py. Each adjacent pair shares its actual boundary pose.
  ...runningJump,
  JumpLoadL:runningJump.JumpLoad,LeapL:runningJump.Leap,
  FallL:runningJump.Fall,JumpLandL:runningJump.JumpLand,
  HopLoad:linear('hop',40,52),
  Hop:linear('hop',52,58),
  HopFall:linear('hop',58,64),
  HopLand:linear('hop',64,86),

  // tools/airborne.py. The old Jump is a takeoff toward the eye.
  Jump:windowOf('sway',[35,37,40,46,52],[0,.13,.34,.67,1]),
  Hook:windowOf('grapple',[21,24,28,34,40],[0,.24,.49,.89,1]),
  Swing:windowOf('sway',[53,58,65,72,78,83,88,93,98],[0,.135,.259,.419,.562,.704,.835,.944,1]),
  Release:windowOf('grapple',[109,112,115,119,124,130],[0,.177,.363,.58,.74,1]),

  // Dominant view in tools/crossing.py and the heel-led tools/skid.py.
  Vault:windowOf('vault-run',[63,69,74,80,92,106,117,127,131,136,140,145],
    [0,.115,.22,.316,.375,.44,.512,.59,.69,.868,.924,1]),
  WallRun:windowOf('wall-kick',[69,78,87,95,103,111,119,125,132,140,149],
    [0,.11,.224,.315,.403,.55,.635,.71,.807,.915,1]),
  Ledge:windowOf('catch-climb',[67,72,79,88,96,101],[0,.196,.40,.645,.874,1]),
  Mantle:windowOf('catch-climb',[104,112,120,127,131,136,142,146,152,161],
    [0,.12,.255,.394,.481,.58,.66,.75,.875,1]),
  Tumble:windowOf('drift',[137,139,140,142,144,146,149,153,160],
    [0,.12,.215,.31,.422,.536,.69,.811,1]),
  Slide:windowOf('slide-profile',[34,36,38,41,45,50,58,70,81,88,94,98,103,108,114],skid),

  // The courier's settled poses use six and four seconds respectively.
  // The transition to a second hand at the pommel precedes the guard loop.
  Idle:linear('idle-breathe',0,144,'poise'),
  Guard:linear('idle-ready',48,144,'poise'),
  Step:step,StepL:step,
  Parry:gesture(petals,[11.06,11.54,11.78,12.18,12.43],[0,.22,.42,.8,1]),
  Brace:gesture(petals,[11.41,11.81,12.16],[0,.65,1]),
  Cut:gesture('chain',[.95,1.25,1.59,1.92],[0,.23,.48,1]),
  Return:gesture('chain',[1.86,2.09,2.47,2.62],[0,.48,.7,1]),
  Finish:gesture('chain',[2.92,3.15,3.5,3.66,4.08],[0,.24,.48,.65,1]),
  Plunge:gesture('plunge',[1.29,1.69,2.07,2.5,2.65,2.91,3.48],[0,.21,.36,.55,.624,.726,1]),
  Whirl:whirl,WhirlL:whirl,

  SilkChain:paired('chain'),SilkWhirl:paired('whirl'),SilkPlunge:paired('plunge'),
  SilkMoth:paired('silk-moth'),SilkIron:paired('silk-iron'),SilkHeron:paired('silk-heron'),
  ReadReed:paired('read-reed'),ReadMoth:paired('read-moth'),
  ReadIron:paired('read-iron'),ReadHeron:paired('read-heron')
})

// Only forward spans are listed. An authored loop can retrace a shot,
// mirror one side, or blend passages recorded at different speeds. In
// these cases no complete film clock can be assigned to the whole clip.
const fragment=(source,a,b,p,q,curve='linear')=>windowOf(source,[a,b],[p,q],curve,'partial')
const run=[fragment('stride',100.12,115.12,0,1),fragment('stride',115.12,115.12+14.63*.72,0,.72),
  fragment('stride',85.12+15*.72,100.12,.72,1)]
const walk=[fragment('stride',56.6,70.75,0,.5),fragment('stride',56.6,70.75,.5,1)]
const armed=fragment('guard-step',41.7,56.3,0,.5,'cosine')
const bank=[fragment('drift',100.8,118.6,0,.5,'cosine'),
  fragment('drift',67.1,78.9,.46/(2*Math.PI),.5+.46/(2*Math.PI),'cosine')]
const secondary=(file,frames,phases)=>[windowOf(file,frames,phases,'hermite','secondary')]
// The rear-view camera is read with a single curve across all four
// clips in leap.py. Keep the through-tangents at toe-off, apex and
// contact instead of slowing to zero at each cut.
const profileKeys=[102,104,106,110,114,120,124,129,134,137,140,144]
const chaseKeys=[96,98,100,103,107,114,120,127,134,137,140,144]
const chase=windowOf('jump-chase',chaseKeys,profileKeys,'hermite','secondary')
const rearViews={}
for(const [name,{start,end}] of Object.entries(runningJump)){
  const i=profileKeys.indexOf(start),j=profileKeys.indexOf(end)+1
  const phases=profileKeys.slice(i,j).map(f=>(f-start)/(end-start))
  const [r]=secondary('jump-chase',chaseKeys.slice(i,j),phases)
  slopes.set(r,slopes.get(chase).slice(i,j).map(m=>m*(end-start)))
  rearViews[name]=rearViews[name+'L']=[r]
}
// tools/enemy_motion.py uses discrete STUDY landmarks alongside authored
// grips, weapon arcs and a separate eased clock for the torso. A linear
// span here is a guide between observed rows, not a full retarget.
const observed=(file,frames,phases)=>[windowOf(file,frames,phases,'linear','landmarks')]
export const sourceFragments=Object.freeze({
  ...rearViews,
  Idle:[fragment('stride',2,22,0,.5,'cosine')],
  Guard:[fragment('idle-ready',24,48,0,1),gesture(petals,[8.83,9.33,9.83],[0,.5,1])],
  Walk:walk,Run:run,WalkBlade:[...walk,armed],RunBlade:[...run,armed],
  Glide:[fragment('drift',96,120,0,.5,'cosine')],
  DriftL:bank,DriftR:bank,
  SwingHold:[windowOf('sway',[98,119,133,144,150],[0,.168,.268,.42,.5],'hermite','partial')],
  Land:[windowOf('drift',[129,135,140,141],[0,.28,.67,1],'hermite','shoulder')],
  Draw:[windowOf('guard-step',[7,11,14.75,16.65,18.6,23,31],[0,.27,.51,.67,.77,.92,1],'hermite','wrist')],
  Dismiss:[windowOf('chain',[98,99,104,109,119],[0,.13,.29,.46,1],'hermite','wrist')],
  // bloom.mp4 has two turns. The second, from one right profile to
  // the next, matches the spin in tools/duel.py. The wind-up, guard and
  // follow-through in the film belong to a different combination.
  Blossom:observed('bloom',[48,49,52,56,59,60],[.089,.169,.26,.343,.411,.465]),
  Slide:secondary('slide-chase',[27,30,34,39,45,51,61,77,87,94,98,102,106,110,115],skid),
  Vault:secondary('vault',[32,40,48,64,78,86,90,96,104],[0,.19,.33,.41,.5,.59,.78,.92,1]),
  WallRun:secondary('wallrun',[54,64,71,84,96,108,116,125,133],[0,.157,.23,.39,.545,.65,.71,.87,1]),
  Ledge:secondary('ledge',[56,63,71,78,87,91],[0,.21,.4,.63,.885,1]),
  Tumble:secondary('wallrun',[136,138,140,143,146,148,151,158],[0,.14,.244,.418,.582,.704,.812,1]),
  ReedCounter:observed('reed',[15,18,22,27,31,35,37,41,47],[0,.13,.25,.35,.43,.52,.63,.79,1]),
  ReedThrust:observed('reed',[70,76,79,84,89,95,98,103,107,113],[0,.13,.27,.36,.43,.54,.64,.72,.82,.94,1]),
  MothRight:observed('moth-fight',[11,17,22,24,25,28,29,31,34,37],[0,.15,.24,.32,.4,.48,.55,.66,.78,1]),
  MothLeft:observed('moth-fight',[30,32,34,37,40,42,43,45,48,54],[0,.12,.22,.32,.39,.45,.54,.68,.83,1]),
  MothLeap:observed('moth-fight',[70,76,82,87,90,92,96,102,108,114,120,129,136],
    [0,.12,.22,.304,.38,.44,.52,.57,.62,.69,.75,.87,1]),
  IronSweep:observed('bell-fight',[9,15,22,29,35,38,42,47,52,55,60],[0,.12,.24,.34,.42,.48,.54,.63,.71,.83,1]),
  IronSmash:observed('bell-fight',[54,59,64,68,73,78,84,89,92,94,96,113,125,134,142,151],
    [0,.13,.21,.3,.4,.46,.49,.54,.59,.615,.66,.72,.78,.85,.93,1]),
  HeronThrust:observed('heron-fight',[20,27,31,35,41,44,47,51,54,57,59,64],[0,.11,.21,.31,.41,.48,.52,.57,.64,.72,.8,1]),
  HeronSpin:observed('heron-fight',[52,56,60,63,65,67,69,71,74,77,81,86],[0,.12,.21,.31,.4,.48,.55,.63,.72,.8,.9,1]),
  HeronVault:observed('heron-fight',[85,89,94,99,102,108,112,115,117,119,120,124,129,137,147],
    [0,.11,.21,.28,.37,.45,.52,.58,.6,.66,.7,.76,.84,.91,1])
})
for(const spans of Object.values(sourceFragments))Object.freeze(spans)

function rangeFor(pose){
  if(typeof pose==='string')return Object.hasOwn(sourceRanges,pose)?sourceRanges[pose]:undefined
  return windows.has(pose)?pose:undefined
}
// A paused first or last sample in a bake has a vertical tangent when
// inverted. If the clip joins a moving body it would kick a limb in a
// single frame. Keep every film key and use the incoming/outgoing secant
// at the boundaries. Studio can still inspect the unchanged bake above.
const connected=new WeakMap()
export function movingClock(pose){
  const r=rangeFor(pose)
  if(!r||!slopes.has(r))return r
  if(connected.has(r))return connected.get(r)
  const clock=Object.freeze({...r})
  const m=slopes.get(r).slice()
  const secant=([x,u],[y,v])=>(y-x)/(v-u)
  m[0]=secant(r.keys[0],r.keys[1])
  m[m.length-1]=secant(r.keys.at(-2),r.keys.at(-1))
  windows.add(clock);slopes.set(clock,m);connected.set(r,clock)
  return clock
}
export function sourceSeconds(pose){
  return rangeFor(pose)?.seconds
}
function valueAt(record,i,t){
  const [a,p]=record.keys[i],[b,q]=record.keys[i+1]
  const d=q-p,u=(t-p)/d
  if(record.curve==='linear')return a+(b-a)*u
  if(record.curve==='cosine')return a+(b-a)*(.5-.5*Math.cos(Math.PI*u))
  const m=slopes.get(record)
  return a+(b-a)*u*u*(3-2*u)+d*u*(1-u)*(m[i]*(1-u)-m[i+1]*u)
}
// Cue lookup: normalized GLB phase -> local film seconds.
export function timeAtPhase(pose,phase){
  const record=rangeFor(pose)
  if(!record)return
  const {keys,start,seconds}=record
  if(!(phase>keys[0][1]))return 0
  if(phase>=keys.at(-1)[1])return seconds
  let i=0
  while(keys[i+1][1]<phase)i++
  return (valueAt(record,i,phase)-start)/fps
}
// Invert the actual bake curve. Fitting a second Hermite through swapped
// axes would change both the rail contact and the first stance after it.
export function sampleSource(pose,elapsedSeconds){
  const record=rangeFor(pose)
  if(!record)return
  const {keys,start,seconds}=record
  if(!(elapsedSeconds>0))return keys[0][1]
  if(elapsedSeconds>=seconds)return keys.at(-1)[1]
  const frame=start+elapsedSeconds*fps
  let i=0
  while(keys[i+1][0]<frame)i++
  const [a,p]=keys[i],[b,q]=keys[i+1]
  if(frame<=a)return p
  if(frame>=b)return q
  const u=(frame-a)/(b-a)
  if(record.curve==='linear')return p+(q-p)*u
  if(record.curve==='cosine')return p+(q-p)*Math.acos(1-2*u)/Math.PI
  let lo=p,hi=q
  for(let n=0;n<30;n++){
    const m=(lo+hi)/2
    if(valueAt(record,i,m)<frame)lo=m
    else hi=m
  }
  return (lo+hi)/2
}
