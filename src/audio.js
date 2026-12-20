// Lanternfall Â· 128 BPM Â· Music and Foley rendered entirely by tools/score.py.
// The score's phase lives on the audio clock. Gameplay can slow for a parry
// without slowing the orchestra or detuning ringing notes.
import {local,world} from './route.js'
import {fireworks,track,moves,silkBeats,sequences} from './choreography.js'
import {slidePhase} from './parkour.js'
import {actionPhase,actionTime} from './performance.js'
import {sourceSeconds,timeAtPhase,movingClock} from './source-clock.js'
import {segment} from './contact.js'
import {Vector3} from 'three'

const BEAT = 60 / 128
const cents = semitones => 2 ** (semitones / 12)
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const fetchLocal = async name => {
  const response = await fetch('audio/' + name)
  if (!response.ok) throw new Error(name + ' ' + response.status)
  return name.endsWith('.json') ? response.json() : response.arrayBuffer()
}

// Each phrase spans eight beats. Entries give the pickup, MIDI pitch, duration
// in beats for flute notes, and optional emphasis. Plucked notes ring freely.
const PHRASES = [
  [[0,62],[.75,67],[1.5,69],[2.75,72],[3.25,69],[4,67],[5.5,62],[6.75,57]],
  [[.5,67,1.25],[1.75,69,.51],[2.25,72,2],[5.25,67,1.25],[6.5,64,.69]],
  [[.5,65],[1.25,69],[1.75,72],[2.5,74],[4,72],[5.5,69],[6.25,65],[7,60]],
  [[0,67,1.66],[1.5,65,.62],[2.125,62,2.06],[5,57,2.07]],
  [[0,57],[.5,62],[1.75,65],[2.25,69],[4.5,72],[5,74],[5.625,72],[6.375,69]],
  [[.25,72,1.72],[2,76,.45],[2.5,79,1.26],[4.25,76,.88],[5.25,74,2.12]],
  [[1,62],[1.5,67],[2.75,70],[4,65],[4.75,69],[5.5,72],[6.5,74]],
  [[0,69,1.78],[1.75,67,.6],[2.5,64,1.33],[4.5,60,1.04],[5.5,57,1.48]],
  [[0,74,1.66],[1.5,72,.57],[2.12,69,.84],[3,67,1.53],[5.5,62,1.88]],
  [[.5,60],[1,67],[1.5,72],[2.25,76],[3,74],[4.5,72],[5,67],[6.5,64]],
  [[.25,65,2.32],[2.75,70,.64],[3.32,69,1.69],[5.5,65,1.75]],
  [[0,55],[.75,62],[1.5,67],[3,65],[4.5,64],[5.25,60],[6.5,57]],
  [[.5,62,1.43],[2,69,1.5],[3.5,65,.75],[4.375,67,1.75],[6.75,60,.93]],
  [[1,55],[2.5,60],[3.25,64],[4,67],[5,72],[5.75,74],[6.5,76]],
  [[0,74,1.92],[1.75,70,.76],[2.5,67,1.75],[5,65,2.44]],
  [[0,69],[.5,67],[1.5,64],[2.25,62],[4,57],[5.5,60],[6.25,62]],
]
const ROOTS = {pick:[50,57,62,67,72,77,81], flute:[62,67,72,77]}
const MASTER = .803

// Peak of the 25 ms energy envelope in the rendered take. Position this
// crest just ahead of the crossing, independent of the collision result.
const PASS_PEAK = {edgePass:.132,pointPass:.109,turnPass:.169,dropPass:.192,
  liftPass:.166,mothPass:.088,hammerPass:.296,staffPass:.197,silkPass:.163,hookPass:.117}
// Sample, speed, level, half-width of the stereo path, impact weight.
const ATTACKS = {
  Cut:        ['edgePass',   1.11,.206,.32,0],
  Return:     ['liftPass',   1.16,.214,.39,1],
  Finish:     ['dropPass',    .99,.24, .19,2],
  Rush:       ['pointPass',  1.13,.226,.11,1],
  Whirl:      ['turnPass',    .88,.234,.59,1],
  Plunge:     ['dropPass',    .79,.241,.12,2],
  Rising:     ['liftPass',    .84,.232,.28,1],
  Riposte:    ['edgePass',   1.32,.23, .36,1],
  Cross:      ['mothPass',   1.03,.201,.41,0],
  Blossom:    ['turnPass',   1.11,.171,.48,2],
  ReedCounter:['edgePass',    .88,.207,.28,1],
  ReedThrust: ['pointPass',   .93,.221,.13,1],
  MothRight:  ['mothPass',   1.17,.208,.38,0],
  MothLeft:   ['mothPass',    .96,.213,.43,0],
  MothLeap:   ['mothPass',   1.11,.222,.46,1],
  IronSweep:  ['hammerPass', 1.19,.244,.45,2],
  IronSmash:  ['hammerPass',  .89,.26, .14,2],
  HeronThrust:['pointPass',   .72,.22, .13,1],
  HeronSpin:  ['staffPass',  1.13,.22, .54,1],
  HeronVault: ['staffPass',   .83,.245,.29,2]
}
// The support leg taking the weight of an attack. Use the plant intervals
// from each action. Plunge and Heron Vault already own a ground contact.
const SUPPORT={
  Cut:'R',Return:'R',Finish:'R',Rush:'R',Whirl:'R',WhirlL:'L',Rising:'L',
  Riposte:'R',Cross:'R',Blossom:'L',ReedCounter:'L',ReedThrust:'L',
  MothRight:'R',MothLeft:'L',MothLeap:'R',IronSweep:'L',IronSmash:'R',
  HeronThrust:'L',HeronSpin:'L'
}

// Phase, sample (a number means the material underfoot), gain, rate, pan,
// duration and optional final pan. Timing follows the support and shoulder
// markers in the movement animations. Ordinary land and gait remain separate.
const MOVEMENT={
  Start:[[.36,1,.098,1.093,.082,.136],[.75,0,.106,1.122,-.082,.151]],
  Stop:[[.24,'sole',.072,.866,.128,.293],[.30,1,.103,.929,.089,.137],
    [.61,2,.074,1.079,-.093,.16],[.64,'cloth',.047,.912,-.117,.281]],
  Turn:[[.14,'sole',.093,.979,.111,.203],[.43,0,.086,1.047,-.098,.154],
    [.49,'cloth',.072,1.22,-.156,.238,.227]],
  FlipLoad:[[.442,'leather',.076,1.267,-.124,.177],[.87,2,.164,1.154,.074,.185]],
  Flip:[[.014,'cloth',.117,.933,-.139,.273,.097],
    [.245,'clasp',.071,.915,-.126,.184],[.49,'silkSnap',.079,1.213,.123,.196],
    [.706,'cloth',.094,1.054,.184,.331,-.12]],
  FlipLand:[[.398,'silk1',.097,.814,-.116,.14],[.78,'leather',.051,1.232,.069,.153]],
  // The flutter builds for 160 ms before its crest at the shoulder dip.
  Drift:[[.065,'cloth',.073,.96,-.147,.315,.241],[.122,'flutter',.069,1.176,.127,.383]]
}

// JumpLoad hands the left toe over to Leap at frame 110 in profile.
// The actual plants and departures come from foot, jump and land.
const JUMP_DETAIL={
  JumpLoad:[[.54,'leather',.069,1.223,-.124,-.124,.149]],
  HopLoad:[[.32,'cloth',.069,1.022,.133,-.088],[.61,'sole',.071,1.251,-.097,-.097,.183]],
  BladeLoad:[[.09,'leather',.073,1.355,.099,.099,.109]],
  BladeLand:[[.28,'clasp',.063,1.163,.174,.174,.146]],
  Fall:[[.54,'cloth',.058,.931,-.116,.109,.242]],
  JumpLand:[[.16,'leather',.075,1.187,.129,.129,.213]],
  HopLand:[[.091,'cloth',.09,1.032,.092,-.092],[.49,'leather',.052,1.08,-.094,-.094,.203]]
}

// Bloom frames at 24 Hz. The two passes crest on frames 45 and 53 with
// both arcs circling the same way. Boots receive the pivot as the hands
// gather the petals. Steel at 87 and 102 belongs to the combat events.
const STORM=[
  [30,'cloth',.097,.936,-.178,.083],[35,'leather',.082,1.211,.117],
  [37,'sole',.091,1.143,-.116],[39,'flutter',.09,1.198,-.238,.22],
  [42.8,'petalTurn',.216,1.047,.326,-.292],[47,'cloth',.102,1.221,-.176,.15],
  [50.5,'petalTurn',.254,.935,.391,-.34],[53,'silkSnap',.077,.926,.196],
  [57,'stone1',.112,1.036,.137],[58,'leather',.098,1.071,-.139],
  [60,'stone0',.092,1.232,-.127],[62,'petalRain',.069,1.417,.308,-.18],
  [67,'gather',.074,.641,.151,-.132],[76,'exhale',.092,1.148,.086],
  [81.25,'silkPass',.174,.971,.359,-.271],[83,'sole',.082,1.076,.153],
  [90,'leather',.084,1.141,-.134],[95.9,'turnPass',.191,.85,-.348,.38],
  [98,'stone2',.103,.896,.136],[99,'stone0',.116,.988,-.134],
  [111,'cloth',.091,.896,.18,-.115]
].map(([frame,...args])=>[(frame-30)/90,...args])

// Only a real contact sets the blades ringing. A frame-zero bind has no
// approach. All other crossings have air moving just ahead of the weapon.
// Each arc gives source, playback rate, level, then approach and exit pan.
// The closer shots use tip positions projected onto the moving camera's
// right vector. Short pommel and shoulder checks stay on the courier's side.
const SILK={
  SilkChain:{
    arcs:[['silkPass',1.11,.247,-.266],['silkPass',1.213,.228,.282],['silkPass',.882,.281,-.285]],
    // Grip releases, support catches and distant withdrawal at 24 fps.
    steps:[[6,'bind',.081,1.027,-.12],[15,'leather',.117,1.134,.091],
      [19,'sheath',.109,1.57,-.174],[23,'stone0',.098,1.17,.126],
      [39,'sole',.087,1.146,.148],[51,'stone2',.101,.98,-.146],
      [62,'cloth',.111,.811,-.19],[69,'stone1',.143,.926,.181],
      [76,'exhale',.127,1.01,-.182],[85,'sole',.121,.81,.22],
      [89,'stone0',.117,.853,.28],[99,'stone1',.094,1.031,.272]]
  },
  SilkWhirl:{
    arcs:[['silkPass',.958,.229,-.32],['silkPass',.848,.27,-.391]],
    steps:[[8,'bind',.095,.807,-.074],[12,'clasp',.133,1.181,.191],
      [17,'stone0',.103,1.132,.168],[22,'cloth',.103,.857,-.16],
      [34,'stone1',.121,.832,-.128],[41,'clasp',.082,.864,.192],
      [60,'sole',.088,1.11,-.167],
      [67,'turnPass',.19,.889,.378,-.389],[72,'cloth',.147,.872,-.32,.361],
      [74,'stone2',.146,.831,-.097],[81,'stone1',.099,.893,.191],
      [82,'exhale',.126,.897,-.16],[93,'sole',.117,.825,.214],
      [99,'stone2',.113,.873,.219],[107,'stone0',.098,1.015,.264]]
  },
  SilkPlunge:{
    arcs:[['mothPass',1.31,.146,-.177],['silkPass',.817,.261,.347],
      ['silkPass',1.035,.232,.352],['edgePass',.869,.244,.278]],
    steps:[[9,'bind',.087,1.231,-.164],[20,'stone1',.104,.926,.184],
      [28,'sole',.092,1.135,-.191],[31,'liftPass',.187,.927,-.198,.276],
      [35,'stone2',.18,.839,.129],[35,'weight1',.17,.951,0],
      [39,'flutter',.157,.927,.232],[50,'cloth',.093,.766,.254],
      [59,'exhale',.127,.961,.228],[73,'sole',.124,.812,-.168],
      [82,'cloth',.122,1.131,.151],[87,'stone0',.115,.848,.224],
      [92,'stone1',.104,.961,-.212],[101,'leather',.083,1.073,.197],
      [113,'sole',.091,.913,-.241]]
  },
  SilkMoth:{
    hits:['hook','lowHook','lever','check'],
    arcs:[['hookPass',1.049,.224,.253,-.054],['mothPass',.846,.246,-.332,.112],
      ['hookPass',1.173,.232,-.567,.153],['turnPass',1.081,.219,-.248,-.085]],
    steps:[[3,'stone0',.112,1.107,.209],[8,'cloth',.11,.842,-.216,.143],
      [16,'edgeRub',.125,1.24,.043,-.103],[25,'crescent',.107,1.14,.17],
      [31,'stone1',.124,.961,-.173],[35,'sole',.091,.819,.179],
      [43,'edgeRub',.133,1.029,-.104,.085],[53,'leather',.103,1.137,.15],
      [58,'stone2',.129,.88,-.158],[63,'flutter',.109,1.457,.188,-.227],
      [80,'cloth',.145,.79,-.219,.193],[86,'stone0',.134,.976,-.179],
      [98,'sole',.119,.787,.192],[102,'stone2',.134,.876,.229],[111,'crescent',.079,.931,.245]]
  },
  SilkIron:{
    hits:['neck','bracer','helmet'],
    arcs:[['hammerPass',.842,.267,.365,-.119],['edgePass',1.074,.231,-.343,.224],
      ['dropPass',.88,.254,-.438,.253]],
    steps:[[4,'leather',.092,.942,-.181],[10,'plates',.118,.862,.196],
      [18,'stone2',.13,.786,.202],[26,'cloth',.131,.743,-.241],
      [38,'edgeRub',.112,.931,.097,-.081],[43,'silkPass',.131,1.226,.281,-.255],
      [50,'stone1',.12,1.113,-.188],[68,'stone1',.159,.903,-.232],
      [70,'liftPass',.164,1.035,-.162,.126],[75,'flutter',.125,1.09,.176],
      [84,'stone0',.141,.85,-.125],[92,'plates',.123,.739,.19],
      [97,'stone1',.177,.772,.251],[103,'sole',.131,.778,.276],[112,'exhale',.098,.749,.245]]
  },
  SilkHeron:{
    hits:['point','haft','pommel'],
    arcs:[['pointPass',.789,.223,-.063,-.304],['staffPass',1.19,.227,-.261,.22],
      ['silkPass',.91,.217,-.257,-.087]],
    steps:[[7,'shaft',.081,1.163,.225],[13,'cloth',.106,.912,-.184],
      [21,'stone1',.123,1.097,.19],[35,'sole',.098,.993,-.216],
      [39,'stone0',.162,.941,-.214],[40,'staffPass',.214,.959,-.431,.444],
      [41,'flutter',.155,1.312,-.198,.222],[51,'stone2',.166,.83,-.161],
      [62,'leather',.123,1.07,-.151],[68,'stone1',.139,1.114,-.165],
      [78,'cloth',.113,.84,.118,.256],[86,'stone2',.159,.868,.21],
      [94,'sole',.104,.882,.264],[102,'stone1',.117,.947,.27],[111,'shaft',.114,.908,.262]]
  },
  ReadReed:{
    hits:['bind','steel','hold','lever'],
    reply:[4,'pointPass',.225,.876,-.089,-.319],
    arcs:[['silkPass',1.151,.216,-.331,.186],['edgePass',.947,.22,-.344,.182],
      ['mothPass',1.267,.14,.126,-.12]],
    steps:[[4,'leather',.116,.975,.132],[10,'sole',.092,.89,-.226],
      [19,'stone1',.12,.934,-.182],[36,'cloth',.101,.871,.191],
      [46,'stone0',.12,1.133,-.189],[57,'edgeRub',.148,.978,-.076,.082],
      [74,'silkSnap',.104,1.02,.216],[80,'stone2',.13,.92,.192],
      [92,'exhale',.121,1.217,-.241],
      [108,'leather',.089,1.077,.237],[114,'sole',.12,1.061,-.203]]
  },
  ReadMoth:{
    hits:['doubleHook','lever'],
    reply:[3,'mothPass',.242,.734,.156,-.343],
    arcs:[['hookPass',1.043,.234,-.409,.17],['liftPass',1.114,.229,.129,-.061]],
    // The first cut clears her, then both hooks hold for a full second.
    steps:[[6,'crescent',.082,.92,.198],[13,'stone1',.117,1.069,-.186],
      [19,'cloth',.105,.865,-.19],[23,'hookPass',.234,.863,-.426,.402],
      [29,'sole',.104,1.126,.236],[35,'stone0',.134,.895,-.16],
      [45,'edgeRub',.148,.914,.119,-.069],[55,'leather',.123,.979,-.176],
      [57,'edgeRub',.124,1.049,-.095,.069],[64,'stone2',.117,1.17,.184],
      [76,'crescent',.115,1.139,.227],[81,'cloth',.109,1.037,-.202],
      [88,'stone1',.142,.927,-.193],
      [91,'flutter',.102,1.132,-.215],[98,'stone2',.165,.824,-.212],
      [105,'sole',.113,.939,.24],[113,'crescent',.078,1.036,.261]]
  },
  ReadIron:{
    hits:['maul','neck','scrape'],
    reply:[10,'hammerPass',.291,.814,.185,.018],
    arcs:[['hookPass',.753,.249,-.219,.168],['silkPass',1.052,.211,-.23,.263],
      ['liftPass',.93,.163,.234,.066]],
    steps:[[4,'plates',.096,.847,.208],[12,'stone1',.119,.98,-.202],
      [29,'sole',.122,.9,.178],[34,'cloth',.097,1.141,-.231],
      [43,'edgeRub',.145,.78,-.026,.123],[56,'leather',.111,.841,.173],
      [69,'stone2',.131,.841,-.226],[77,'plates',.121,.909,.241],
      [84,'cloth',.139,.832,.266],[91,'stone0',.161,.768,.162],
      [99,'sole',.128,.878,-.242],
      [111,'plates',.094,.896,.163]]
  },
  ReadHeron:{
    hits:['point','haft','bat'],
    reply:[4,'pointPass',.231,.742,-.185,-.269],
    arcs:[['silkPass',.921,.223,-.43,.25],['edgePass',1.124,.215,-.448,.208],
      ['staffPass',1.291,.208,-.187,-.277]],
    steps:[[6,'cloth',.101,.846,-.181],[14,'stone1',.129,.934,-.226],
      [31,'shaft',.104,1.091,.237],[39,'sole',.119,1.01,-.231],
      [46,'leather',.097,1.012,-.182],[52,'stone2',.114,.957,.216],
      [63,'edgeRub',.127,1.483,.082,-.114],[80,'cloth',.118,1.21,-.167],
      [93,'exhale',.109,1.147,-.229],
      [104,'stone1',.108,.869,-.267],[113,'shaft',.096,1.128,.227]]
  }
}
for(const [pose,take] of Object.entries(SILK)){
  const beats=silkBeats[pose]||[]
  // The seven close cameras put steps behind the blades in the mix.
  if(take.hits)for(const step of take.steps){
    if(/^(stone|sole|leather|plates|cloth)/.test(step[1]))step[2]*=.716
  }
  if(take.reply){
    // A threatening point or sweep has no pre-authored impact. Its air
    // precedes the game's guard decision by the first value in frames.
    const [before,...pass]=take.reply
    take.steps.push([sequences[pose].threat-before,...pass])
  }
  take.arcs.forEach(([sample,rate,level,pan,end=-pan],i)=>{
    const lead=PASS_PEAK[sample]/rate+.039
    const crossing=beats[i+(beats[0]===0?1:0)]
    if(Number.isFinite(crossing)) take.steps.push([crossing-24*lead,sample,level,rate,pan,end])
  })
  take.steps.sort(([a],[b])=>a-b)
}

// The footage has a heel, side boot, palm and a single continuous drag.
// End under the foot as the courier rolls onto the toe. No tumbling hit.
const skidClock=movingClock('Slide')
const skidDuration=skidClock.seconds
const skidSpan=(timeAtPhase(skidClock,.729)-timeAtPhase(skidClock,.19))/skidDuration
function skidding(ground,tone,long) {
  const grain={stone:'stoneFall',wood:'plank',tile:'crackle',silk:'cloth'}[ground]
  const drag={stone:.159,wood:.136,tile:.142,silk:.083}[ground]
  return [[.021,'cloth',.119,.846*tone,.128,-.106],
    [.19,ground+(tone>1?'1':'0'),.142,.914*tone,.128],
    [.19,long?'longDrag':'slideDrag',drag*(long?.81:1),1,.12,-.107],
    [.213,ground+'2',.083,1.144/tone,-.123],[.222,'leather',.09,.902*tone,-.169],
    [.224,'weight1',ground==='silk'?.068:.113,.937*tone,0],
    [.227,grain,.073,.914/tone,-.122,.075,.41],[.453,'cloth',.08,1.043*tone,-.177,.134],
    [.71,'leather',.071,1.243/tone,-.158],[.742,'sole',.096,1.063*tone,.143],
    [.865,ground+'0',.109,1.192/tone,.106],[.865,'cloth',.076,1.193*tone,.132,-.109]]
}

function weapon(g,e) {
  return clamp(e.style ?? g.keeper?.style ?? (g.keeper?.level || 1)-1,0,3)
}
function combatPose(e,g) {
  const pose=e.contact?.clip||e.pose||moves[e.move]||g.act?.pose||moves[g.act?.name]||moves[e.type]
  return pose==='WhirlL'?'Whirl':pose
}

// The same Blender samples that resolve a collision also describe its air
// sound. Read only on attack start. The spear tip slows at full extension,
// so include the approach when measuring its speed. The sign of the lateral
// travel comes from the tip crossing the courier's field of view.
const hilt=new Vector3(), tip=new Vector3(), previous=new Vector3()
function travel(g,keeper,clip,mark,clock) {
  const actor=keeper?g.keeper:g.p
  if(!actor||!Number.isFinite(actor.face)||!Number.isFinite(mark[1])||!(clock.dur>0)) return null
  const role=keeper?'keeper':'courier'
  // Equal intervals of real motion can span very different amounts of the
  // animation. Measure the tip in metres per second across the actual cut.
  const sample={...clock,age:actionTime(clock,mark[1])},hand=mark[3]
  const dt=Math.min(.045,clock.dur*.04)
  const co=Math.cos(g.p.face),si=Math.sin(g.p.face)
  let speed=0,lateral=0
  for(let i=-4;i<=1;i++){
    if(!segment(role,clip,actionPhase(sample,i*dt),actor,hilt,tip,hand)) return null
    if(i>-4) speed=Math.max(speed,tip.distanceTo(previous)/dt)
    if(i>=0)lateral+=(tip.x-previous.x)*co+(tip.z-previous.z)*si
    previous.copy(tip)
  }
  if(!Number.isFinite(speed))return null
  return {speed,lateral}
}

function gain(ctx, target, value = 1) {
  const n = ctx.createGain()
  n.gain.value = value
  n.connect(target)
  return n
}

function fade(node, amount, now, smooth = .115) {
  const p = node.gain
  p.cancelScheduledValues(now)
  p.setTargetAtTime(amount, now, smooth)
}

function makeSpace(ctx, target, sway) {
  // A short, asymmetric reflection under movement and the live melody.
  const rate = ctx.sampleRate
  const ir = ctx.createBuffer(2, Math.floor(rate * 1.73), rate)
  const room = ctx.createConvolver()
  room.normalize = false
  for (let c = 0; c < 2; c++) {
    const x = ir.getChannelData(c)
    let low = 0
    for (let i = Math.ceil(.026*rate); i<x.length; i++) {
      low += (sway(-1,1)-low)*.28
      x[i] = low * .043 * Math.exp(-4.7*i/rate) * clamp((i/rate-.026)*15)
    }
    for (const [t,level] of [[.018,.22],[.041,.18],[.073,.155],[.107,.131]]) {
      x[Math.round(rate*(t+c*.005))] += level
    }
  }
  room.buffer = ir
  room.connect(target)
  return room
}

// A powder crack, scattered smaller reports and the darker sound returning
// off the mountains. Render two variations while the rest of the bank loads.
function firework(ctx, sway) {
  const hz = ctx.sampleRate
  const buffer = ctx.createBuffer(1,Math.round(hz*1.32),hz)
  const wave = buffer.getChannelData(0)
  function puff(delay,decay,amplitude,low,high) {
    const start = Math.round(delay*hz)
    const a=1-Math.exp(-Math.PI*2*high/hz), b=1-Math.exp(-Math.PI*2*low/hz)
    const fall=Math.exp(-1/(hz*decay))
    let lp=0, hp=0
    for(let i=start;i<Math.min(wave.length,start+Math.round(5*decay*hz));i++){
      lp+=(sway(-1,1)-lp)*a
      hp+=(lp-hp)*b
      wave[i]+=(lp-hp)*amplitude
      amplitude*=fall
    }
  }
  puff(0,.031,.96,168,3160)
  puff(.008,.12,1.91,56,476)
  for(let i=0;i<31;i++) {
    const at=sway(.083,.438)
    puff(at,sway(.003,.01),sway(.067,.366)*(1-at),529,sway(2110,5560))
  }
  for(const delay of [.154,.247,.434,.71]){
    puff(delay,.097,.503*(1-delay),73,776)
  }
  const scale=.91/wave.reduce((v,x)=>Math.max(v,Math.abs(x)),0)
  for(let i=0;i<wave.length;i++) wave[i]*=scale
  return [0,buffer.duration,buffer]
}

// Early reflections off a covered gallery or a stone courtyard arrive well
// before the mountain reverb. Both routes stay connected during transitions.
function reflections(ctx, bus, target) {
  const send = gain(ctx, target, 0)
  for (const [time,pan,hz] of [[.028,-.63,3560],[.046,.48,2660]]) {
    const delay = ctx.createDelay(.12)
    const low = ctx.createBiquadFilter()
    const place = ctx.createStereoPanner()
    delay.delayTime.value = time
    low.type = 'lowpass'
    low.frequency.value = hz
    place.pan.value = pan
    bus.connect(delay).connect(low).connect(place).connect(send)
  }
  return send
}

function surface(g, kind) {
  if (['silk','tile','wood','stone'].includes(kind)) return kind
  if (kind === 'ship' && g.section?.landing === 'silk' && g.p.y > g.section.y + 2.58) return 'silk'
  if (['ship','ferry','ropeway','bridge','split','dock','barge','timber'].includes(kind)) return 'wood'
  return kind === 'roof' ? 'tile' : 'stone'
}

function direction(g, point) {
  if (!point || !g.p || !Number.isFinite(point.x+point.z)) return 0
  const source=Number.isFinite(g.pair?.camera?.face)?g.pair.camera:g.p
  const x = point.x-source.x, z = point.z-source.z
  return clamp((x*Math.cos(source.face) + z*Math.sin(source.face))/Math.max(2.4,Math.hypot(x,z)), -.73, .73)
}

export class AudioDirector {
  constructor({prewarm=true, random=Math.random, rehearsalOf=null}={}) {
    this.sway=(lo,hi)=>lo+(hi-lo)*random()
    this.paused = false
    this.muted = false
    this.ready = false
    this.disposed = false
    this.step = 0
    this.pending = []
    this.recent = new Map()
    this.active = new Set()
    // Hero, keeper, pair, slide, cuff and jump. Each can be interrupted.
    this.swings = [null,null,null,null,null,null]
    this.motion = null
    this.lineCast = null
    this.slice = 0
    this.tracks = {}
    this.nextMix = 0
    this.nextEave = 4.5
    this.nextDeck = 0
    this.nextShop = 0
    this.nextBrush = 0
    this.nextFoot = 0
    this.opponentStep = 0
    this.lastHeading = null
    this.lastSpeed = 0
    this.stillSince = 0
    this.ended = false
    this.rehearsal=null
    if(rehearsalOf){
      // Same device and decoded buffers, entirely separate gain, compressor,
      // reflection paths, source clocks and event history. No second fetch.
      this.ctx=rehearsalOf.ctx
      this.bank=rehearsalOf.bank
      this.cues=rehearsalOf.cues
      this.mixGraph(rehearsalOf.room.buffer)
      this.edge.gain.value=1.84
      this.wall.gain.value=.129
      const backing=rehearsalOf.tracks
      this.loop('road',backing.road.input.buffer,0,30,this.music,.413)
      this.loop('duel',backing.duel.input.buffer,0,15,this.music,.392)
      this.loop('wind',backing.wind.input.buffer,.2,16,this.environment,.074)
      this.startGraph()
      return
    }
    this.available = typeof globalThis.AudioContext !== 'undefined' || typeof globalThis.webkitAudioContext !== 'undefined'
    if (this.available) {
      this.loading = Promise.all(['voices.json','voices.flac','terraces.mp3','procession.mp3','city.mp3'].map(fetchLocal))
        .catch(err => { this.unavailable(err) })
      // Some drivers synchronously open the audio device. Do that work with
      // the initial asset loads, well before the first movement key.
      if (prewarm) {
        try { this.open(true) }
        catch { this.ctx=null } // Some browsers require construction inside a gesture.
      }
    }
  }

  unavailable(err) {
    this.available = false
    console.warn('Lanternfall audio unavailable', err)
  }

  open(suspend) {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext
    this.ctx = new Context({latencyHint:'interactive'})
    if (suspend && this.ctx.state==='running') this.ctx.suspend().catch(()=>{})
    this.preparing = this.prepare().catch(err=>this.unavailable(err))
  }

  // Call directly from keydown or pointerdown. Decoding never delays input.
  async unlock() {
    if (!this.available || this.disposed) return false
    this.gesture=true
    try {
      if (!this.ctx) this.open(false)
      const running = this.ctx.state === 'running' ? null : this.ctx.resume()
      if (running) await running
      if (this.ready) return true
      await this.preparing
      if (!this.ready && this.available && !this.disposed) this.startGraph()
      return this.ready
    } catch (err) {
      this.unavailable(err)
      return false
    }
  }

  async prepare() {
    const ctx = this.ctx
    const files = await this.loading
    if (!files || this.disposed) return
    this.loading = null
    this.cues = files[0]
    const [bank, road, percussion, city] = await Promise.all(files.slice(1).map(data=>ctx.decodeAudioData(data)))
    if (this.disposed) return
    this.bank = bank
    // The launch take includes the jaw closing at 142 ms. Address the jaw
    // separately so an early release cannot hit a ring the line never reached.
    this.cues.jaw = [this.cues.cast[0]+.142,this.cues.cast[1]-.142]
    this.cues.gold0 = firework(ctx,this.sway)
    this.cues.gold1 = firework(ctx,this.sway)
    this.mixGraph()
    this.ambience(road,percussion,city)
  }

  mixGraph(impulse) {
    const ctx=this.ctx
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -6
    limiter.ratio.value = 9
    limiter.knee.value = 5
    limiter.attack.value = .002
    limiter.release.value = .17
    this.output = gain(ctx, ctx.destination, 0)
    limiter.connect(this.output)
    this.music = gain(ctx, this.input(limiter))
    this.melody = gain(ctx, this.input(this.music))
    // Give the direct edge of a steel contact some presence over the drums.
    // Keep the distant reflections and the score at their original colour.
    this.edge = ctx.createBiquadFilter()
    this.edge.type='highshelf'
    this.edge.frequency.value=2570
    this.edge.gain.value=0
    this.edge.connect(this.input(limiter))
    this.effects = gain(ctx, this.edge)
    this.environment = gain(ctx, this.input(limiter))
    const room = this.room = impulse ? ctx.createConvolver() : makeSpace(ctx, this.input(limiter),this.sway)
    if(impulse){
      room.normalize=false
      room.buffer=impulse
      room.connect(this.input(limiter))
    }
    this.melody.connect(gain(ctx,room,.323))
    this.effects.connect(gain(ctx,room,.221))
    this.wall = reflections(ctx,this.effects,this.input(limiter))
  }

  ambience(road,percussion,city) {
    const ctx=this.ctx
    this.gust = ctx.createStereoPanner()
    this.air = ctx.createBiquadFilter()
    this.air.type = 'lowpass'
    this.air.Q.value = .23
    this.air.frequency.value = 3400
    this.air.connect(this.gust).connect(this.input(this.environment))
    this.loop('road',road,0,30,this.music,.755)
    this.loop('duel',percussion,0,15,this.music)
    this.loop('wind',city,.2,16,this.environment,.073)
    this.loop('rush',city,16.6,8,this.air)
    this.loop('wire',city,51,4.5,this.air)
    this.stalls = ctx.createStereoPanner()
    this.stalls.connect(this.input(this.environment))
    this.loop('market',city,25,16,this.stalls)
    this.falls = ctx.createStereoPanner()
    this.falls.connect(this.input(this.environment))
    this.loop('water',city,41.4,9,this.falls)
    // The main sheet sits across the gorge. Fine spray is heard close to
    // the listener, as a wider, higher band of water moving at a different rate.
    const veil = ctx.createBiquadFilter()
    veil.type = 'highpass'
    veil.frequency.value = 1340
    veil.Q.value = .52
    veil.connect(this.input(this.environment))
    this.loop('spray',city,41.4,9,veil)
    this.tracks.spray.input.playbackRate.value = 1.12
  }

  get now() { return this.ctx.currentTime }
  // Live voices connect directly. An offline movie can use ordered submixes.
  input(bus) { return bus }

  startGraph() {
    this.start = this.now+.022
    for (const {input,offset} of Object.values(this.tracks)) input.start(this.start,offset)
    this.ready = true
    this.applyVolume()
    for (const [event,game,at] of this.pending) {
      if (this.now-at < .18) this.event(event,game)
    }
    this.pending.length = 0
  }

  loop(name, buffer, offset, seconds, bus, level=0) {
    const ctx = this.ctx
    const input = ctx.createBufferSource()
    input.buffer = buffer
    input.loop = true
    input.loopStart = offset
    input.loopEnd = Math.min(offset + seconds,buffer.duration)
    const fader = gain(ctx, this.input(bus), level)
    input.connect(fader)
    this.tracks[name] = {input, fader, offset}
  }

  applyVolume() {
    if (this.ready) fade(this.output, this.paused || this.muted ? 0 : MASTER, this.now, .022)
  }
  setMuted(muted) {
    this.muted=!!muted
    if(this.muted)this.endRehearsal()
    this.applyVolume()
  }
  pause(paused) {
    this.paused=!!paused
    this.endRehearsal()
    this.applyVolume()
  }

  // Only the preview owns this graph. A scrub rebuilds pose history, which
  // can contain several old contacts. Discard it all before resuming.
  rehearse(sim,dt,events=[],seek=false) {
    const solo=!sim?.pair&&sim?.act?.pose==='PetalStorm'
    const q=solo?sim.act:sim?.pair
    const steps=solo?STORM:SILK[q?.pose]?.steps
    if(!this.ready||!this.paused||this.muted||this.disposed||!steps||
       (typeof document!=='undefined'&&(document.hidden||!document.hasFocus()))||
       seek||!(dt>0)||!Number.isFinite(q.age)){
      this.endRehearsal()
      return
    }
    let studio=this.rehearsal
    const span=q.dur??q.duration??5
    const loop=studio?.clip===q.pose&&studio.cursor>span-.3&&q.age<.3
    if(studio&&!loop&&(studio.owner!==q||q.age<studio.cursor||q.age-studio.cursor>Math.max(.22,dt*2))){
      this.endRehearsal()
      studio=null
    }
    const fresh=!studio
    if(fresh)studio=this.rehearsal=new AudioDirector({rehearsalOf:this})
    if(fresh||loop){
      // Let the wind and strings span the seam between performances.
      studio.stopSwing(2)
      studio.recent.clear()
      studio.swings[2]={voices:[]}
      studio.heard=new Set()
      studio.clip=q.pose
      studio.owner=q
      studio.cursor=0
    }
    const change=q.age-studio.cursor
    const late=fresh&&change>dt*1.5+.021
    const tempo=clamp(q.previewSpeed||(late?1:change/dt||1),.25,1.5)
    studio.cursor=q.age
    // Preserve the natural pitch of each impact at every speed. Shorten
    // or lengthen the approach mildly and position its crest on the frame.
    const colour=tempo**.24
    for(let i=0;i<steps.length;i++){
      if(studio.heard.has(i))continue
      const [frame,id,level,rate,pan,end]=steps[i]
      const peak=id==='petalTurn'?.102:PASS_PEAK[id]
      const speed=peak||id==='edgeRub'?rate*colour:rate
      let delay=((solo?frame*span:frame/24)-q.age)/tempo
      if(peak)delay+=(peak/rate+.039)/tempo-(peak/speed+.039)
      if(delay>.022)continue
      studio.heard.add(i)
      if(delay<-.12||late&&delay<0)continue
      studio.swings[2].voices.push(studio.play(id,level,delay,speed,pan,0,studio.effects,end))
    }
    if(late)return
    for(const e of events){
      if(e.pose&&e.pose!==q.pose)continue
      if(solo?e.type==='petalCross'||e.type==='burstHit':
         e.type==='clash'||e.type==='pairHit'||e.type==='groundHit'||e.type==='enemySlash'){
        studio.event(e,sim)
      }
    }
  }

  endRehearsal() {
    const studio=this.rehearsal
    if(!studio)return
    this.rehearsal=null
    const now=studio.now
    fade(studio.output,0,now,.007)
    studio.tracks.wind.input.onended=()=>studio.output.disconnect()
    for(const src of studio.active)src.stop(now+.043)
    for(const {input} of Object.values(studio.tracks))input.stop(now+.044)
  }

  // A single shared bank. Only the source and its envelope are per-voice.
  play(name, value, delay=0, rate=1, pan=0, length=0, bus=this.effects, endPan=pan) {
    if (!this.cues[name] || this.active.size>=36 || value<=0) return
    // Leave the last six voices for prominent contacts under dense combat.
    if (this.active.size>=30 && (bus===this.melody || value<.14)) return
    const ctx = this.ctx
    const [offset,sampleLength,buffer=this.bank] = this.cues[name]
    const start = this.now + Math.max(0,delay)
    // When a rendered frame arrives partway through a moving pass, enter the
    // sound and stereo path at the matching time instead of trailing the blade.
    const skipped = endPan!==pan ? Math.max(0,-delay) : 0
    const time = Math.min(length || Number.MAX_VALUE, sampleLength / rate)-skipped
    if(time<.014)return
    bus=this.input(bus,start+time)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    let target = bus
    if (Math.abs(pan)>.01 || endPan!==pan) {
      target = ctx.createStereoPanner()
      target.pan.setValueAtTime(pan+(endPan-pan)*skipped/(skipped+time),start)
      if (endPan!==pan) target.pan.linearRampToValueAtTime(endPan,start+time*.93)
      target.connect(bus)
    } else value *= Math.SQRT1_2  // Equal power for voices routed straight to the stereo bus.
    // A buffer can enter one sample before its scheduled gain change.
    // Start silent when entering partway through a loud moving pass.
    const level = gain(ctx,target,skipped>.002?0:value)
    const release = length ? Math.min(.153,time*.24) : .008
    if(skipped>.002) {
      level.gain.setValueAtTime(0,start)
      level.gain.linearRampToValueAtTime(value,start+.003)
    }
    level.gain.setValueAtTime(value,start+time-release)
    level.gain.linearRampToValueAtTime(0,start+time)
    src.connect(level)
    src.start(start,offset+skipped*rate)
    src.stop(start+time)
    this.active.add(src)
    src.onended = () => {
      this.active.delete(src)
      src.disconnect()
      level.disconnect()
      if (target !== bus) target.disconnect()
    }
    return {src,level}
  }

  note(instrument, midi, volume, delay, pan=0, duration=0, bus=this.melody) {
    const root = ROOTS[instrument].reduce((a,b)=>Math.abs(midi-a)<Math.abs(midi-b)?a:b)
    this.play(instrument+root,volume,delay,cents(midi-root),pan,duration,bus)
  }

  duck(amount,hold,release=.26) {
    const now = this.now
    fade(this.music,amount,now,.023)
    this.music.gain.setTargetAtTime(1,now+hold,release)
  }

  stopSwing(keeper) {
    const pass=this.swings[keeper]
    if(!pass) return
    const now=this.now
    for(const voice of pass.voices) {
      if(!voice || !this.active.has(voice.src)) continue
      fade(voice.level,0,now,.011)
      voice.src.stop(now+.043)
    }
    this.swings[keeper]=null
  }

  catchLine(pan,delay=0) {
    this.play('jaw',.391,delay,this.sway(.96,1.033),pan)
    this.play('contact',.178,delay+.033,.786,pan,.428)
  }

  // The spool opens, reaches the ring, then takes the courier's weight.
  // A release can cut any of these stages short, including the wind-up.
  lineStep(g) {
    const line=this.lineCast
    if(!line)return
    const {owner:f,pan}=line
    const holding=f===g.flight&&f.mode==='tether'&&!g.dead
    if(!holding){
      for(const voice of line.spool){
        if(!voice||!this.active.has(voice.src))continue
        fade(voice.level,0,this.now,.006)
        voice.src.stop(this.now+.024)
      }
      this.lineCast=null
      return
    }
    if(!line.fired&&f.age>=(f.fire||0)){
      line.fired=true
      if(!f.ready&&!this.muted){
        // Preserve the click at the front of the take even if the display
        // frame arrived slightly late. Keep the jaw out of the spool take.
        const span=Math.max(.081,f.cast-f.age)
        const rate=clamp(.141/span,.642,1.31)
        line.spool.push(this.play('cast',.262,0,rate,.072,.141/rate,this.effects,pan))
        line.spool.push(this.play('petalTurn',.207,0,clamp(.193/span,1.057,1.491),.12,span,this.effects,pan))
        line.spool.push(this.play('tackle',.117,.022,1.084,pan,span))
        this.duck(.68,span+.052)
      }
    }
    if(f.ready&&!line.caught){
      line.caught=true
      if(!this.muted)this.catchLine(pan)
    }
    if(!line.caught||f.age<(f.grab??f.cast))return
    if(!this.muted){
      this.play('leather',.143,0,1.142,.113)
      this.play('silkSnap',.139,.005,1.17,.164)
      this.play('hookRing',.077,.014,.876,pan,.342)
      this.play('cloth',.102,.032,.876,.134,.35,this.effects,-.163)
    }
    this.lineCast=null
  }

  moveStep(g,now,complete=false) {
    const m=this.motion
    if(!m)return
    const move=g.move
    if(!complete&&(move?.pose!==m.pose||g.dead)){this.motion=null;return}
    const t=complete?1:move.t??move.age/move.dur
    if(!Number.isFinite(t))return
    while(m.index<m.steps.length&&t>=m.steps[m.index][0]){
      const [at,id,level,rate,pan,length,end]=m.steps[m.index++]
      if(this.muted||!complete&&actionTime(m,t)-actionTime(m,at)>.089)continue
      const boot=typeof id==='number'
      if(boot){
        if(now<this.nextFoot||now-(this.recent.get('foot')??-1)<.082)continue
        this.nextFoot=now+.075
      }
      // A left turn reverses cloth travel. Both turns use the same lead boot.
      const mirror=m.pose.endsWith('L')&&!boot?-1:1
      this.play(boot?m.ground+id:id,level,0,rate*this.sway(.951,1.047),
        pan*mirror,length,this.effects,(end??pan)*mirror)
    }
    if(m.index===m.steps.length)this.motion=null
  }

  // Pair frames use the study's 24 Hz clock. Cuff and slide use normalized
  // markers scaled by the movement duration. Never schedule a future gesture
  // past a cancellation, even when running an offline film frame by frame.
  cueStep(g,slot,owner) {
    const pass=this.swings[slot]
    if(!pass)return
    if(!owner || owner!==pass.owner || g.dead) {
      this.stopSwing(slot)
      return
    }
    if(slot===2&&owner.approach<owner.blend)return
    const tempo=slot===2?owner.rate||1:1
    // Last-second slides drop faster in front of a gate. The friction still
    // needs to continue through the longer glide while the hand is down.
    const slide=slot===3?slidePhase(g,owner):0
    const age=slot===3?timeAtPhase(skidClock,slide)/skidDuration*pass.scale:
      slot===5&&Number.isFinite(owner.t)?owner.t*pass.scale:owner.age
    if(pass.drag&&slide>=.729){
      if(this.active.has(pass.drag.src)){
        fade(pass.drag.level,0,this.now,.009)
        pass.drag.src.stop(this.now+.041)
      }
      pass.drag=null
    }
    while(pass.next<pass.steps.length) {
      const [frame,id,level,rate,pan,end,length]=pass.steps[pass.next]
      const at=slot===3?timeAtPhase(skidClock,frame)/skidDuration:frame
      const delay=(at*pass.scale-age)/tempo
      if(delay>.026)break
      pass.next++
      const drag=id==='slideDrag'||id==='longDrag'
      if(this.muted||(drag?slide>=.729:delay<-.14))continue
      let speed=rate
      if(drag){
        const duration=pass.scale*skidSpan+Math.max(0,age-owner.age)
        speed=this.cues[id][1]/duration
      }
      if(id==='edgeRub'||PASS_PEAK[id])speed*=clamp(tempo,.81,1.35)
      const sign=pass.mirror?-1:1
      const voice=this.play(id,level,delay,speed,pan*sign,length,this.effects,(end??pan)*sign)
      pass.voices.push(voice)
      if(drag)pass.drag=voice
    }
  }

  // These contacts land on different materials even within a single take.
  // A pommel to the ribs produces cloth and air, not another sword clang.
  pairContact(kind,pan,e,now) {
    const p=pan*.94,v=this.sway(.974,1.025)
    const hit=(id,gain,dt=0,speed=1,side=p,limit=0)=>this.play(id,gain,dt,speed*v,side,limit)
    const hook=e.hand==='L'?.171:-.171
    const pommel=kind==='pommel',check=kind==='check'||pommel
    switch(kind){
      case 'pommel':
      case 'check':
      case 'bracer':
        hit(check?'weight2':'weight1',check?.361:.257,0,pommel?.862:check?1.086:1.114,0)
        hit('leather',.154,.005,check?.816:1.17)
        hit(check?'exhale':'plates',check?.196:.171,.016,pommel?.863:check?1.218:1.12)
        hit('recoil',pommel?.292:check?.251:.127,.012,pommel?.937:check?1.084:1.245,-p)
        if(pommel)hit('shaft',.115,.013,1.17,p,.146)
        if(!check)hit('contact',.146,.003,1.142,p,.127)
        break
      case 'helmet':
        hit('visor',.254,0,.917,p,.194)
        hit('weight2',.325,.003,.912,0)
        hit('leather',.157,.016,.914)
        hit('recoil',.237,.019,.806,-p)
        break
      case 'hook':
      case 'lowHook':
      case 'doubleHook':{
        const low=kind==='lowHook',both=kind==='doubleHook'
        hit('crossing1',.241,0,low?.919:1.067)
        hit('crescent',.128,.007,low?1.038:.923,p+hook)
        hit('hookRing',.119,.013,low?.942:1.032,p-hook)
        hit('weight1',low?.217:.166,.008,low?.868:1.216,0)
        if(both)hit('metal1',.192,.032,1.131,p-hook,.29)
        break
      }
      case 'maul':
      case 'neck':{
        const head=kind==='maul'
        hit('metal2',.241,0,head?.926:1.14)
        hit(head?'iron':'shaft',head?.195:.248,.005,head?.851:.758,-p)
        hit('weight2',head?.29:.242,.002,head?.893:.914,0)
        hit('crossing3',head?.162:.132,.012,head?.829:1.062,p,.297)
        break
      }
      case 'haft':
      case 'bat':{
        const bat=kind==='bat'
        hit('shaft',bat?.211:.277,0,bat?1.072:.903)
        hit('contact',bat?.176:.146,.003,bat?1.146:.968,-p,.139)
        hit('weight1',.192,.003,bat?1.083:.952,0)
        if(bat)hit('edgeRub',.128,.009,1.859,p,.197)
        break
      }
      case 'scrape':
        hit('bind',.192,0,.891)
        hit('edgeRub',.193,.004,1.319,-p,.317)
        hit('metal2',.1,.012,1.133,p,.167)
        break
      case 'bind':
        if(now-(this.recent.get('repel')??-1)<.322)hit('bind',.092,.016,1.22,p,.174)
        else {
          hit('crossing0',.184,0,1.02)
          hit('bind',.103,.019,.944,p,.174)
        }
        return
      default:{
        const lift=kind==='lever',point=kind==='point',hold=kind==='hold'
        hit(lift?'crossing0':hold?'crossing3':'crossing1',lift?.211:.258,0,point?1.072:hold?.964:1.017)
        hit(point?'metal3':lift?'bind':'metal0',lift?.141:.158,.004,point?1.092:.977,-p,lift?.185:.327)
        if(lift&&e.pose?.endsWith('Moth'))hit('hookRing',.113,.009,1.113)
        hit(lift?'weight0':'weight1',lift?.123:.192,.003,point?1.143:1,0)
      }
    }
    const hard=check||kind==='helmet'||kind==='maul'
    this.duck(hard?.417:.624,hard?.163:.081,.223)
  }

  // Wind and move starts reserve an air pass for each measured arc. Wait for
  // the animation clock before scheduling one. A guard break, hit stop or
  // cancelled second cut must not leave an unrelated swoosh behind.
  beginSwing(g,e,keeper) {
    this.stopSwing(keeper)
    const owner=keeper?g.keeper?.attack:g.act
    const clip=e.pose || e.technique || owner?.pose || moves[e.type]
    const motion=track[clip]
    const pose=clip==='WhirlL'?'Whirl':clip
    const sound=ATTACKS[pose]
    if(!sound || !motion) return
    const sequence=motion.hits || [[motion.hit?.[0]??.4,.48,.61,'R']]
    const duration=owner?.dur||owner?.duration||e.duration||motion.duration
    const clock={...owner,pose:clip,dur:duration}
    const passes=sequence.map((window,j)=>{
      const [take,base,level,width]=sound
      const cross=pose==='Cross'&&j===1
      const sample=cross?'edgePass':take
      const trace=travel(g,keeper,clip,window,clock)
      const energy=trace?clamp(Math.sqrt(trace.speed/(keeper?25:39)),.76,1.22):1
      const rate=base*(cross?1.15:1)*(.62+.38*energy)*this.sway(.978,1.025)
      const lead=PASS_PEAK[sample]/rate
      const fallback=keeper ? window[3]==='L'?1:-1 : pose==='Cross' ? (j?-1:1) : motion.side || 1
      const side=trace&&Math.abs(trace.lateral)>.076?-Math.sign(trace.lateral):fallback
      const span=trace?clamp(.52+Math.abs(trace.lateral)*.37,.52,1.13):1
      // Return crosses early. A negative offset lets play() fade into the
      // moving sample at its current position and keep the crest on time.
      const at=actionTime(clock,window[1])-lead-.036
      return {sample,rate,level:level*(.57+.43*energy),width:width*span,side,at}
    })
    const foot=SUPPORT[clip]
    const plants=motion.plants?.[foot]?.map(([at])=>actionTime(clock,at)).filter(at=>at>.098&&at<duration-.067)||[]
    const pass=this.swings[keeper]={owner,pose,start:this.now,passes,next:0,voices:[],foot,plants,step:0}
    if(pose==='Blossom'){
      // Sound each petal as the turn unfolds. The final quarter of the
      // approach is left clear for the tip and the burst on contact.
      const count=clamp(owner?.count??2,1,3)
      const contact=actionTime(clock,motion.hit[0])
      pass.buds=Array.from({length:count+1},(_,i)=>({
        at:i*contact*.226,rate:cents([0,7,12,19][i]),pan:(i-count*.5)*.248
      }))
      pass.voices.push(this.play('flutter',.113+.025*count,0,1.237-.067*count))
      pass.voices.push(this.play('rise',.083+.021*count,0,clamp(.727/contact,1.02,2.54)))
    }
  }

  swingStep(g,keeper,now) {
    const pass=this.swings[keeper]
    if (!pass) return
    const owner=keeper?g.keeper?.attack:g.act
    if(g.dead || (pass.owner && pass.owner!==owner) || owner?.active===false) {
      this.stopSwing(keeper)
      return
    }
    if(pass.pose==='PetalStorm')return this.cueStep(g,keeper,owner)
    const age=owner?.age ?? now-pass.start
    while(pass.buds?.length&&pass.buds[0].at<=age+.026){
      const {at,rate,pan}=pass.buds.shift()
      if(!this.muted&&age-at<.098)pass.voices.push(this.play('chime',.063,at-age,rate,pan))
    }
    while(pass.step<pass.plants.length&&age>=pass.plants[pass.step]){
      const at=pass.plants[pass.step++]
      if(this.muted||age-at>.092)continue
      const left=pass.foot==='L'
      const pan=(keeper?direction(g,g.keeper):0)+(left?-1:1)*(keeper?-.061:.082)
      const heavy=pass.pose.startsWith('Iron')
      const level=pass.pose==='MothLeap'?.171:heavy?.132:keeper?.075:.091
      this.play(left?'stone0':'stone1',level,0,(heavy?.741:1.071)*this.sway(.927,1.093),pan,.183)
      if(heavy||pass.pose==='MothLeap')this.play(heavy?'plates':'clasp',.065,.027,.917,pan,.19)
    }
    while(pass.next<pass.passes.length) {
      const {sample,rate,level,width,side,at}=pass.passes[pass.next]
      if(at>age+.036) break
      pass.next++
      if(this.muted || age-at>.18) continue
      const p=keeper?direction(g,g.keeper):0
      const pan=shift=>clamp(p+width*side*shift,-.8,.8)
      const d=keeper?Math.hypot(g.p.x-g.keeper.x,g.p.z-g.keeper.z)||0:0
      const gain=level/(1+Math.max(0,d-2)*.145)
      pass.voices.push(this.play(sample,gain,at-age,rate,pan(1),0,this.effects,pan(-1)))
      // The grip and the weight moving behind it are part of the action.
      // These sounds follow the owner if the attack is interrupted.
      const offset=at-age
      if(pass.pose.startsWith('Iron')) {
        pass.voices.push(this.play('exhale',.146,offset,.657,pan(.25)))
        pass.voices.push(this.play('plates',.097,offset+.061,.71,pan(.4)))
      } else if(pass.pose==='HeronSpin') {
        pass.voices.push(this.play('shaft',.108,offset,.838,pan(.38)))
      } else if(pass.pose==='HeronThrust') {
        pass.voices.push(this.play('bind',.084,offset,1.616,pan(.3),.119))
      } else if(pass.pose==='MothLeap' && pass.next===1) {
        pass.voices.push(this.play('crescent',.072,offset,1.164,pan(.83)))
      } else if(['Plunge','Finish','Rush','Rising'].includes(pass.pose)) {
        pass.voices.push(this.play('exhale',.091,offset,1.31,pan(.32)))
      }
    }
    if(pass.next===pass.passes.length&&pass.step===pass.plants.length&&pass.voices.every(v=>!v||!this.active.has(v.src))) this.swings[keeper]=null
  }

  arrange(g,now) {
    // A short look-ahead on the audio clock. A tab waking after a long stall
    // re-enters on the current phrase instead of replaying a backlog of notes.
    const beat = (now-this.start)/BEAT
    const first = Math.floor(beat/8)
    const horizon = beat + .32/BEAT
    const from = Math.max(this.scheduled ?? -.5, beat-.028)
    for (let bar=Math.max(0,first); bar<=Math.floor(horizon/8); bar++) {
      const phrase = PHRASES[bar%PHRASES.length]
      const variant = Math.floor(bar/PHRASES.length)%3
      for (const [onset,pitch,length] of phrase) {
        const at = bar*8 + onset
        if (at < from || at >= horizon) continue
        const delay = Math.max(0,(at-beat)*BEAT)
        let key = pitch
        const stage = g.section?.district
        const quiet = now > this.stillSince+6 || g.section?.ceremony
        const flute = length && !g.fight && g.section?.kind !== 'ship' && (variant!==2 || stage===1)
        if (g.fight) {
          key = pitch >= 67 ? pitch-12 : pitch
          this.note('pick',key,this.sway(.125,.18),delay,-.17)
          const style=g.keeper?.style
          if (style===1 && Number.isInteger(onset)) {
            this.note('pick',key+12,.072,delay+.25*BEAT,.31)
            this.play('rim',.054,delay+.5*BEAT,1.318,-.22,.146,this.melody)
          } else if (style===2 && onset<1) {
            this.play('drum',.169,delay,.788,.04,1.12,this.melody)
          } else if (style===3 && onset>=4 && length>1) {
            this.note('flute',pitch,.053,delay,.19,BEAT*length)
          } else if (Number.isInteger(onset)) this.note('pick',key+12,.072,delay+.25*BEAT,.31)
        } else if (quiet && !flute) {
          // The city becomes audible when the courier stops to look around.
          if (onset<=1 || onset>=6) this.note('pick',key,.078,delay,this.sway(-.4,.4))
        } else if (flute) {
          this.note('flute',pitch,this.sway(.065,.082),delay,.115,length*BEAT+.081)
        } else {
          if (variant===1 && pitch>=67) key -= 12
          this.note('pick',key,this.sway(.116,.174),delay,this.sway(-.32,.31))
          if (g.section?.kind === 'ship' || variant===2 || stage===2 && onset>5) {
            this.note('pick',key+12,.055,delay+.5*BEAT,-.32)
          }
          if (stage===3 && onset===0) this.play('chime',.037,delay,cents(key-74),.46,.95,this.melody)
        }
      }
    }
    this.scheduled = horizon
  }

  finale() {
    if (this.ended) return
    this.ended = true
    this.nextBurst = 0
    const now = this.now
    fade(this.music,0,now,.27)
    fade(this.environment,.37,now,.8)
    const coda = this.coda = gain(this.ctx,this.input(this.effects,now+12))
    this.play('gong',.53,0,1,0,0,coda)
    this.play('gong',.091,.346,.996,-.49,4.86,coda)
    this.play('brass',.19,.51,1.5,0,0,coda)
    const phrase = [57,62,67,69,72,74]
    phrase.forEach((key,i)=>this.note('pick',key,.171,.91+i*.185,(i-2)*.13,0,coda))
    this.note('flute',74,.112,1.86,.15,2.13,coda)
    this.play('chime',.11,2.47,1.5,-.37,0,coda)
  }

  fireworks(t) {
    // Follow the victory animation on the game clock. Let the light reach
    // the listener first, with a longer delay for bursts over the far roofs.
    const flash = fireworks[this.nextBurst]
    if (!flash || !Number.isFinite(t) || t<flash[0]) return
    this.nextBurst++
    const [at,side,range,height,power] = flash
    const distance = range*Math.hypot(1,height)
    const pan = side*clamp(.42*90/distance,.27,.49)
    const size = clamp(power*78/distance,.51,1.07)*(at<4 ? .84 : 1)
    const delay = at+distance/343-t
    if (delay<-.1 || this.muted) return
    this.play('blow',.082*size,delay,1.136-.38*size,pan,0,this.coda)
    this.play('gold'+(this.nextBurst%2),.15*size,delay,1.394-.44*size,pan*.83,0,this.coda)
  }

  keeperFoot(g,now,support) {
    const k=g.keeper
    if(k?.state!=='seek'&&k?.state!=='retreat'||now<this.opponentStep)return
    // A rendered plant is a single-frame measurement. Only the simulation
    // check has no rig, so it falls back to a distance-based stride.
    const side=support?.plant
    if(support&&!side)return
    const speed=Math.hypot(k.vx||0,k.vz||0)
    if(speed<.66||k.elapsed<.052) return
    const d=Math.hypot(k.x-g.p.x,k.z-g.p.z)
    const style=weapon(g,k),heavy=style===2
    const stride=clamp(speed/4,.58,1.16)
    this.leftBoot=side?side==='L':!this.leftBoot
    const pan=direction(g,support?.contacts?.[side]?.point||k)+.058*(this.leftBoot?1:-1)
    this.play(this.leftBoot?'stone1':'stone0',(heavy?.174:.115)*stride/(1+d*.23),0,
      [1,1.21,.769,1.04][style]*this.sway(.875,1.023),pan)
    this.play(heavy?'plates':'sole',(heavy?.078:.052)/(1+d*.26),.039,this.sway(.91,1.27),pan)
    this.opponentStep=now+(support?.103:(heavy?.368:.311)/stride)
  }

  details(g, now, market) {
    // Small local events use their own cooldowns. Let important action cues
    // clear before adding a stall sound, a cuff or the movement of the hull.
    const s = g.section, p = g.p
    const speed = g.speed || 0
    const turn = p.face - (this.lastHeading ?? p.face)
    const yaw = Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))
    const brake = this.lastSpeed-speed
    this.lastSpeed=speed
    this.lastHeading=p.face
    if (g.dead || g.flight || !g.grounded || g.fight) return
    if (now>this.nextBrush && !g.act && !g.landing && (brake>1.21 || yaw>.295)) {
      const side = Math.sign(Math.sin(turn))*.27
      this.play('sole',.073,0,this.sway(.86,1.19),side)
      this.play('leather',.054,.034,this.sway(.84,1.14),-side)
      this.nextBrush = now+.52
    }
    if (s.kind==='ship' || s.kind==='ropeway' || s.kind==='ferry') {
      const roll = Math.sin((s.motion?.[3] ?? .65)*g.time+.86)
      if (now>this.nextDeck && (Math.abs(roll)>.59 || now-this.nextDeck>1.12)) {
        const pan = Math.sign(roll)*this.sway(.23,.64)
        this.play('hull',.088,0,this.sway(.73,1.18),pan)
        this.play('tackle',.036,.184,this.sway(.65,.94),pan)
        this.nextDeck = now+this.sway(2.68,4.41)
      }
      if (market>.72 && now>this.nextShop) {
        const {u,v} = local(s,p,g.time)
        const side = Math.cos(v*.91+g.time*.8)>0 ? 1 : -1
        const near = clamp(.76+.17*u*side)
        const pan = side*this.sway(.51,.817)
        this.play('dishes',.083*near,0,this.sway(.57,1.024),pan)
        this.play('rim',.047*near,.153,this.sway(.745,1.1),pan)
        this.play('silkSnap',.067,.46,this.sway(.71,1.05),-pan)
        this.nextShop = now+this.sway(1.63,2.98)
      }
    } else if (now>this.nextEave && !g.aiming && !s.ceremony) {
      const chime = s.kind==='gallery' || this.sway(0,1)<.62
      this.play(chime?'chimes':'insects',chime ? .032 : .015,0,this.sway(.69,1.042),this.sway(-.79,.79))
      this.nextEave=now+this.sway(6.91,11.72)
    }
  }

  waterfall(g,now) {
    let level=0, pan=0, spray=0
    for (const s of [g.route?.[g.index-1],g.section,g.next]) {
      if (!s?.gorge) continue
      const temple=s.gorge>=3
      // The sheet arcs from the lip toward a lower ledge in gorge.js.
      const offset=(temple?(s.kind==='terrace'?18.55:19.09):18.13)*(s.gorge%2 ? -1 : 1)
      const crest=temple?4.06:s.gorge===1?5.84:5.38
      const v=Math.min(s.l-crest-2,s.l*(temple?.753:s.gorge===2?.712:.755))
      const position=world(s,offset,v,g.time,temple?-4:0)
      const distance=Math.hypot(g.p.x-position.x,g.p.y-position.y,g.p.z-position.z)
      const radius=s.gorge<=2 ? 49 : 42
      const amount=(temple ? .111 : .206)*clamp((radius-distance)/(radius-15))**1.4
      level+=amount
      spray+=clamp((30-distance)/14)**2*(temple ? .043 : .091)
      pan+=direction(g,position)*amount
    }
    if (!level && (g.section?.water || /waterfall|cascade|river/i.test(g.section?.name || ''))) level=.121
    this.falls.pan.setTargetAtTime(pan/Math.max(.006,level),now,.164)
    fade(this.tracks.water.fader,Math.min(.216,level),now,.48)
    fade(this.tracks.spray.fader,Math.min(.094,spray),now,.28)
  }

  update(g,dt,keeperSupport) {
    if (!this.ready || this.disposed || this.paused || !g) return
    const now = this.now
    if (g.finished) {
      this.finale()
      this.fireworks(g.endingTime)
      return
    }
    if (this.ended) {
      this.ended = false
      // An immediate replay must not inherit scheduled victory notes.
      fade(this.coda,0,now,.064)
      fade(this.music,1,now,.45)
      fade(this.environment,1,now,.38)
    }
    this.swingStep(g,0,now)
    this.swingStep(g,1,now)
    this.cueStep(g,2,g.pair)
    this.cueStep(g,3,g.act)
    this.cueStep(g,4,g.forge)
    const jump=g.jumpMotion
    if(jump!==this.swings[5]?.owner){
      this.stopSwing(5)
      const mirror=jump?.pose?.endsWith('L')
      const steps=JUMP_DETAIL[mirror?jump.pose.slice(0,-1):jump?.pose]
      if(steps){
        // An edge press may enter the last stride already in progress.
        const next=steps.findIndex(([at])=>at*jump.dur>=jump.age-.042)
        this.swings[5]={owner:jump,scale:jump.dur,steps,next:next<0?steps.length:next,voices:[],mirror}
      }
    }
    this.cueStep(g,5,jump)
    this.moveStep(g,now)
    this.lineStep(g)
    if (this.muted) return
    if(g.fight&&!g.dead) this.keeperFoot(g,now,keeperSupport)
    if (g.fight || g.speed>.45 || !g.grounded || !this.stillSince) this.stillSince=now
    this.arrange(g,now)
    const flight = g.flight
    // Time constants are in seconds, independent of renderer refresh or hit stop.
    if (now < this.nextMix) return
    this.nextMix = now + 1/30
    const section = g.section, p = g.p, kind = section?.kind
    const duel = !!g.fight && !g.dead
    this.edge.gain.setTargetAtTime(duel?2.33:0,now,.127)
    // Share the cloth solver's gust and velocity response, including the
    // lateral rush of air during a sharp turn and the lift off the wire.
    const x = 1.7+.9*Math.cos(g.time*1.28)-.83*(p.vx || 0)
    const y = .22*Math.sin(g.time*1.98)-.83*(p.vy || 0)
    const z = .58-.83*(p.vz || 0)
    const speed = Math.hypot(x,y,z)
    const speed01 = clamp(speed/15)
    const crosswind = (Math.cos(p.face)*x+Math.sin(p.face)*z)/Math.max(3,speed)
    const drift=g.move?.pose?.startsWith('Drift')?g.move.pose==='DriftL'?-1:1:0
    const dip=drift?.5+.5*Math.cos(2*Math.PI*((g.move.t||0)-.29)):0
    const line = flight?.mode==='tether' && flight.ready!==false ? Math.sin(Math.PI*clamp(flight.t)) : 0
    const pull = line ? clamp(Math.abs((flight.omega||0)*(flight.radius||0))/16) : 0
    const reel = line ? clamp(Math.abs(flight.reel||0)/7.7) : 0
    const rush = flight ? .059+.201*speed01+.048*line : !g.grounded ? .063+.111*speed01 : speed01*.058
    const airborne = flight?.mode === 'sail' ? flight.t : 0
    let occupied = kind==='gallery' ? .28 : 0, stallPan = 0
    if (kind==='ship') {
      const at = local(section,p,g.time)
      const stalls = clamp((at.v-(section.landing==='silk'?13:4))/4) * clamp((section.l-at.v-3)/7)
      occupied = (.37+.63*stalls)*(flight?.mode==='tether' ? 1-flight.t : 1)
      stallPan = clamp(at.u*.13+.127*Math.sin(at.v*.61),-.31,.31)*stalls
    }
    this.stalls.pan.setTargetAtTime(stallPan,now,.23)
    const market = flight ? (flight.mode === 'sail' && g.next?.kind === 'ship' ? airborne : occupied*(1-airborne)) : occupied
    const mix = (name,volume,tau) => fade(this.tracks[name].fader, volume, now, tau)
    const quiet = section?.ceremony ? .71 : clamp((now-this.stillSince-4.5)/4)
    mix('road',duel ? .215 : g.dead ? .273 : .717-.114*market-.248*quiet,duel ? .21 : .45)
    mix('duel',duel ? g.keeper?.state==='bow' ? .431 : g.keeper?.second ? .841 : .776 : 0,.168)
    mix('wind',duel ? .036 : (1-.73*market)*(.087+.017*Math.cos(g.time*1.28)),.39)
    mix('rush',g.dead ? .035 : rush+.032*dip, .093)
    mix('wire',line*(.044+.077*pull+.033*reel),.076)
    mix('market',market*.148,.276)
    this.air.frequency.setTargetAtTime(956+speed01*4844,now,.092)
    this.gust.pan.setTargetAtTime(clamp(crosswind,-1,1)*.467-drift*(.068+.135*dip),now,.091)
    this.tracks.wire.input.playbackRate.setTargetAtTime(.671+.568*speed01+.242*pull+.118*reel,now,.114)
    this.waterfall(g,now)
    fade(this.wall,kind==='court' ? .149 : kind==='gallery' ? .113 : .019+.091*market,now,.33)
    fade(this.melody,duel ? .59 : g.dead ? .26 : .96-.183*market,now,.23)
    this.details(g,now,market)
  }

  event(e,g) {
    if (!e || this.muted || this.paused || this.disposed) return
    if (!this.ready) {
      if (this.gesture && this.ctx && this.pending.length<12) this.pending.push([e,g,this.now])
      return
    }
    const name = e.type
    const now = this.now
    if (e.victory || g.finished || name==='victory' || name==='complete') return this.finale()
    if (this.ended || name==='releaseCue') return
    const gap = name==='foot' ? .095 : name==='hazard' ? .29 : name==='move' ? 0 : .052
    if (now-(this.recent.get(name)??-1)<gap) return
    this.recent.set(name,now)
    const pan = direction(g,e.contact?.point||e.where||g.keeper)
    const cue = (id,level,delay=0,rate=1,p=pan,length=0) => this.play(id,level,delay,rate,p,length)
    const glimmer = (semi,level,delay=0,p=pan) => cue('chime',level,delay,cents(semi),p)
    const ground = surface(g,e.kind||g.section?.kind)
    const style = weapon(g,e)
    const pick = (pitch,amp,time,p=pan) => this.note('pick',pitch,amp,time,p,0,this.effects)
    switch (name) {
      case 'move': {
        const pose=e.pose
        const steps=MOVEMENT[pose]||MOVEMENT[pose?.replace(/[LR]$/,'')]
        if(!steps)return
        // A low frame rate can cross from the loaded spring straight into
        // the flip. Keep the toe push even when the last load frame was skipped.
        if(pose==='Flip'&&this.motion?.pose==='FlipLoad')this.moveStep(g,now,true)
        const duration=e.duration||g.move?.dur||track[pose]?.duration||.4
        const source=g.move?.source||(Math.abs(sourceSeconds(pose)-duration)<.0001?pose:null)
        this.motion={pose,steps,index:0,duration,ground,source}
        this.nextBrush=now+duration+.177
        break
      }
      case 'foot': {
        if (now<this.nextFoot || g.act?.slide) return
        const foot = this.step++%2 ? 1 : -1
        const p = (e.side==='L' ? -1 : e.side==='R' ? 1 : foot)*.085
        const v = clamp(g.speed/6.25,.39,1)
        cue(ground+this.step%3,(g.fight ? .084 : ground==='wood' ? .12 : .14)*v*this.sway(.86,1.09),0,this.sway(.87,1.08),p)
        if (this.step%3===0) cue('cloth',.018*v,.008,this.sway(1.1,1.49),-p)
        if (!g.fight && v>.61 && this.sway(0,1)<.293) {
          cue(ground==='tile'?'crackle':ground==='wood'?'plank':'sole',.042*v,this.sway(.02,.064),this.sway(.793,1.221),p*2)
        }
        if (this.step%7===2) cue('clasp',.023*v,.096,this.sway(.71,.937),-.217)
        break
      }
      case 'vault':
        this.nextFoot=now+.105
        cue(ground+'2',.143,0,1.17,pan,.164)
        cue('cloth',.119,.008,1.28,-.128)
        break
      case 'palm':
        // The freight rail is hollow timber, even when its support is stone.
        // Keep just the contact of the hand, without a second heel sound.
        cue('wood0',.156,0,this.sway(1.34,1.43),pan,.039)
        cue('rim',.137,.003,this.sway(.623,.698),pan,.129)
        cue('plank',.077,.017,1.56,pan,.274)
        break
      case 'catch':
        cue(ground+'0',.198,0,1.216,pan-.098,.072)
        cue(ground+'2',.161,.041,1.31,pan+.098,.077)
        cue('leather',.133,.017,.91)
        if (ground==='wood') cue('plank',.111,.047,1.181)
        if (ground==='tile') cue('crackle',.083,.035,.961)
        break
      case 'mantle':
        cue('sole',.129,0,.918,pan-.083)
        cue('leather',.102,.062,.841,pan+.083)
        break
      case 'pull':
        this.nextFoot=now+.119
        cue(ground+'1',.138,0,.984,pan,.172)
        cue('cloth',.172,.015,1.091)
        cue('clasp',.057,.106,1.19,-.121)
        break
      case 'wallRun':
        this.nextFoot=now+.135
        cue('silkSnap',.107,0,1.39)
        cue('sole',.104,0,1.34,pan,.165)
        break
      case 'wallStep': {
        this.nextFoot=now+.139
        const p=clamp(pan*1.71,-.65,.65)
        cue(ground+this.step++%3,.19,0,this.sway(1.021,1.237),p,.172)
        cue('sole',.079,.019,this.sway(1.28,1.51),p,.196)
        break
      }
      case 'wallLeap':
        this.nextFoot=now+.135
        cue(ground+'1',.214,0,.845,pan,.18)
        cue('silkSnap',.157,.016,1.19,-pan)
        cue('cloth',.094,.085,.808,-pan)
        break
      case 'tumble':
        // A simultaneous land already provides the weight and surface attack.
        this.nextFoot=now+.286
        cue('sole',.119,0,.918,-.158)
        cue('cloth',.124,.04,1.139,.119)
        break
      case 'shoulder':
        this.nextFoot=now+.163
        cue('silk0',.18,0,.739,pan,.209)
        cue(ground+'2',.087,.023,.721,pan,.136)
        cue('cloth',.139,.028,.79,-.128)
        cue('clasp',.069,.068,.84,.147)
        break
      case 'jump': {
        const standing=!!g.jumpMotion?.standing
        const recent=now-(this.recent.get('foot')??-1)<.092
        const toe=e.side==='L'?-.117:e.side==='R'?.117:0
        const pace=this.sway(.946,1.078)
        this.nextFoot=now+.091
        // The toe comes free as the body rises. Resist adding a second
        // heel impact if the foot has only just landed on a short run-up.
        cue(ground+'0',recent?.049:standing?.088:.127,0,1.215*pace,toe,.115)
        cue('sole',standing?.078:.061,.002,1.419*pace,toe,.123)
        this.play('cloth',standing?.101:.112,.013,1.247/pace,toe-.042,.238,this.effects,.124)
        if(g.fight)cue('clasp',.074,.067,1.178,.163,.173)
        break
      }
      case 'land': {
        this.nextFoot=Math.max(this.nextFoot,now+.116)
        const pose=g.jumpMotion?.pose
        const run=pose==='JumpLand'||pose==='JumpLandL',hop=pose==='HopLand'
        const lead=pose==='JumpLandL'?-1:1
        const force=clamp(e.impact??.8,run?.661:hop?.573:.33,1)*(g.traverse?.pose==='Tumble'?.81:1)
        // A running leap lands on the opposite leg to the push. The other
        // boot plants six frames later. A standing hop lands on both.
        cue(ground+'1',.288*force,0,.869,run?.103*lead:-.08)
        if(run)cue('sole',.113*force,.017,1.231,.137*lead,.164)
        else cue(ground+'2',.161*force,hop?.021:.063,.951,.08)
        cue('cloth',.129*force,0,.91)
        if (ground==='silk') cue('silkSnap',.199,.015,.865)
        if (ground==='wood') cue('plank',.113,.032,.781)
        if (ground==='tile') cue('crackle',.091,.046,1.087)
        if (force>.82) {
          cue('drum',.113,.014,1.183)
          cue('clasp',.058,.1,.881,-.23)
        }
        break
      }
      case 'hook': {
        if(g.flight?.cast){
          if(this.lineCast)this.lineStep(g)
          this.lineCast={owner:g.flight,pan,spool:[]}
          if(!g.flight.leg){
            cue('clasp',.092,0,1.162,.117,.109)
            cue('cloth',.089,.007,1.17,.147,.184)
          }
        }else{
          const rate=this.sway(.961,1.04)
          cue('cast',.422,0,rate,pan,.141/rate)
          this.catchLine(pan,.142)
          this.duck(.68,.191)
        }
        break
      }
      case 'chain':
        // The second cast is shorter, with the first line still fluttering.
        cue('flutter',.117,.013,1.292,-.268,.401)
        break
      case 'missed':
        cue('tackle',.133,.024,.625)
        cue('fall',.131,.106,1.37)
        break
      case 'release': {
        const f=g.flight
        const paid=clamp(f?.emitted??(f?.ready===false?0:1))
        const pull=f?.ready===false?.697*paid:paid
        if(paid>0){
          cue('whip',.202*pull,0,1.39+.613*(1-paid),pan,.103+.239*paid)
          cue('tackle',.084*pull,0,1.208,pan,.067+.257*paid)
        }
        cue('leather',.087,0,1.204,.091,.132)
        this.play('flutter',.064+.073*pull,.033,.953,-.103,track.Release.duration-.017,this.effects,.171)
        break
      }
      case 'perfectRelease':
        cue('silkSnap',.127,0,1.376,-.173)
        this.play('turnPass',.095,.012,1.11,-.28,0,this.effects,.28)
        break
      case 'duel':
        cue('drum',.311,0,[1.021,1.251,.765,.942][style])
        cue('sheath',.141,.087,1.181,.27)
        if(style===0) {
          cue('draw',.122,.49,.976,-.21)
          cue('metal0',.141,.582,1,pan,.421)
        } else if(style===1) {
          cue('crescent',.142,.437,.917,.298)
          cue('crescent',.126,.593,1.07,-.272)
        } else if(style===2) {
          cue('iron',.225,.542,.933,-.158)
          cue('weight2',.131,.526,.862,0)
        } else {
          cue('staffPass',.122,.319,1.239,-.249)
          cue('shaft',.131,.532,.921,.223)
        }
        this.duck(.49,.23,.382)
        break
      case 'drawEdge':
      case 'dismiss': {
        this.stopSwing(4)
        const draw=name==='drawEdge'
        const scale=g.forge?.dur||e.duration||(draw?.52:.72)
        // Grip closes at .40, blade at .73. On dismissal the blade collapses before
        // the free hand reaches the cuff, with only a sheen left behind.
        const steps=draw?[
          [.04,'leather',.084,1.271,-.103],
          [.08,'gather',.158,.353/(scale*.64),-.114,.224],
          [.4,'clasp',.132,1.113,.163],[.72,'metal0',.111,1.211,.164,.164,.209],
          [.79,'silkSnap',.077,1.48,.177]
        ]:[
          [.14,'bind',.09,1.32,.153,.153,.135],
          [.14,'shed',.137,.54/(scale*.73),.224,-.114],
          [.55,'leather',.11,1.157,-.113],[.61,'clasp',.081,1.167,-.09]
        ]
        if(g.forge)this.swings[4]={owner:g.forge,scale,steps,next:0,voices:[]}
        break
      }
      case 'silk': {
        this.stopSwing(0)
        this.stopSwing(1)
        this.stopSwing(2)
        const take=SILK[e.pose||g.pair?.pose]
        if(take&&g.pair){
          const steps=take.steps
          let next=0
          // A live parry can cut into the study halfway through the bind.
          // Do not replay any foley or attack that preceded that frame.
          while(next<steps.length&&steps[next][0]<(g.pair.start||0))next++
          this.swings[2]={owner:g.pair,scale:1/24,steps,next,voices:[]}
        }
        break
      }
      case 'silkEnd':
        this.stopSwing(2)
        break
      case 'pairHit':
      case 'clash': {
        const pose=e.pose||g.pair?.pose
        const beats=silkBeats[pose]
        if(e.frame<g.pair?.start)break
        const marker=beats?.indexOf(e.frame)
        const index=marker>=0?marker:e.strike??0
        const hit=SILK[pose]?.hits?.[index]
        if(hit){
          this.pairContact(hit,pan,e,now)
          break
        }
        const first=index===0,light=first||pose==='SilkPlunge'&&index===1||e.damage===0
        const heavy=!light&&(e.heavy||index===beats?.length-1)
        const reverse=!heavy&&(index===2||pose==='SilkPlunge'&&index===3)
        const p=pan*.94
        const strength=first&&now-(this.recent.get('perfect')??-1)<.25?.58:1
        const speed=this.sway(.976,1.019)
        cue(heavy?'crossing2':light?'crossing0':reverse?'crossing3':'crossing1',
          strength*(heavy?.264:light?.152:.247),0,speed,p)
        cue('metal'+style,strength*(heavy?.164:light?.087:.128),.005,
          speed*(heavy?.924:1.082),-p,light?.182:.367)
        if(light) cue('bind',.089,.019,.991,p,.174)
        else {
          cue(heavy?'weight2':'weight1',heavy?.271:.182,.003,heavy?.887:1.115,0)
          cue('contact',heavy?.192:.14,.011,speed,p,.181)
          if(heavy)cue('plates',.112,.049,.853,-p)
          cue('recoil',heavy?.262:.091,.014,heavy?.885:1.29,-p,heavy?.707:.253)
          this.duck(heavy?.419:.628,heavy?.157:.083,.218)
        }
        break
      }
      case 'wind': {
        this.beginSwing(g,e,1)
        // Carry the weapon into position. No input hint or anticipation beep.
        if (style===0) {
          cue('leather',.082,0,1.15)
          cue('cloth',.082,.071,1.132)
        } else if (style===1) {
          cue('crescent',.069,0,this.sway(.881,1.257),pan+.124)
          cue('sheath',.104,.016,1.834,pan-.124,.17)
        } else if (style===2) {
          cue('stone2',.18,0,.732,pan)
          cue('plank',.093,.075,.87,pan,.367)
          cue('tackle',.083,.137,.614,pan,.279)
        } else {
          cue('shaft',.104,0,.83,pan,.178)
          cue('leather',.119,.053,.96)
        }
        break
      }
      case 'surge':
        // The second exchange starts with a retreat. Let the equipment
        // move with it and clear the centre before the next attack.
        cue('rise',.165,0,[.91,1.32,.834,1.073][style])
        if(style===1) {
          cue('crescent',.167,.065,1.24,-.249)
          cue('crescent',.124,.193,.887,.256)
          cue('rim',.119,.293,1.216)
        } else if(style===2) {
          cue('plates',.159,.022,.783)
          cue('iron',.147,.123,.85)
          cue('drum',.198,.322,.827)
        } else {
          cue('shaft',.172,.081,.842)
          this.play('cloth',.137,.116,.75,-.209,.409,this.effects,.224)
          cue('brass',.093,.219,.751)
        }
        break
      case 'enemySlash': {
        if(e.pose==='SilkWhirl'){
          // The spin under the keeper's blade is a clean miss.
          this.play('edgePass',.217,0,1.174,.347,0,this.effects,-.347)
          cue('silkSnap',.114,0,1.23,.147)
          break
        }
        if(SILK[e.pose]?.hits)break // Timed passes follow the paired motion.
        // The air is already travelling with the keeper's weapon. The hand
        // and the fittings move here, whether the attack will connect or miss.
        if (!this.swings[1] && !track[e.pose||g.keeper?.attack?.pose]?.hits) {
          const sample=['edgePass','mothPass','hammerPass','staffPass'][style]
          cue(sample,.214,0,1.145)
        }
        if(style===3) cue('sole',.088,0,1.136)
        else if(style===2) cue('tackle',.084,.021,.631)
        else cue('silkSnap',.089,0,style===1?1.718:1.142)
        break
      }
      case 'cut':
      case 'return':
      case 'finish':
      case 'rush':
      case 'whirl':
      case 'plunge':
      case 'rising':
      case 'riposte':
      case 'cross': {
        this.beginSwing(g,e,0)
        const mirror=e.pose==='WhirlL'?-1:1
        if(name==='rush') {
          cue('stone0',.144,0,1.163,-.116)
          cue('silkSnap',.135,.041,1.433,.112)
        } else if(name==='whirl') {
          this.play('cloth',.129,0,.822,-mirror*.293,0,this.effects,mirror*.382)
          cue('sole',.083,.007,1.172,-mirror*.23)
        } else if(name==='plunge') {
          cue('cloth',.111,0,.779)
          cue('flutter',.089,.033,1.576)
        } else if(name==='rising') {
          cue('stone1',.118,0,1.16,-.128)
          cue('leather',.104,.014,1.176)
        } else if(name==='riposte') {
          cue('bind',.111,0,1.342,.192,.127)
          cue('cloth',.094,.036,1.385)
        } else if(name==='finish') {
          cue('sole',.108,0,1.231,.115)
          cue('cloth',.132,.023,1.148,-.183)
        } else if(name==='cross') {
          cue('silkSnap',.123,0,1.195)
        } else if(name==='return') cue('leather',.095,0,1.141,.191)
        else cue('cloth',.089,0,1.191,-.18)
        break
      }
      case 'hit': {
        const pose=combatPose(e,g)
        const mass=e.heavy?2:(pose==='Cross'&&e.strike===1?1:(ATTACKS[pose]?.[4]??1))
        const strength=clamp(.79+(e.damage||e.power||12)*.017,.8,1.22)
        const zone=e.contact?.zone
        const pitch=(zone==='Head'?1.17:zone==='Legs'?.871:1)*this.sway(.936,1.054)
        // A central thump survives mono playback. Fabric and blade travel
        // through the actual contact point on the head, chest or lower body.
        cue('weight'+mass,[.196,.233,.271][mass]*strength,0,pitch,0)
        this.slice=(this.slice+1)%3
        const thrust=pose==='Rush',turn=pose==='Whirl'||pose==='Rising'
        const side=this.swings[0]?.passes[e.strike||0]?.side||track[pose]?.side||1
        const end=clamp(pan-side*(thrust?.04:turn?.303:.195),-.79,.79)
        this.play('slice'+this.slice,(thrust?.127:turn?.226:.183)*strength,.002,pitch,pan,0,this.effects,end)
        if(thrust||style===2||e.guardBreak) cue('plates',.163,.009,pitch*.92,pan)
        else cue('hit',.117+mass*.024,.006,this.sway(.853,1.06),pan,.176)
        if(style===2||mass===2) cue('contact',.131,.013,this.sway(.83,1.131),pan,.164)
        if(pose==='Riposte') cue('shiver',.094,.028,1.16,pan)
        else if(pose==='Cross'&&e.strike===1) cue('metal0',.1,.029,1.12,pan,.268)
        else if(pose==='Finish') cue('exhale',.084,.029,.79,pan)
        else if(pose==='Plunge') cue('bind',.099,.034,.91,pan,.172)
        if(zone==='Legs') cue('cloth',.092,.024,.992)
        if(e.guardBreak) {
          this.stopSwing(1)
          cue('crossing0',.151,0,.827,pan,.244)
          cue('stoneFall',.117,.071,1.18,-pan)
          this.duck(.527,.157,.19)
        } else if(mass===2&&g.fight) this.duck(.636,.109,.174)
        break
      }
      case 'evade': {
        // Cloth slips past the blade. The following leap or sidestep owns
        // the boot sound, so the dodge has no extra landing or reward tone.
        const side=Math.sign(g.evadeSide||1)
        this.play('silkSnap',.087,0,1.136,-.217*side,.216,this.effects,.169*side)
        break
      }
      case 'repel': {
        // The keeper wins this exchange. Pull the recoil back into the
        // courier's grip, with no sympathetic chime from a perfect guard.
        this.stopSwing(0)
        const hard=e.heavy||style===2
        const v=this.sway(.94,1.036)
        cue('metal'+style,.237,0,v*[.94,1.1,.883,.983][style],pan,.349)
        cue(['bind','crescent','iron','shaft'][style],.18,.008,v*.879,-pan,.324)
        cue(hard?'weight2':'weight1',hard?.224:.183,.002,.958,0)
        this.play('edgeRub',.129,.018,v*1.308,pan,.236,this.effects,-.184)
        cue('leather',.12,.052,.832,-.124)
        this.duck(.553,.105,.192)
        break
      }
      case 'block': {
        const hard=e.guardBreak||e.heavy
        cue('metal'+style,hard?.309:.26,0,this.sway(.927,1.063),pan,hard?.53:.24)
        cue('bind',.129,.009,this.sway(.914,1.24),-pan,.155)
        cue('contact',hard?.287:.227,.002,this.sway(.848,1.149),pan,hard?.281:.176)
        cue(hard?'weight1':'weight0',hard?.194:.138,0,1.198,0,.153)
        if(e.defending) cue('leather',.112,.023,.712,0)
        break
      }
      case 'hurt': {
        this.stopSwing(0)
        const heavy=e.heavy||style===2
        cue(heavy?'weight2':'weight1',heavy?.336:.287,0,this.sway(.891,1.054),0)
        cue('blow',.163,.012,.829,0)
        cue('exhale',.129,.018,1.052,pan)
        if(e.pose==='Wave'||e.move==='wave') {
          cue('hammerPass',.17,0,1.78,0,.261)
          cue('stoneFall',.146,.013,.821,-pan)
        } else {
          cue(['slice1','slice0','plates','shaft'][style],.196,.004,[.807,1.24,.781,.892][style],pan,.245)
          cue(['metal0','crescent','iron','slice2'][style],.123,.017,[.96,1.03,.93,1.156][style],pan,.309)
        }
        if(e.guardBreak) {
          cue('crossing0',.233,0,.792,0)
          cue('leather',.156,.083,.759,-.158)
        }
        this.duck(.413,.161,.27)
        break
      }
      case 'groundHit': {
        const concurrent=['land','hit','hurt','perfect','block'].some(t=>now-(this.recent.get(t)??-1)<.121)
        const pose=e.pose||e.technique
        if(pose==='SilkIron'){
          // A displaced maul comes to rest on the stones. Save the heavy
          // wet strike for the keeper's deliberate counter in ReadIron.
          cue('iron',.114,0,.739,pan,.439)
          cue('stone2',.103,.003,.796,pan)
          break
        } else if(pose==='ReadIron') {
          cue('weight2',concurrent?.118:.318,0,.79,0)
          cue('iron',concurrent?.175:.268,.002,.81,pan)
          cue('contact',.139,.005,.802,pan,.148)
          cue('recoil',.194,.008,.872,0)
          this.play('wetStone',.148,.014,.924,pan-.115,0,this.effects,pan+.237)
          cue('stoneFall',.094,.046,.886,-pan)
        } else if(pose==='IronSmash') {
          cue('weight2',concurrent?.113:.247,0,.823,0)
          cue('iron',.257,.004,.793,pan)
          cue('contact',.174,.012,.768,pan,.249)
          cue('stoneFall',.192,.031,.88,-pan)
        } else if(pose==='HeronVault') {
          cue('shaft',.232,0,1.053,pan)
          cue('contact',.137,.011,1.246,pan,.158)
          cue('stone1',concurrent?.148:.223,.028,.921,-.125,.19)
          cue('stoneFall',.118,.042,1.221,pan,.324)
        } else {
          cue('weight2',concurrent?.117:.244,0,.944,0)
          cue('stone2',.138,.007,.936,pan,.171)
          cue('stoneFall',.141,.018,1.183,-pan)
        }
        if(!concurrent) this.duck(.579,.092,.258)
        break
      }
      case 'dodge': {
        const pose=e.pose||g.act?.pose
        if(pose?.startsWith('Step')) {
          const side=pose==='StepBack'?0:pose==='StepL'?-1:1
          cue('sole',.132,0,1.27,-side*.123)
          this.play('cloth',.154,.026,.829,-side*.197,0,this.effects,side*.239)
          cue('silkSnap',.074,.039,1.31,side*.198)
        } else if(e.slide || g.act?.slide || pose==='Slide') {
          this.stopSwing(3)
          const scale=g.act?.dur||e.duration||track.Slide.duration
          const steps=skidding(ground,this.sway(.919,1.096),scale>skidDuration*.52)
          if(g.act)this.swings[3]={owner:g.act,scale,steps,next:0,voices:[]}
        } else {
          cue('cloth',.177,0,.882)
          cue('sole',.127,.066,.94)
          cue('silkSnap',.126,.031,1.27)
          cue(ground+'0',.132,.267,.795)
        }
        break
      }
      case 'parry':
        this.stopSwing(0)
        cue('draw',.123,0,this.sway(1.311,1.562))
        cue('cloth',.091,0,1.46,-.117)
        break
      case 'brace':
        this.stopSwing(0)
        cue('leather',.079,0,1.161,-.163)
        cue('cloth',.067,.016,1.314,.092)
        break
      case 'perfect': {
        this.stopSwing(1)
        const speed=this.sway(.952,1.042)
        const hammer=style===2
        cue('metal'+style,[.317,.292,.322,.311][style],style===3?.011:0,speed,pan)
        cue('contact',[.302,.176,.243,.193][style],style===3?.018:.001,
          speed*[1,1.112,.743,.938][style],pan,style===1?.204:.417)
        cue('perfect',style===0?.204:.169,.005,[1,1.13,.714,.927][style])
        cue(style===3?'weight1':'weight2',hammer?.253:.198,0,[1.03,1.19,.866,.983][style],0)
        if(style===1) {
          const side=e.pose==='MothLeft'||e.strike===1?1:-1
          // The second crescent catches and slips off on the far side.
          cue('crescent',.142,.021,speed,.172*side)
          cue('metal1',.171,.077,1.207*speed,-.211*side,.281)
        } else if(hammer) {
          cue('iron',.186,.033,speed*.894,-pan)
          cue('plates',.132,.087,.736,pan)
        } else if(style===3) {
          cue('shaft',.273,0,.784*speed,-pan)
          cue('bind',.093,.059,1.342,pan,.153)
        } else cue('shiver',.126,.034,1.21*speed,-pan)
        glimmer(7,hammer?.045:.063,.094,.261)
        this.duck(.281,.195,.26)
        break
      }
      case 'bloom':
        this.beginSwing(g,e,0)
        break
      case 'storm':
        this.stopSwing(0)
        if(g.act)this.swings[0]={owner:g.act,pose:'PetalStorm',steps:STORM,
          scale:g.act.dur||g.act.duration||track.PetalStorm.duration,next:0,voices:[]}
        break
      case 'petalCross':
        // The first flash opens into an X. Keep the low body short enough
        // to hear the supports shift under the final horizontal sweep.
        cue('weight1',.237,0,1.048,pan)
        cue('slice0',.101,.004,1.133,pan)
        this.play('petalCut',.274,.005,1.021,pan-.183,0,this.effects,pan+.216)
        this.play('petalRain',.086,.112,1.217,pan+.303,.49,this.effects,pan-.181)
        cue(['metal0','crescent','iron','shaft'][style],[.091,.085,.078,.117][style],
          .083,[1.076,1.136,.927,1.012][style],pan,.258)
        this.duck(.507,.158,.132)
        break
      case 'burstHit': {
        if(e.pose==='PetalStorm'||g.act?.pose==='PetalStorm'){
          const full=(e.power??g.act?.count)===3
          cue('weight2',full?.344:.314,0,full?.749:.839,0)
          cue('recoil',full?.218:.202,.012,full?.837:.921,pan)
          this.play('petalShock',.328,0,1,pan+.217,0,this.effects,pan-.238)
          cue('perfect',.104,.092,.833,pan,.52)
          this.play('petalRain',full?.17:.138,.142,full?.856:.94,-.428,0,this.effects,.298)
          this.play('petalRain',.096,.184,1.213,.466,0,this.effects,-.259)
          this.duck(.294,.249,.294)
          break
        }
        const count=clamp(e.power||g.act?.count||2,1,3)
        const rate=this.sway(.947,1.067)
        cue('weight2',.203+.039*count,0,rate*(1.111-.103*count),0)
        cue('perfect',.117+.044*count,0,1.053-.098*count,pan,.224+.226*count)
        cue('contact',.121+.028*count,.023,rate*.916)
        cue(['metal0','crescent','iron','shaft'][style],style===2?.084:.132,.037,rate,-pan,.297)
        this.play('flutter',.098+.027*count,.116,rate*.844,-.226,.718,this.effects,.226)
        if(count===3)cue('recoil',.148,.033,.812,0)
        if(g.fight) this.duck(.614-.079*count,.127+.013*count,.28)
        break
      }
      case 'win':
        this.stopSwing(1)
        cue('brass',.214,.122)
        pick(62,.164,.148,-.14)
        pick(69,.18,.313,.12)
        pick(74,.17,.455,-.18)
        glimmer(0,.151,.51)
        this.duck(.354,.298,.589)
        break
      case 'seal': {
        const degree=[0,3,5,7,10][Math.max(0,(g.seals?.size||1)-1)%5]
        glimmer(degree,.165)
        pick(62+degree,.128,.055)
        glimmer(degree+7,.092,.102,-pan)
        break
      }
      case 'hazard':
        cue(e.mode==='weight'?'tackle':'silkSnap',.221,.035,.836)
        cue('rim',.137,.113,.691)
        cue('fall',.097,0,1.63)
        break
      case 'clear':
        // A low slide already has shoe and palm transients. Keep the
        // pendant overhead, outside the band occupied by those contacts.
        if(g.act?.slide)cue('tackle',.046,0,1.213,.227,.158)
        else {
          cue(e.mode==='weight'?'tackle':'silkSnap',.096,0,1.317)
          pick(e.mode==='low'?69:72,.091,.084,.147)
        }
        break
      case 'fall':
        cue('fall',.257)
        cue('drum',.229,.054,.701)
        this.duck(.174,.67,.342)
        break
      case 'spawn':
        pick(57,.124,.048,-.16)
        pick(62,.164,.196,.16)
        break
      case 'section':
        if (g.section?.kind==='belfry') cue('chimes',.091,.12,.621)
        else if (g.section?.ceremony) pick(50,.178,.15,-.14)
        else if (!g.keeper) cue('brass',.065,.227,1.5)
        break
    }
  }

  dispose() {
    if (this.disposed) return
    this.endRehearsal()
    this.disposed = true
    this.pending.length = 0
    for (const src of this.active) src.stop()
    if (this.ready) for (const {input} of Object.values(this.tracks)) input.stop()
    this.ready = false
    this.tracks = {}
    this.active.clear()
    this.swings.fill(null)
    this.motion=null
    this.lineCast = null
    this.recent.clear()
    this.bank = null
    this.cues = null
    this.loading = null
    if (this.ctx?.state !== 'closed') this.ctx?.close?.().catch(()=>{})
  }
}
