// A move owns one clock. Rendering, root displacement, active contact
// windows, sound and trails all sample that same clock, including a
// previous or future point inside the current fixed simulation step.
import {clamp} from './route.js'
import {sourceSeconds,sampleSource,timeAtPhase} from './source-clock.js'

export function actionPhase(a,offset=0){
  const x=clamp((a.age+offset)/(a.dur??a.duration))
  return a.source?sampleSource(a.source,x*sourceSeconds(a.source)):x
}
export function actionTime(a,phase){
  const t=a.source?timeAtPhase(a.source,phase)/sourceSeconds(a.source):clamp(phase)
  return t*(a.dur??a.duration)
}

// The last few keys of the single-hand spin contain a complete return
// from the outside hip to the two-handed guard. Keep the filmed velocity
// through the last active edge. Give the free follow-through its original
// film time, with a small ease into the catch. It is interruptible as
// soon as the gameplay action ends, including on the very next tick.
export function unwind(a,age,end){
  const at=actionTime(a,end)
  if(age<=at)return actionPhase(a,age-a.age)
  const length=sourceSeconds(a.source),mark=timeAtPhase(a.source,end)
  // Ramp from cutting speed to the turn of the wrist. Save a little of
  // the motion for seating the pommel, with continuous velocity through
  // both joins. The area under this speed profile is the remaining film.
  const remaining=length-mark,span=remaining+.053
  const down=.082,settle=.046,t=Math.min(span,age-at)
  const start=length/(a.dur??a.duration),finish=.26
  const coast=(remaining-.5*(start*down+finish*settle))/(span-.5*(down+settle))
  const into=Math.min(down,t),out=Math.max(0,t+settle-span)
  const dt=t*coast+(start-coast)*into*(1-.5*into/down)+(finish-coast)*out*out/(2*settle)
  return sampleSource(a.source,mark+dt)
}
