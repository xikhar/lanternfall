import {movingClock,timeAtPhase} from './source-clock.js'

// Hand assignments for the courier. Grip distances are measured from the
// centre of the leading palm on the Sword bone. At -112 mm the rear little
// finger buries into the pommel. -84 clears the actual pommel and front hand.
export const REAR_GRIP=-.084

const ramp=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const ease=(t,a,b)=>ramp((t-a)/(b-a))
const both='two'
const release=(leave,free,returning,held)=>[[0,leave,free],[returning,held,1]]
const whirl=release(.022,.117,.72,.985)
const charge=release(.021,.186,.67,.988)
const spin=movingClock('Whirl')
const state={
  Guard:both,WalkBlade:both,RunBlade:both,Parry:both,Brace:both,
  Step:both,StepL:both,StepBack:both,
  BladeLoad:both,BladeHop:both,BladeLand:both,
  Cut:both,Return:both,Finish:both,Cross:both,Rising:both,Plunge:both,
  CutExit:both,ReturnExit:both,CrossExit:both,RisingExit:both,RushExit:both,
  Draw:[[.19,.54,1]],Dismiss:[[0,.105,.314]],
  Rush:charge,Riposte:release(0,.176,.68,.951),Whirl:whirl,WhirlL:whirl,
  Blossom:release(.025,.113,.793,.917),
  Hurt:release(.02,.201,.68,.976),
  PetalStorm:[[0,.014,.051],[23/90,29/90,52/90,56/90],[57/90,61/90,69/90,73/90]],
  PetalStormExit:[[.65,.918,1]],
  SilkChainExit:[[.245,.579,1]],SilkWhirlExit:[[.216,.49,1]],SilkPlungeExit:[[0,.318,1]]
}
// The double-hand binds in the duels are part of the performance. The
// shared stage contacts stay on their existing frames at 24 fps. The
// wide lunges, whirls and extended counters need the free balancing arm.
const pairs={
  SilkChain:[[0,16,20],[65,69,75,79]],SilkWhirl:[[0,6.5,10.5]],
  SilkPlunge:[[0,4,8]],SilkIron:[[27,31,42,45],[109,114,120]],
  SilkMoth:[[108,113,120]],SilkHeron:[[110,116,120]],
  ReadReed:[[110,115,120]],ReadMoth:[[29,33,84,89],[110,116,120]],
  ReadIron:[[93,98,120]],ReadHeron:[[111,116,120]]
}
for(const [name,regions] of Object.entries(pairs))state[name]=regions.map(r=>r.map(t=>t/120))
export function gripMode(name){
  if(state[name]===both)return both
  if(state[name])return 'change'
  return null
}
// A three-key window touches either the head or the tail of the clip.
export function rearWeight(name,t){
  const spec=state[name]
  if(spec===both)return 1
  if(!spec)return 0
  // The last quarter of each whirl compresses into less than a tenth
  // of a second of play. Catch over elapsed time from the end of the
  // strike, avoiding a late reach compressed into its final two frames.
  if(spec===whirl&&t>.72)return ease(timeAtPhase(spin,t),timeAtPhase(spin,.72),timeAtPhase(spin,.985))
  let value=0
  for(const [a,b,c,d] of spec){
    if(d!=null)value=Math.max(value,ease(t,a,b)*(1-ease(t,c,d)))
    else if(c===1)value=Math.max(value,ease(t,a,b))
    else value=Math.max(value,1-ease(t,b,c))
  }
  return value
}
export function stagedGrip(name){return !!pairs[name]||name==='PetalStorm'}
