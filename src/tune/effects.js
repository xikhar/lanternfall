// Appearance multipliers only. Keep combat markers, jump clearance, the
// traveling wave radius and the tether's release window in gameplay time.
export const effectsSpec={
  bladeLight:['Blade trail brightness',1.51,0,2.6,.01],
  bladeWidth:['Blade trail width',1.18,.35,1.55,.01],
  bladeLife:['Blade trail persistence',1.24,.4,1.65,.01],
  edgeGlint:['Weapon glint',1.42,.18,2.4,.01],
  sparkLight:['Spark brightness',1.51,0,3,.01],
  sparkLength:['Spark streak length',1.28,.15,2.5,.01],
  sparkLife:['Spark lifetime',1.27,.3,2,.01],
  petalSize:['Moving petal size',.92,.2,1.8,.01],
  waveMist:['Wave mist opacity',1.15,0,2.5,.01],
  waveLife:['Wave mist persistence',1,.4,1.7,.01],
  waveSpray:['Wave spray and grit',1,0,1.6,.01],
  cableLight:['Tether brightness',1,0,2.5,.01],
  cableWidth:['Tether width',1,.4,2,.01],
  cableEcho:['Tether afterglow',1,0,4,.05],
  cableTint:['Tether tint','#ffffff'],
  footDust:['Footstep dust and grit',1,0,3,.01],
  fireworksLight:['Firework brightness',1.11,0,3,.01],
  fireworksTail:['Firework trail length',1.12,.25,1.7,.01]
}

export const effectsLook=Object.fromEntries(Object.entries(effectsSpec).map(([key,row])=>[key,row[1]]))

// ShaderMaterial reads these values on draw, even on a paused studio frame.
export const effectDial=key=>({get value(){return effectsLook[key]}})
