import {Vector3} from 'three'

export const lightSpec={
  key:['Moonlight',2.3,0,7,.01],
  keyColor:['Moon color','#9acfef'],
  sky:['Sky fill',1.28,0,4,.01],
  skyColor:['Sky color','#99c5ff'],
  groundColor:['Ground bounce','#ff974c'],
  rim:['Warm rim',2.57,0,5,.01],
  rimColor:['Rim color','#ffb15e'],
  bearing:['Key rotation °',0,-180,180,1],
  elevation:['Key elevation offset °',0,-36,30,1],
  moonWash:['Scenery moonlight',1.64,0,3,.01],
  lamps:['Lanterns',4,0,4,.01],
  radiance:['Light spill',2.21,0,3,.01],
  halos:['Paper glow',1.47,0,3,.01],
  flash:['Action light',1.17,0,3,.01],
  interiors:['Market warmth',1,0,1.6,.01],
  fog:['Haze density',.0125,0,.04,.0001],
  mist:['Haze color','#005dc7']
}
export const shadowSpec={
  density:['Cast shadows',.73,0,.96,.01],
  softness:['Penumbra',.8,0,3,.01],
  contact:['Foot shadows',.75,0,1.37,.01],
  resolution:['Shadow map scale',1.25,.5,3,.25],
  bias:['Depth bias',1,.25,5,.05],
  spread:['Shadow coverage',1,.7,2,.01],
  occlusion:['Ambient occlusion',1,0,2.6,.01],
  radius:['Occlusion radius',.17,.02,.59,.01]
}
export const surfaceSpec={
  richness:['Texture contrast',1.8,0,1.8,.01],
  relief:['Normal strength',1.54,0,2.7,.01],
  gloss:['Specular highlights',1.88,0,3,.01],
  detail:['Highlight focus',1,.1,3,.01],
  roof:['Glazed tiles',1,.25,2.5,.01],
  wood:['Cedar',1,.25,2.5,.01],
  metal:['Gold trim',1.58,.25,2.5,.01],
  fabric:['Silk',1.21,.25,2.5,.01],
  stone:['Slate',1,.25,2.5,.01],
  wet:['Court wetness',1.41,0,2,.01],
  reflection:['Court reflections',1.51,0,2.5,.01],
  ripples:['Wet stone relief',1.42,0,2.6,.01],
  reflectionBlur:['Reflection blur',1,-1.5,2,.01],
  lamplight:['Reflected lanterns',1.58,0,3,.01],
  silver:['Silver highlights',1,0,3,.01]
}
export const values=spec=>Object.fromEntries(Object.entries(spec).map(([key,row])=>[key,row[1]]))
export const lightLook=values(lightSpec),shadowLook=values(shadowSpec),surfaceLook=values(surfaceSpec)
const y=new Vector3(0,1,0),d=Math.PI/180
export function orient(v){
  const {bearing,elevation}=lightLook
  if(elevation!==0){
    const a=Math.atan2(v.y,Math.hypot(v.x,v.z))
    const b=Math.min(1.553,Math.max(.021,a+d*elevation))
    const f=v.length()
    v.setY(0).setLength(Math.cos(b)*f).setY(Math.sin(b)*f)
  }
  if(bearing!==0)v.applyAxisAngle(y,bearing*d)
  return v
}
const keys={jade:'roof',wood:'wood',dark:'wood',stone:'stone',metal:'metal',silk:'fabric',fret:'wood'}
export function updateMaterials(mats){
  const {frame}=mats,l=lightLook,s=surfaceLook
  frame.mist.value.set(l.mist)
  frame.haze.value=l.fog
  frame.flame.value=l.radiance
  frame.sun.value=l.moonWash
  frame.haloGain.value=l.halos
  orient(frame.moonDir.value.set(.73,.85,-.81).normalize())
  frame.shadowContact.value=shadowLook.contact
  frame.shadowBias.value=shadowLook.bias
  frame.courtSurface.value.set(s.wet,s.reflection,s.ripples,s.reflectionBlur)
  frame.courtLight.value.set(s.lamplight,s.silver,s.stone)
  for(const [name,mat] of Object.entries(mats)){
    const u=mat?.uniforms
    if(!u?.power||!u.richness)continue
    const defaults=mat.userData.lensBase??={
      power:u.power.value,gloss:u.gloss.value,specExp:u.specExp.value,relief:u.relief.value,richness:u.richness.value
    }
    if(name==='light'){u.power.value=defaults.power*l.lamps;continue}
    u.power.value=defaults.power*(s[keys[name]]??1)
    u.relief.value=defaults.relief*s.relief
    u.gloss.value=defaults.gloss*s.gloss
    u.specExp.value=defaults.specExp*s.detail
    u.richness.value=defaults.richness*s.richness
  }
}
