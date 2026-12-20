import {ShaderMaterial} from 'three'
import {curve,hazardU,height,local,PI} from './route.js'

const masks=new WeakMap()
let active

// Use the existing foreground coverage pattern, scoped to the moving cage.
// Keep the hook, frame and all shared materials independent of this change.
export function maskPendulum(group,obstacle){
  const amount={value:0}
  masks.set(obstacle,amount)
  for(const mesh of group.children){
    const m=mesh.material
    if(!m?.isShaderMaterial)continue
    const fragment=mesh.isPoints?
      m.fragmentShader.replace('vec4(tint,alpha)','vec4(tint,alpha*(1.-cageMask))'):
      m.fragmentShader.replace('if(dist<1.36)','if(dist<1.36+1.32*cageMask)')
        .replace('smoothstep(.44,1.36,dist)','smoothstep(.44+1.86*cageMask,1.36+1.32*cageMask,dist)')
    mesh.material=new ShaderMaterial({
      vertexShader:m.vertexShader,fragmentShader:'uniform float cageMask;\n'+fragment,
      uniforms:{...m.uniforms,cageMask:amount},defines:m.defines,
      side:m.side,vertexColors:m.vertexColors,transparent:m.transparent,
      blending:m.blending,depthTest:m.depthTest,depthWrite:m.depthWrite
    })
  }
}

// Join the free and constrained boom positions with a short quadratic arc.
// This stays reversible when a paused camera is edited in the lighting panel.
function lift(d,blend){
  return d<=-blend?0:d>=blend?d:(d+blend)**2/(4*blend)
}

export function clearTraversal(cam,g){
  if(active){active.value=0;active=null}
  if(g.flight||g.fight||g.dead||g.finished)return
  const {section:s,p,time}=g,kind=s.kind
  if(kind!=='terrace'&&kind!=='split'&&kind!=='ropeway'&&kind!=='belfry')return
  const eye=cam.position,q=local(s,eye,time)
  const forward=Math.cos(cam.rotation.y+s.yaw)
  const radius=cam.near*Math.tan(cam.fov*PI/360)

  // A lowered slide plus a short chase boom can put the bottom of the
  // frustum underneath the boards. Lift it and hold the same aim point.
  if(kind==='terrace'||kind==='split'){
    const runner=local(s,p,time)
    if(kind==='split'&&runner.u*q.u<0)return
    const floor=height(s,q.u,q.v)
    const dy=lift(floor+Math.max(.26,radius+.12)-q.y,.13)
    if(dy>0&&q.v>=0&&q.v<=s.l){
      const d=Math.max(.1,Math.hypot(eye.x-p.x,eye.z-p.z))
      const h=eye.y-p.y-1.14
      cam.rotation.x+=Math.atan2(h,d)-Math.atan2(h+dy,d)
      eye.y+=dy
    }
    if(forward<.6)return
    // Keep the approach visible. Once the player has cleared a moving
    // lantern, soften the part of its cage passing directly through the lens.
    for(const h of s.hazards||[]){
      const station=h[1],along=station-q.v
      if(h[0]!=='weight'||along>2.57||along<-.95)continue
      const lead=runner.v-station
      if(lead<.55)continue
      const x=hazardU(s,h,time)
      const anchor=(h[2]||0)*3.12
      const y=height(s,anchor,station)+5.13-Math.sqrt(4.01**2-(x-anchor)**2)
      const side=Math.hypot(q.u-x,(eye.y-s.y-y)*.73)
      const crossing=curve((lead-.55)/.61)*curve((2.57-along)/.89)*curve((along+.95)/.72)
      active=masks.get(h)
      if(active)active.value=curve((1.91-side)/.83)*curve((forward-.6)/.32)*crossing
      break
    }
    return
  }

  // Protect the outside shoulder from the ropeway posts and the belfry
  // spectators. Keep free orbit and high shots clear of the constraint.
  if(forward<.90)return
  const rope=kind==='ropeway'
  const floor=height(s,q.u,q.v)
  const side=Math.abs(q.u)
  const room=s.w*.5-(rope?.16:.91)-Math.max(.59,radius*cam.aspect+.41)
  if(side<room-.14)return
  const low=1-curve((q.y-floor-(rope?1.41:1.95))/.62)
  const corridor=curve((q.v+1.1)/1.6)*curve(((rope?s.l+1:s.l-10)-q.v)/2)
  const weight=low*corridor*curve((forward-.90)/.08)
  const du=-Math.sign(q.u)*lift(side-room,.14)*weight
  eye.x+=du*s.cos
  eye.z+=du*s.sin
}
