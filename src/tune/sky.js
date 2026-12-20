export const skySpec={
  skyIntensity:['Sky brightness',1.31,0,3,.01],
  skyTint:['Sky tint','#ffffff'],
  skySaturation:['Sky saturation',.85,0,2,.01],
  ridgeMist:['Mountain haze',.8,0,2.4,.01],
  valleyMist:['Valley mist brightness',1.01,0,3,.01],
  cloudMotion:['Cloud speed',1,-4,4,.05],
  cloudOffset:['Cloud phase (s)',0,-600,600,1],
  duelClouds:['Duel cloud cover',1,0,1,.01],
  moonIntensity:['Moon brightness',1.12,0,4,.01],
  moonTint:['Moon tint','#ffffff'],
  moonSize:['Moon size',.48,.2,3,.01],
  moonHalo:['Moon halo',1.39,0,4,.01],
  moonBearing:['Moon azimuth offset (°)',1,-180,180,.5],
  moonElevation:['Moon elevation offset (°)',-2,-14,68,.25],
  starIntensity:['Star brightness',8,0,8,.05],
  starDensity:['Star density',6,0,6,.05],
  starPulse:['Star twinkle',1.45,0,2,.01]
}

export const skyLook=Object.fromEntries(Object.entries(skySpec).map(([key,row])=>[key,row[1]]))
