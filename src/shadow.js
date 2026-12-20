import * as T from 'three'
import {clamp} from './route.js'
import {shadowLook as shade,orient} from './tune/world.js'
// A small, stable orthographic frustum only covers nearby moving performers.
// Receivers include the glossy tile shader, the fabric canopy and moving decks.
export const castUniforms=()=>({
  performerDepth:{value:null},
  performerTransform:{value:new T.Matrix4()},
  performerPower:{value:0},performerSoftness:{value:.004},
  shadowContact:{value:1},shadowBias:{value:1},
  bell:{value:new T.Vector4(0,-500,0,0)},barrel:{value:new T.Vector4()},
  soles:{value:Array.from({length:8},()=>new T.Vector3(0,-500,0))},
  knees:{value:Array.from({length:4},()=>new T.Vector3(0,-500,0))}
})
// A footprint is a short capsule from the heel to the ball of one boot.
// It rolls up onto the toe with the foot and follows a tilted deck. The
// broad directional shadow remains independent of this near occlusion.
export const pressureGLSL=`
  uniform vec3 soles[8], knees[4];
  float pressure(vec3 w){
    float nearest=1.;
    for(int i=0;i<4;i++){
      vec3 start=soles[2*i], delta=soles[2*i+1]-start;
      vec3 r=w-start;
      float t=clamp(dot(r,delta)/max(.0001,dot(delta,delta)),0.,1.);
      r-=delta*t;
      r.y*=1.17;
      nearest=min(nearest,dot(r,r));
      vec3 q=w-knees[i];
      nearest=min(nearest,.75*dot(q,q)+.0017);
    }
    return .64*exp2(-nearest*147.)+.36*exp2(-nearest*28.);
  }
`
const measured=new WeakMap()
function contactLine(leg){
  if(measured.has(leg.probes))return measured.get(leg.probes)
  let front=Infinity,back=-Infinity,lower=Infinity
  const bounds=new T.Box3()
  for(const v of leg.probes){
    front=Math.min(front,v.z)
    back=Math.max(back,v.z)
    lower=Math.min(lower,v.y)
  }
  for(const v of leg.probes)if(v.y<lower+.027)bounds.expandByPoint(v)
  const x=(bounds.min.x+bounds.max.x)*.5
  const line=[.16,.84].map(t=>new T.Vector3(x,lower,front+(back-front)*t).applyQuaternion(leg.bindInv))
  measured.set(leg.probes,line)
  return line
}
function recordContacts(actors,u){
  const boots=u.soles.value,knees=u.knees.value
  const bell=u.bell.value,axis=u.barrel.value
  bell.w=0
  for(const actor of actors)if(actor.regalia?.id===2&&actor.root.visible&&actor.sword.visible){
    const matrix=actor.sword.matrixWorld,scale=actor.root.scale.x
    bell.set(0,1.095,0,1).applyMatrix4(matrix)
    bell.w=.164*scale
    axis.set(0,0,1,0).applyMatrix4(matrix).multiplyScalar(1/scale)
    axis.w=.313*scale
  }
  let i=0
  for(const actor of actors)for(const leg of actor.feet.legs){
    const a=boots[i*2],b=boots[i*2+1],k=knees[i++]
    if(!actor.root.visible){
      a.set(0,-500,0);b.copy(a);k.copy(a)
      continue
    }
    const line=contactLine(leg)
    a.copy(line[0]).applyMatrix4(leg.c.matrixWorld)
    b.copy(line[1]).applyMatrix4(leg.c.matrixWorld)
    k.setFromMatrixPosition(leg.b.matrixWorld)
    k.y-=.068*actor.root.scale.x
  }
  while(i<4){
    boots[i*2].set(0,-500,0);boots[i*2+1].set(0,-500,0);knees[i++].set(0,-500,0)
  }
}
export const castGLSL=`
  uniform mat4 performerTransform;
  uniform sampler2D performerDepth;
  uniform float performerPower, performerSoftness,shadowContact,shadowBias;
  float castShade(vec3 pos){
    if(performerPower<.01)return 0.;
    vec3 point=(performerTransform*vec4(pos,1.)).xyz*.5+.5;
    vec2 axis=abs(point.xy-.5);
    float edge=max(axis.x,axis.y);
    if(edge>.50||point.z<0.||point.z>1.)return 0.;
    float blocked=0.;
    // 10 fixed taps on alternating radii, stable as the camera turns.
    vec2 arm=vec2(.61,.79);
    for(int i=0;i<10;++i){
      float sampleZ=textureLod(performerDepth,point.xy+arm*performerSoftness*(.28+float(i)*.133),0.).r;
      blocked+=smoothstep(.00018*shadowBias,.0043*shadowBias,point.z-sampleZ);
      arm=mat2(-.7374,.6755,-.6755,-.7374)*arm;
    }
    return blocked*.10*performerPower*(1.-smoothstep(.43,.50,edge));
  }
`
const center=new T.Vector3(),direction=new T.Vector3()
export class Silhouette{
  constructor(mats,actors){
    this.frame=mats.frame
    this.actors=actors
    this.camera=new T.OrthographicCamera(-3,3,3,-3,.12,35)
    this.camera.layers.set(22)
    this.material=new T.MeshDepthMaterial({side:T.DoubleSide})
    this.material.colorWrite=false
    this.target=new T.WebGLRenderTarget(768,768,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,
      depthTexture:new T.DepthTexture(768,768,T.UnsignedIntType),depthBuffer:true,stencilBuffer:false})
    this.target.texture.name='Actors depth'
    this.casters=[]
    for(let a of actors)a.root.traverse(o=>{
      if(o.isMesh&&o.material?.shadowVariant)this.casters.push({mesh:o,previous:null})
      if(o.isMesh&&!o.userData.ribbon)o.layers.enable(22)
    })
    this.enabled=true
  }
  draw(renderer,scene,g,warm=0){
    const u=this.frame
    const level=u.level.value
    recordContacts(this.actors,u)
    if(!this.enabled||!shade.density||level<1||g?.flight||g?.dead){
      u.performerPower.value=0
      return
    }
    const c=this.camera,p=g?.p||{x:0,y:0,z:0},k=g?.keeper
    let span=3.15
    center.copy(p)
    center.y+=.67
    if(k&&k.state!=='wait'&&center.distanceTo(k)<9){
      span+=center.distanceTo(k)*.54
      center.lerp(k,.5)
      center.y+=.35
    }
    const radius=Math.ceil(span*2)*.5*shade.spread
    const width=Math.round((level>1?768:384)*shade.resolution)
    if(this.target.width!==width)this.target.setSize(width,width)
    c.left=c.bottom=-radius;c.right=c.top=radius;c.updateProjectionMatrix()
    orient(direction.set(.86,1.4+warm*.24,-.66+warm*.42).normalize())
    c.position.copy(center).addScaledVector(direction,14)
    c.lookAt(center)
    c.updateMatrixWorld()
    u.performerTransform.value.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)
    u.performerDepth.value=this.target.depthTexture
    u.performerSoftness.value=clamp(.038/radius,.004,.014)*shade.softness
    u.performerPower.value=shade.density*(1-warm*(.074/.52))
    const old=renderer.getRenderTarget(),prev=scene.overrideMaterial
    scene.overrideMaterial=this.material
    try{
      for(const entry of this.casters){
        const m=entry.mesh.material
        if(!m.shadowVariant||!entry.mesh.visible)continue
        entry.previous=m
        entry.mesh.material=m.shadowVariant
      }
      renderer.setRenderTarget(this.target)
      renderer.render(scene,c)
    }finally{
      for(const entry of this.casters){
        if(!entry.previous)continue
        entry.mesh.material=entry.previous
        entry.previous=null
      }
      renderer.setRenderTarget(old)
      scene.overrideMaterial=prev
    }
  }
}
