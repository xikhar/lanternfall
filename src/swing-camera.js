import {angleDelta,clamp,curve,facing,ground,local,mix,ringPosition} from './route.js'
import {cameraLook} from './tune/camera.js'

// Blend the adjustable lens into the catch, then back to the chase during
// descent. Keep the shorter boom at the eaves even with a long swing lens.
export function swingLens({swing:amount,rim,lead}){
  return {
    fov:amount*(cameraLook.swingFov-56.5),
    distance:amount*rim*(cameraLook.swingDistance-4.02),
    height:amount*cameraLook.swingHeight,
    lead:amount*lead*(cameraLook.swingLead-1),
    lateral:amount*cameraLook.swingLateral
  }
}

export function swingCamera(g,cam,calm,{yaw,range,height,fov,pitch,shift,follow,lead=clamp(g.p.vy,-16,16)*.046}){
  const {section:s,next,p,flight:f}=g
  const sail=f.mode==='sail'
  const arc=clamp(sail?f.releaseT??.8:f.t)
  const air=sail?clamp(f.t):0
  const relay=s.relay&&!f.leg
  const launch=f.outFace??(relay?facing(p,ringPosition(s,next,g.time,true)):next.yaw)
  const turn=angleDelta(f.inFace,launch)
  const narrow=curve((1.18-cam.aspect)/.74)
  // Let the bow cross the view in profile. The camera only swings behind
  // the new course once the courier has released the rope.
  const rise=curve((arc-.52)/.48)
  const side=.197*curve(arc/.62)+.142*rise
  const sweep=curve((air+.016)/(relay?.49:.9))
  const align=relay?0:curve((air-.27)/.61)
  yaw=f.inFace+turn*mix(side,1,sweep)+angleDelta(launch,next.yaw)*align
  follow=(calm?9.8:12.6)*cameraLook.swingFollow

  // The first catch opens up the frame once. Holding through another
  // swing or catching a second ring must not replay the initial zoom.
  const open=sail||f.repeats||f.leg?1:curve(f.age/.42)
  const descent=curve((air-.26)/.66)
  const landRange=next.landing==='silk'?3.29:3.16
  let boom=mix(4.02-.39*narrow,landRange,descent)
  const edge=local(s,p,g.time).v-s.l
  const returning=clamp((p.vx*s.sin-p.vz*s.cos)*.16,-2.4,0)
  const lip=!sail&&!f.leg?curve((edge+4.8)/3.1)*(1-curve((edge+returning-2.7)/2.7)):0
  boom=mix(boom,s.kind==='ship'?2.79:3.05,lip)
  range=mix(range,boom,open)
  fov=mix(fov,mix(calm?54:56.5,53.4,descent),open)
  shift=mix(shift,-.11*clamp(f.lean??0,-1,1),open)

  // Move alongside the awning before the final drop. Open a sightline
  // between the bun and the paper crane on the approach to the deck.
  if(sail&&!relay&&!calm&&next.landing==='silk'){
    const room=curve((air-.57)/.294)
    shift+=-0.57*(1-.54*narrow)*room*(s.relay?-1:1)
  }

  // Frame the torso, leaving room above both hands under load. A small
  // velocity lead counters the vertical lag of the chase spring.
  const load=curve((arc-.09)/.36)
  const view=mix(.216,.028,load)-.045*rise
  const landingPitch=next.landing==='silk'?.335:.273
  const tilt=relay?-.087:landingPitch
  const angle=mix(view,tilt,relay?sweep:curve((air-.12)/.74))
  const chest=mix(.605-.078*load-.048*rise,relay?.595:.63,descent)
  const tangent=Math.tan((fov+clamp((1-cam.aspect)*32,0,18))*Math.PI/360)
  const lift=1.23+boom*Math.tan(angle+Math.atan((chest-.5)*2*tangent))
  pitch=mix(pitch,angle,open)
  const recoil=sail&&!relay?.66*Math.sin(Math.PI*air)**2:0
  height=mix(height,lift+lead-recoil,open)
  // Keep the camera above the departure edge while the courier drops
  // past it. This also works on the backward pass of a held swing.
  if(lip){
    const rim=ground(s,0,s.l,g.time).y
    const clear=clamp(rim+.84-p.y-height,0,.64)*lip
    pitch+=Math.atan2(height+clear-1.23,boom)-Math.atan2(height-1.23,boom)
    height+=clear
  }
  const rim=sail||f.leg?1:curve((edge-2.65)/2.49)
  return {yaw,range,height,fov,pitch,shift,follow,swing:open*(1-descent),rim}
}
