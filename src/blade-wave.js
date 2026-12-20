// A passing surge lifts separate patches of spray from the wet stone.
// An individual wisp only lives near the passing front. Nothing is drawn
// underneath it, and the passing front does not depend on display cadence.
import * as T from 'three'
import {curve,clamp,seed,TAU} from './route.js'
import {effectDial,effectsLook} from './tune/effects.js'

const vert=`
  uniform float waveMist,waveSpray,pavingY;
  attribute vec4 origin,shape,dye,momentum;
  varying vec4 tint;
  varying vec2 xy;
  varying float phase,kind,clearance;
  void main(){
    vec4 p=modelViewMatrix*vec4(origin.xyz,1.);
    vec2 x=vec2(cos(shape.y),sin(shape.y));
    if(shape.w>1.5){
      vec3 v=mat3(viewMatrix)*momentum.xyz;
      if(dot(v.xy,v.xy)>.00001)x=normalize(v.xy);
    }
    vec2 y=vec2(-x.y,x.x);
    vec2 offset=position.x*x*origin.w+position.y*y*shape.x;
    p.xy+=offset;
    // Project the screen-facing wisp back onto world up. Fade its lower
    // fringe before the depth buffer clips it against the stone.
    clearance=origin.y-pavingY+dot(offset,viewMatrix[1].xy);
    gl_Position=projectionMatrix*p;
    tint=dye;
    tint.a*=smoothstep(.58,1.73,-p.z);
    tint.a*=shape.w>.5?waveSpray:waveMist;
    xy=position.xy;
    phase=shape.z;
    kind=shape.w;
  }
`
const frag=`
  varying vec4 tint;
  varying vec2 xy;
  varying float phase,kind,clearance;
  vec3 hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    p3+=dot(p3,p3.yxz+33.33);
    return fract((p3.xxy+p3.yzz)*p3.zyx);
  }
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec3 a=hash(i),b=hash(i+vec2(1.,0.));
    return mix(mix(a.x,b.x,f.x),mix(hash(i+vec2(0.,1.)).x,hash(i+vec2(1.)).x,f.x),f.y);
  }
  void main(){
    float a;
    vec3 c=tint.rgb;
    if(kind>1.5){
      float t=smoothstep(-1.,.83,xy.x);
      a=t*(1.-smoothstep(.07,.71,abs(xy.y)))*
        (1.-smoothstep(.77,1.,xy.x));
      c*=.74+1.28*t;
    }else if(kind>.5){
      float w=max(abs(xy.y+.24*xy.x)+abs(xy.x)*.41,abs(xy.x)-.17*xy.y);
      a=1.-smoothstep(.569,.791,w);
      float face=step(.042,xy.y+.16*xy.x);
      c*=.52+face*.88+.57*smoothstep(.51,.71,w);
    }else{
      vec2 q=xy;
      vec2 drift=vec2(phase*.17,-phase*.14);
      float n=noise(3.5*q+drift);
      float m=noise(8.7*q-drift+2.6*n);
      float d=dot(q,q)+.28*n+.103*m;
      a=1.-smoothstep(.08,.94,d);
      a*=.23+.78*n+.73*m;
      a*=smoothstep(.024,.127+.057*n,clearance);
      c*=.68+.49*smoothstep(-.5,.42,q.y)+.24*m;
    }
    gl_FragColor=vec4(c,min(1.,tint.a*a));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Deterministic points of disturbance. Initial directions are jittered
// inside each band so adjacent wisps never start together as a hard line.
const deposits=(()=>{
  const r=seed(612197),out=[]
  for(let d=0;d<20;d+=.293){
    const n=3+Math.ceil(5.91*Math.min(d,11)),turn=r()*TAU
    for(let i=0;i<n;i++){
      const a=turn+(i+r()*.94)*TAU/n
      const patch=.23+.77*curve(.43+.42*Math.sin(a*6+.47*d)+.36*Math.cos(4*a-d))
      out.push({d:d+.293*r(),x:Math.cos(a),z:Math.sin(a),
        life:.178+.429*r(),speed:.176+.936*r(),height:.055+.43*r(),
        size:.109+.341*r(),phase:r()*TAU,drift:r()-.5,
        gain:(.041+.181*r())*patch,grit:r()>.263})
    }
  }
  return out.sort((a,b)=>a.d-b.d)
})()
const impact=(()=>{
  const r=seed(19481),out=[]
  for(let j=0;j<164;j++){
    const a=TAU*r(),scale=.49+r()
    out.push({j,x:Math.cos(a),z:Math.sin(a),phase:r()*TAU,spin:(r()-.5)*24,
      life:.264+.437*r(),speed:1.37+4.65*r(),up:.73+4.23*r(),
      offset:.034+.156*r(),delay:.078*r()**2,scale,skew:r()-.5})
  }
  return out
})()
// Rain caught on the Bell's lower cap shears off in small fans. Droplets
// in a fan leave together and separate with drag as the cap hits stone.
const drops=(()=>{
  const rand=seed(41215),out=[]
  for(let i=0;i<21;i++){
    const angle=(rand()-.5)*2.75+(i%2?Math.PI:0)
    const delay=.055*rand(),speed=.82+2.47*rand(),lift=1.58+3.48*rand()
    const count=4+Math.floor(rand()*7)
    for(let j=0;j<count;j++){
      const a=angle+.278*(rand()-.5),lead=1-j/count
      out.push({x:Math.cos(a),z:Math.sin(a),delay:delay+.016*rand(),
        speed:speed*(.54+.5*lead+.13*rand()),lift:lift*(.56+.43*lead+.14*rand()),
        width:.007+.009*rand(),shine:.32+.29*rand()})
    }
  }
  return out
})()
const slate=new T.Color(0x33333f),stone=new T.Color(0x666168),water=new T.Color(0xecf6ff)
const iron=new T.Color(0x807c81),silver=new T.Color(0xb3cadd)

export class PressureSpray{
  constructor(parent,max=1650){
    this.count=0;this.max=max
    const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
    for(const name of ['origin','shape','dye','momentum']){
      const a=this[name]=new T.InstancedBufferAttribute(new Float32Array(max*4),4)
      a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a)
    }
    const uniforms={waveMist:effectDial('waveMist'),waveSpray:effectDial('waveSpray'),pavingY:{value:0}}
    const mat=new T.ShaderMaterial({vertexShader:vert,fragmentShader:frag,uniforms,
      transparent:true,depthWrite:false,depthTest:true,blending:T.NormalBlending})
    const mesh=this.mesh=new T.Mesh(g,mat)
    mesh.name='Wake · lifted spray and grit'
    mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=4
    parent.add(mesh)
  }
  add(x,y,z,width,height,angle,turn,kind,color,alpha,dx=0,dy=0,dz=0){
    if(alpha<.003||this.count>=this.max)return
    const i=this.count++
    this.origin.setXYZW(i,x,y,z,width)
    this.shape.setXYZW(i,height,angle,turn,kind)
    this.dye.setXYZW(i,color.r,color.g,color.b,alpha)
    this.momentum.setXYZW(i,dx,dy,dz,0)
  }
  impact(w,base,isIron,kick=1,age=(w.r-.12)/w.v){
    // Hammer chips tumble, spear spray shears into thin streaks. The same
    // velocity that lifts each droplet also sets its projected direction.
    this.mesh.material.uniforms.pavingY.value=base
    if(age>.77*Math.max(1,effectsLook.waveLife))return
    const wet=w.kick!=null
    if(wet&&age<.65)this.splash(w,base,age)
    for(const a of impact){
      if(a.j>=impact.length*kick)break
      const t=age+.019-a.delay
      if(t<0)continue
      const cloud=isIron?a.j%4===0:a.j%8===0
      const u=t/(cloud?a.life*effectsLook.waveLife:a.life)
      if(u>=1)continue
      const fade=curve((1-u)*3.9)
      const drag=Math.exp(-t*2.31)
      const radial=a.offset+a.speed*(1-drag)/2.31*kick
      const x=w.x+a.x*radial,z=w.z+a.z*radial
      if(cloud){
        const rise=1-(1-u)**3
        const width=(isIron?.166:.081)*(1.16+rise*2.74)*a.scale*kick
        const y=base+.042+rise*a.up*(isIron?.123:.085)*kick
        this.add(x,y,z,width,width*.68,a.skew*.62,a.phase+t*5,0,isIron&&!wet?iron:silver,
          (wet?.087:isIron?.29:.384)*fade*curve(t/.045)*a.scale)
        continue
      }
      const y=a.up*t*kick-9.84*t*t
      if(y<0)continue
      const grit=isIron&&(wet?a.j%7===2:a.j%5!==0)
      if(grit){
        const size=a.scale*(a.j%5?.036:.072)
        this.add(x,base+y+.023,z,size,size*.76,a.phase+t*a.spin,a.phase,1,
          a.j%3?slate:stone,.98*fade)
      }else{
        const dy=a.up*kick-19.68*t,v=a.speed*drag*kick
        const size=a.scale*.0153
        this.add(x,base+y+.017,z,size+.0184*Math.hypot(v,dy),size,a.phase,a.phase,2,
          a.j%4?silver:water,(.63+.22*a.scale)*fade,a.x*v,dy,a.z*v)
      }
    }
  }
  splash(w,base,age){
    const {cos,sin,kick}=w
    for(const d of drops){
      const t=age+.048-d.delay
      if(t<=0)continue
      const speed=d.speed*kick,up=d.lift*kick
      const y=up*t-8.93*t*t
      if(y<=0)continue
      const drag=Math.exp(-1.49*t),v=speed*drag,vy=up-17.86*t
      const offset=.123+speed*(1-drag)/1.49
      const x=d.x*cos-d.z*sin,z=d.x*sin+d.z*cos
      const alpha=d.shine*curve(y/.057)*curve((.529-t)/.329)*kick
      const span=d.width+(.008+.011*drag)*Math.hypot(v,vy)
      this.add(w.x+x*offset,base+.013+y,w.z+z*offset,span,d.width,0,0,2,
        d.shine>.538?water:silver,alpha,x*v,vy,z*v)
    }
  }
  draw(s,w,isIron){
    this.impact(w,s.y,isIron)
    const c=Math.cos(s.yaw),d=Math.sin(s.yaw)
    for(const a of deposits){
      if(a.d>w.r)break
      const t=(w.r-a.d)/w.v
      const life=a.life*effectsLook.waveLife
      if(t>=life&&(!a.grit||t>=a.life))continue
      const u=clamp(t/a.life)
      const radial=a.d+w.v*a.speed*(1-Math.exp(-2.54*t))/2.54
      const across=a.drift*(.21+.67*u)
      const x=w.x+a.x*radial+a.z*across
      const z=w.z+a.z*radial-a.x*across
      const side=Math.abs((x-s.x)*c+(z-s.z)*d)
      const forward=(x-s.x)*d-(z-s.z)*c
      const edge=Math.min(s.w*.49-side,forward,s.l-forward)
      if(edge<0)continue
      const envelope=curve(edge/.49)*curve((20-w.r)/2.7)
      const strength=envelope*curve(u/.09)*curve((.97-u)/.63)
      // Grit marks the arrival of the moving front. A longer mist setting
      // changes only how long the disturbed moisture stays aloft behind it.
      const m=clamp(t/life)
      const mist=envelope*curve(m/.09)*curve((.97-m)/.63)
      if(mist>=.009){
        const y=s.y+.057+a.height*(m*(1-m)*4)*.776+.16*m
        const width=a.size*(.72+1.26*m)
        const spin=a.drift*(.18+1.14*m)
        this.add(x,y,z,width,width*.485,spin,a.phase+t*7,0,
          isIron?iron:silver,mist*a.gain)
      }
      if(a.grit&&strength>=.009){
        const q=u*(1-u)*4
        const wet=a.speed>.734
        const size=wet?.016:.034
        const lift=q*(.016+a.height*(wet?1.42:.9))
        const velocity=w.v*a.speed*Math.exp(-2.54*t)
        this.add(x+a.z*.04,s.y+.039+lift,z-a.x*.04,wet?size+velocity*.005:size,size*.76,
          a.phase+u*6.7,a.phase,wet?2:1,wet?water:slate,.91*strength,
          a.x*velocity,3.02*(1.-2.*u),a.z*velocity)
      }
    }
  }
  flush(){
    this.mesh.visible=this.count>0
    this.mesh.geometry.instanceCount=this.count
    if(this.count)for(const a of [this.origin,this.shape,this.dye,this.momentum]){
      a.clearUpdateRanges();a.addUpdateRange(0,this.count*4);a.needsUpdate=true
    }
    this.count=0
  }
}
