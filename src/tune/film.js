import {values} from './world.js'
export const filmSpec={
  exposure:['Exposure EV',.08,-3,3,.01],
  contrast:['Contrast',1,.35,2,.01],
  saturation:['Saturation',1.032,0,2.2,.001],
  temperature:['Warmth',0,-1,1,.01],
  tint:['Green tint',0,-1,1,.01],
  red:['Red gain',1,.25,2,.01],
  green:['Green gain',1,.25,2,.01],
  blue:['Blue gain',1,.25,2,.01],
  blacks:['Shadow lift',0,-.04,.075,.001],
  shoulder:['Highlight roll-off',.74,.21,.99,.01],
  gamma:['Gamma',1,.5,2,.01],
  vignette:['Vignette',.93,0,.93,.01],
  sharpness:['Texture sharpness',.9,0,.9,.005],
  grain:['Film grain',.0043,0,.075,.0001],
  streak:['Motion pulse',1,0,2,.01]
}
export const bloomSpec={
  strength:['Bloom',1,0,4,.01],
  threshold:['Threshold',.077,0,2,.001],
  radius:['Blur radius',1,.1,2.5,.01],
  spark:['Fine glow',1,0,3,.01],
  middle:['Medium glow',1,0,3,.01],
  large:['Large glow',1,0,3,.01],
  wide:['Diffuse glow',1,0,3,.01],
  indoor:['Market bloom',1,0,2.5,.01]
}
export const outputSpec={
  quality:['Detail level',2,0,2,1],
  scale:['Resolution scale',1,.5,2,.05],
  samples:['MSAA samples',4,0,4,2]
}
export const filmLook=values(filmSpec),bloomLook=values(bloomSpec),outputLook=values(outputSpec)
