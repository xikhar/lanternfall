// Shared geometry for the duel effects. Positions are in world space. All batches
// are allocated once and reused for the entire run, including checkpoint retries.
import * as T from 'three'
import { clamp, curve, PI, mix } from './route.js'
import { PARRY_TIME, track } from './choreography.js'
import { bodyContact } from './contact.js'
import { moveRoot } from './strikes.js'
import { effectDial, effectsLook } from './tune/effects.js'

const output=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
const basicVertex=`
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`
const dynamic=(n,dim,instanced=false)=>{
  const attr=instanced ? T.InstancedBufferAttribute : T.BufferAttribute
  return new attr(new Float32Array(n*dim),dim).setUsage(T.DynamicDrawUsage)
}
function surface(parent,name,geo,uniforms,vertexShader,fragmentShader,additive=true,order=5) {
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,
    side:T.DoubleSide,depthWrite:false,depthTest:true,transparent:true,
    blending:additive?T.AdditiveBlending:T.NormalBlending,forceSinglePass:true
  })
  const mesh=new T.Mesh(geo,material)
  mesh.name=name
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.renderOrder=order
  parent.add(mesh)
  return mesh
}
const stampVS=`
  uniform float sparkLight,sparkLength,glint;
  attribute vec3 center;
  attribute vec4 shape, rgba;
  attribute vec3 heading;
  varying vec2 p;
  varying vec4 tint;
  varying float kind;
  void main(){
    vec4 mv=modelViewMatrix*vec4(center,1.);
    kind=shape.w;
    vec2 along=vec2(cos(shape.z),sin(shape.z));
    float extent=shape.x;
    if(shape.w>1.5){
      vec3 v=mat3(viewMatrix)*heading;
      along=normalize(v.xy+vec2(.00001));
      // A spark flying towards the eye reads as a dot. Retain a tiny minimum
      // length so it doesn't flicker as the chase camera rotates through it.
      extent*=.12+.88*length(v.xy)/max(.0001,length(v));
      extent*=sparkLength;
    }
    vec2 side=vec2(-along.y,along.x);
    mv.xy+=along*extent*position.x+side*shape.y*position.y;
    // Small depth bias for the glint on the steel surface.
    mv.z+=min(max(.0,-mv.z*.12),.035);
    gl_Position=projectionMatrix*mv;
    p=position.xy;
    tint=rgba;
    tint.a*=kind>1.5?sparkLight:glint;
  }
`
const stampFS=`
  varying vec2 p;
  varying vec4 tint;
  varying float kind;
  void main(){
    vec2 h=abs(p);
    float d=dot(h,h),a=0.,white=0.;
    if(kind>1.5){
      // A covered MSAA sample may have its pixel centre just outside the
      // triangle. Keep sqrt in range so one spark never poisons HDR bloom.
      float t=clamp(p.x*.5+.5,0.,1.);
      // A hot moving tip, cooling filament and a faint, wider corona. The
      // distance derivative keeps the core legible on subpixel streaks.
      float end=1.-smoothstep(.89,1.,t);
      float hot=smoothstep(.0,.75,t)*end;
      float aa=clamp(.29*fwidth(p.y),.09,.41);
      float core=1.-smoothstep(.0,aa+.135*t,h.y);
      float haze=exp2(-5.8*h.y*h.y);
      a=(core*(.76+.24*t)+haze*.27)*sqrt(t)*end;
      white=core*hot*.26;
    }else{
      a=exp2(-7.*d)*.34+exp2(-44.*d)*.47+exp2(-172.*d);
      if(kind>.5){
        float x=exp2(-41.*h.y)*max(0.,1.-h.x);
        float y=exp2(-61.*h.x)*max(0.,1.-h.y);
        float diag=exp2(-48.*abs(h.x-h.y))*exp2(-10.*d);
        a+=.61*(x*x+y*y)+.44*diag;
        white=min(1.,a*a*.67);
      }
      a*=1.-smoothstep(.56,1.,d);
    }
    gl_FragColor=vec4(mix(tint.rgb,vec3(1.),white),tint.a*a);
    ${output}
  }
`
export class LightStrokes {
  constructor(parent,n=272,glint=null){
    this.max=n
    const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
    g.setAttribute('center',this.center=dynamic(n,3,true))
    g.setAttribute('shape',this.shape=dynamic(n,4,true))
    g.setAttribute('rgba',this.rgba=dynamic(n,4,true))
    g.setAttribute('heading',this.heading=dynamic(n,3,true))
    const uniforms={sparkLight:effectDial('sparkLight'),sparkLength:effectDial('sparkLength'),
      glint:glint?effectDial(glint):{value:1}}
    this.mesh=surface(parent,'Glints and deflections',g,uniforms,stampVS,stampFS,true,8)
    this.count=0
  }
  add(p,c,alpha,width,height=width,theta=0,vel=null,kind=1){
    if(this.count>=this.max||alpha<=.001)return
    const i=this.count++
    this.center.setXYZ(i,p.x,p.y,p.z)
    this.shape.setXYZW(i,width,height,theta,vel?2:kind)
    this.rgba.setXYZW(i,c.r,c.g,c.b,alpha)
    if(vel)this.heading.setXYZ(i,vel.x,vel.y,vel.z)
  }
  flush(){
    this.mesh.visible=this.count>0
    this.mesh.geometry.instanceCount=this.count
    if(this.count>0){
      this.center.needsUpdate=this.shape.needsUpdate=this.rgba.needsUpdate=this.heading.needsUpdate=true
    }
    this.count=0
  }
}

// Separate curved wings, a fold down the midrib and a notch in the broad edge.
// Flipping the petal therefore changes its projected shape even at close range.
export function petalGeometry(){
  let pos=[],uv=[],faces=[]
  const width=[.015,.26,.36,.39,.31,.11]
  for(let i=0;i<width.length;i++){
    const t=i/(width.length-1)
    for(let j=0;j<5;j++){
      let s=j/2-1
      let notch=i===width.length-1?(j===2?-.105:.047*(1-s*s)):0
      pos.push(s*width[i]+.076*t*t,t-.5+notch,.129*s*s-.174*t*t+.042*s*t)
      uv.push(s,t)
      if(i&&j){
        let k=i*5+j
        faces.push(k-6,k-5,k,k-6,k,k-1)
      }
    }
  }
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(faces)
  return geo
}
const petalVS=`
  uniform float petalSize;
  attribute vec4 origin, quat, dye;
  varying vec2 st;
  varying vec4 tint;
  vec3 spin(vec3 a){return a+2.*cross(quat.xyz,cross(quat.xyz,a)+a*quat.w);}
  void main(){
    vec3 P=spin(position)*(origin.w*petalSize)+origin.xyz;
    float facing=abs(dot(spin(vec3(0.,0.,1.)),normalize(cameraPosition-P)));
    st=uv;
    vec4 view=modelViewMatrix*vec4(P,1.);
    tint=dye*vec4(vec3(.68+.49*facing),smoothstep(.38,1.17,-view.z));
    gl_Position=projectionMatrix*view;
  }
`
const petalFS=`
  varying vec2 st;
  varying vec4 tint;
  void main(){
    float vein=exp(-abs(st.x)*11.)*(1.-st.y);
    vec3 color=mix(tint.rgb*vec3(.72,.28,.41),tint.rgb,smoothstep(.03,.94,st.y));
    color+=vec3(.18,.1,.08)*vein+vec3(.34,.22,.17)*pow(abs(st.x),3.);
    gl_FragColor=vec4(color,tint.a);
    ${output}
  }
`
export class PetalCloud {
  constructor(parent,n=896){
    this.max=n
    const g=petalGeometry()
    this.q=new T.Quaternion()
    this.rot=new T.Euler()
    g.setAttribute('origin',this.pos=dynamic(n,4,true))
    g.setAttribute('quat',this.quat=dynamic(n,4,true))
    g.setAttribute('dye',this.tint=dynamic(n,4,true))
    this.mesh=surface(parent,'Blossom petals',g,{petalSize:effectDial('petalSize')},petalVS,petalFS,false,6)
    this.count=0
  }
  add(x,y,z,size,rx,ry,rz,c,a){
    if(this.count>=this.max||a<.004)return
    const i=this.count++
    const q=this.q.setFromEuler(this.rot.set(rx,ry,rz,'YXZ'))
    this.pos.setXYZW(i,x,y,z,size)
    this.quat.setXYZW(i,q.x,q.y,q.z,q.w)
    this.tint.setXYZW(i,c.r,c.g,c.b,a)
  }
  flush(){
    this.mesh.visible=this.count>0
    this.mesh.geometry.instanceCount=this.count
    if(this.count>0)this.pos.needsUpdate=this.tint.needsUpdate=this.quat.needsUpdate=true
    this.count=0
  }
}


// Multiple loose threads, travelling ripples and cut marks share one buffer.
// Widen the strokes normal to their projected path, keeping a metre of width
// fixed in world space even as the camera swings past the edge of a cut.
const silkVS=`
  uniform float bladeLight;
  attribute vec4 tangentWidth,dye;
  varying vec2 st;
  varying vec4 tint;
  void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    vec3 tangent=mat3(modelViewMatrix)*tangentWidth.xyz;
    vec2 dir=tangent.xy-tangent.z*p.xy/min(-.01,p.z);
    vec2 normal=vec2(-dir.y,dir.x)*inversesqrt(max(1.e-9,dot(dir,dir)));
    st=uv;
    tint=dye;
    tint.a*=bladeLight;
    p.xy+=normal*uv.y*tangentWidth.w;
    gl_Position=projectionMatrix*p;
  }
`
const silkFS=`
  varying vec2 st;
  varying vec4 tint;
  void main(){
    float point=max(0.,1.-abs(2.*st.x-1.));
    float v=abs(st.y);
    float aa=clamp(.33*fwidth(st.y),.035,.4);
    float hot=1.-smoothstep(.011,.09+aa,v);
    float wick=hot*.74+.52*exp2(-21.*v*v);
    float body=.24*exp2(-5.1*v*v);
    float alpha=tint.a*(body+wick)*sqrt(point);
    gl_FragColor=vec4(mix(tint.rgb,vec3(1.),hot*.38),alpha);
    ${output}
  }
`
export class StrokeBatch {
  constructor(parent,pairs=960){
    const g=new T.BufferGeometry()
    g.setAttribute('position',this.position=dynamic(pairs*2,3))
    g.setAttribute('uv',this.uv=dynamic(pairs*2,2))
    g.setAttribute('tangentWidth',this.tangent=dynamic(pairs*2,4))
    g.setAttribute('dye',this.tint=dynamic(pairs*2,4))
    this.index=new T.BufferAttribute(new Uint16Array(pairs*6),1).setUsage(T.DynamicDrawUsage)
    g.setIndex(this.index)
    this.mesh=surface(parent,'Slipstreams and impacts',g,{bladeLight:effectDial('bladeLight')},silkVS,silkFS,true,7)
    this.clear()
  }
  clear(){
    this.head=this.tri=0
    this.mesh.visible=false
  }
  begin(points,width,ink,alpha){
    if(alpha<.005||points<2||this.head+2*points>this.position.count)return false
    this.start=this.head
    this.width=width
    this.ink=ink
    this.strength=alpha
    this.limit=points-1
    return true
  }
  point(x,y,z){
    const {position,uv,tangent,tint,start,ink,width,strength,head:i}=this
    const j=(i-start)/2
    const t=j/this.limit
    const w=width*(.23+3.08*t*(1-t))
    position.setXYZ(i,x,y,z);position.setXYZ(i+1,x,y,z)
    uv.setXY(i,t,-1);uv.setXY(i+1,t,1)
    tint.setXYZW(i,ink.r,ink.g,ink.b,strength)
    tint.setXYZW(i+1,ink.r,ink.g,ink.b,strength)
    tangent.setXYZW(i,0,0,0,w);tangent.setXYZW(i+1,0,0,0,w)
    if(j){
      const h=Math.max(start,i-4),p=position.array
      const dx=x-p[h*3],dy=y-p[h*3+1],dz=z-p[h*3+2]
      tangent.setXYZ(i-2,dx,dy,dz);tangent.setXYZ(i-1,dx,dy,dz)
      if(j===this.limit){
        tangent.setXYZ(i,dx,dy,dz);tangent.setXYZ(i+1,dx,dy,dz)
      }
      const a=this.index.array,k=this.tri
      a[k]=i-2;a[k+1]=i-1;a[k+2]=i+1
      a[k+3]=i-2;a[k+4]=i+1;a[k+5]=i
      this.tri+=6
    }
    this.head+=2
  }
  flush(){
    this.mesh.visible=this.tri>0
    if(this.tri){
      this.mesh.geometry.setDrawRange(0,this.tri)
      for(const attr of [this.position,this.uv,this.tint,this.tangent,this.index]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,attr===this.index?this.tri:this.head*attr.itemSize)
        attr.needsUpdate=true
      }
    }
    this.head=this.tri=0
  }
}

const bladeFS=`
  uniform vec3 ink;
  uniform float gain,seed,tight,wake,bladeLight;
  varying vec2 st;
  void main(){
    float t=st.x,a=clamp(st.y,0.,1.);
    float filaments=1.-smoothstep(.009,.052,fwidth(t));
    float fil=118.*t+1.94*a+.7*sin(5.*a+seed)+.46*sin(t*31.+seed);
    float grain=(.66*sin(fil)+.34*sin(fil*.621+.88*sin(19.*t-3.*a)))*filaments;
    float split=sin(8.*a+seed)*a*.031;
    float feather=pow(1.-a,1.04)*smoothstep(.0,.32,t)*(1.-smoothstep(.963,1.,t));
    float core=1.-smoothstep(.0,.013+min(.019,fwidth(t)*.37),abs(t-.908-split*.2));
    float edge=.45*exp2(-33.*abs(t-.90))+.212*exp2(-77.*abs(t-.79-split));
    float mist=.25*exp2(-4.2*abs(t-.83))*(.81+.19*grain);
    float streak=.139*pow(max(0.,.5+.5*grain),6.)*smoothstep(.21,.65,t);
    // Let the forward edge collapse to a single point on the steel. In
    // profile the broad part of a descending cut can cross a face.
    float point=smoothstep(.0,.145,a+.166*exp2(-34.*abs(t-.908)));
    float body=(mist+edge+streak)*(1.-.38*tight);
    // A turn pulls a translucent sheet behind the leading edge. Break up
    // the interior with long fine streaks that separate as the wake ages.
    if(wake>0.){
      float flow=fil+.52*sin(37.*t+11.*a)+2.15*sin(11.*t+2.3*a);
      float breakup=.5+.5*sin(43.*t+15.*a+seed)*sin(113.*t-11.*a);
      float threads=smoothstep(.37,.96,sin(flow)*.63+.37*sin(flow*1.88+sin(a*8.)));
      float roll=exp2(-3.4*abs(t-.782))*(.83+.176*grain);
      body=body*.64+roll*.274+threads*.29*breakup*filaments;
      core*=.65;
      point*=smoothstep(.0,.28,a+.31*exp2(-25.*abs(t-.908)));
    }
    // In the paired close-ups steel leaves a soft reflection. Keep most
    // of its light near the point and let thinner threads break away.
    if(wake<0.){
      float vein=sin(fil*.74+1.43*sin(17.*t+7.*a)+sin(37.*t-5.*a));
      float brush=exp2(-5.3*abs(t-.82))*(.85+.15*grain);
      float fibre=smoothstep(.63,1.,vein)*filaments*(.59+.41*sin(71.*t+12.*a));
      body=brush*.195+fibre*.086+.205*exp2(-43.*abs(t-.903));
      core*=.391;
      point*=smoothstep(0.,.29,a+.28*exp2(-27.*abs(t-.908)));
    }
    // A released petal stroke has a narrow hot centre and translucent
    // threads. Its two ends fray as the pressure leaves the blade.
    if(wake< -1.){
      float v=t-.5, r=abs(v);
      float fibre=.5+.5*sin(fil+2.1*sin(seed+19.*a)+.67*cos(t*33.));
      core=1.-smoothstep(.0,.019+min(.045,.46*fwidth(v)),r);
      edge=exp2(-29.*r);
      body=edge*.57+.14*exp2(-8.*r)+.18*exp2(-6.4*r)*filaments*pow(fibre,5.);
      feather=(1.-smoothstep(.025,1.,a))*(1.-smoothstep(.33,.5,r));
      // The charge tears two ribbons away from one rising edge. Keep a
      // bright lip on each cut and pull a softer, ragged veil inside it.
      if(wake< -2.){
        float mist=1.-smoothstep(.0,.79,-wake-3.);
        float tail=smoothstep(-.023,.044,-v);
        float fork=abs(v+.12+.147*a-.043*sin(4.7*a+seed));
        float flare=exp2(-6.*r)*(.74+.26*grain);
        core=1.-smoothstep(.0,.013+min(.036,.44*fwidth(v)),r);
        edge=exp2(-40.*r);
        body=(.28+.19*mist)*edge+.083*flare+tail*(.176*flare*mist+
          .33*exp2(-54.*fork)*(.52+.41*mist)+.087*filaments*pow(fibre,5.)*mist);
        feather=(1.-smoothstep(.67,1.,a))*(1.-smoothstep(.31,.5,r));
      }
    }
    float alpha=feather*(body+core*.95)*mix(1.,point,tight)*gain;
    gl_FragColor=vec4(mix(ink,vec3(1.),core*.55+edge*.14),alpha*bladeLight);
    ${output}
  }
`
const vertexCount=124
function ribbon(parent,name,capacity=vertexCount){
  const g=new T.BufferGeometry(),idx=[]
  g.setAttribute('position',dynamic(2*capacity,3))
  g.setAttribute('uv',dynamic(2*capacity,2))
  for(let j=0;j<2*capacity-2;j+=2)idx.push(j,j+1,j+3,j,j+3,j+2)
  g.setIndex(idx)
  const u={ink:{value:new T.Color()},gain:{value:1},seed:{value:0},
    tight:{value:0},wake:{value:0},bladeLight:effectDial('bladeLight')}
  return surface(parent,name,g,u,basicVertex,bladeFS,true,7)
}
const vec=()=>new T.Vector3()
// Hermite segments with chord-weighted tangents, so a held pose cannot
// overshoot its neighbour during hit-stop. Interpolate the socket and the
// blade orientation separately, then restore the measured edge length.
function interpolate(out,prev,a,b,next,t,left,right){
  const blend=t*t*(3-2*t)
  const l=t*(1-t)*(1-t)*left,r=t*t*(t-1)*right
  return out.copy(a).multiplyScalar(1-blend-r).addScaledVector(b,blend+l)
    .addScaledVector(prev,-l).addScaledVector(next,r)
}
function chord(a,b){
  return Math.max(.0001,a.h.distanceTo(b.h)+a.d.distanceTo(b.d))
}
export class SwordTrail {
  constructor(parent,name,history=40,capacity=vertexCount){
    this.capacity=capacity
    this.mesh=ribbon(parent,name,capacity)
    this.samples=Array.from({length:history},()=>({h:vec(),d:vec(),stamp:0,range:0}))
    this.axis=vec()
    this.dir=vec()
    this.origin=vec()
    this.first=0
    this.span=.12
    this.clear()
  }
  clear(){
    this.carry=0;this.length=0;this.saved=0;this.clip=null;this.mesh.visible=false
  }
  // Sample the already smoothed strip along its arc. Petals and the thin
  // outer filaments stay on the same edge as the blade, even as it tilts.
  edge(out,t,offset=.91){
    if(!this.mesh.visible)return false
    const count=this.mesh.geometry.drawRange.count/6
    const pos=this.mesh.geometry.attributes.position.array
    const phase=clamp(t)*count,index=Math.min(count-1,Math.floor(phase))
    const i=index*6,q=phase-index,l=(1-q)*(1-offset),r=(1-q)*offset
    const m=q*(1-offset),n=q*offset
    out.set(
      pos[i]*l+pos[i+3]*r+pos[i+6]*m+pos[i+9]*n,
      pos[i+1]*l+pos[i+4]*r+pos[i+7]*m+pos[i+10]*n,
      pos[i+2]*l+pos[i+5]*r+pos[i+8]*m+pos[i+11]*n)
    return true
  }
  record(hilt,tip,time){
    const top=this.samples[this.first]
    if(!this.length||time-top.stamp>.0025){
      this.first=(this.first+this.samples.length-1)%this.samples.length
      this.length=Math.min(this.samples.length,this.length+1)
      this.saved=Math.min(this.samples.length,this.saved+1)
    }
    const a=this.samples[this.first]
    a.h.copy(hilt)
    a.d.subVectors(tip,hilt)
    a.range=a.d.length()
    a.d.normalize()
    a.stamp=time
  }
  // A wide wake keeps moving as the wrist corrects the blade angle. Smooth
  // only the trail behind the tip. Its two current endpoints stay on steel.
  smoothWake(position,n){
    const data=position.array
    this.work??=new Float32Array(data.length)
    this.work.set(data)
    const span=Math.max(1,Math.round((n-1)*.105))
    for(let i=1;i<n-1;i++){
      const step=6*Math.min(i,n-i-1,span)
      const h=6*Math.max(1,Math.floor(step/12))
      for(let j=i*6;j<i*6+6;j++){
        data[j]=this.work[j]*.31+.178*(this.work[j-step]+this.work[j+step])+
          .167*(this.work[j-h]+this.work[j+h])
      }
    }
  }
  draw(hilt,tip,time,clip,ink,power,span,width=1,taper=.56,wake=false){
    if(!this.preview&&clip!=null&&tip&&hilt){
      // The start and end of the working edge come from the visible weapon,
      // not its grip. This leaves the spear shaft dark and tracks both sickles.
      if(this.clip!==clip){this.carry=0;this.length=this.saved=0;this.clip=clip}
      this.record(hilt,tip,time)
      this.baseSpan=span;this.baseWidth=width
      const u=this.mesh.material.uniforms
      u.ink.value.copy(ink)
      u.gain.value=power
      u.tight.value=taper
      u.wake.value=wake===-1?-1:wake?1:0
      u.seed.value=time*2
    }
    if(this.preview)this.length=this.saved
    this.span=(this.baseSpan||.12)*effectsLook.bladeLife
    this.width=(this.baseWidth||1)*effectsLook.bladeWidth
    const samples=this.samples
    while(this.length&&time-samples[(this.first+this.length-1)%samples.length].stamp>this.span)this.length--
    if(this.length<2){this.mesh.visible=false;return}
    const geometry=this.mesh.geometry
    const {position,uv}=geometry.attributes
    let num=0
    for(let j=0;j<this.length-1;j++){
      const a=samples[(this.first+j)%samples.length]
      const b=samples[(this.first+j+1)%samples.length]
      const prev=j?samples[(this.first+j-1)%samples.length]:a
      const next=j+2<this.length?samples[(this.first+j+2)%samples.length]:b
      const distance=chord(a,b)
      const left=distance/(distance+chord(prev,a)),right=distance/(distance+chord(b,next))
      const angle=Math.acos(clamp(a.d.dot(b.d),-1,1))
      // Always reserve the remaining poses and the tapered last point.
      // This matters when a fast turn spans many low-rate screen draws.
      const room=this.capacity-num-(this.length-j-1)
      const segments=Math.min(18,room,Math.max(1,Math.ceil(distance/.105)))
      if(angle>2)this.axis.crossVectors(a.d,b.d).normalize()
      for(let i=0;i<segments+(j===this.length-2?1:0);i++){
        const t=i/segments
        const dir=angle>2?this.dir.copy(a.d).applyAxisAngle(this.axis,t*angle):
          interpolate(this.dir,prev.d,a.d,b.d,next.d,t,left,right).normalize()
        const age=Math.max(clamp((time-mix(a.stamp,b.stamp,t))/this.span),
          curve(((j+t)/(this.length-1)-.62)/.38))
        const {x,y,z}=interpolate(this.origin,prev.h,a.h,b.h,next.h,t,left,right)
        const range=mix(a.range,b.range,t)
        const width=range*this.width
        const inner=range-width*(.88-.58*age*age),outer=range+width*(.095-.091*age)
        position.setXYZ(num*2,x+dir.x*inner,y+dir.y*inner,z+dir.z*inner)
        position.setXYZ(num*2+1,x+dir.x*outer,y+dir.y*outer,z+dir.z*outer)
        uv.setXY(num*2,0,age)
        uv.setXY(num*2+1,1,age)
        num++
      }
    }
    if(this.mesh.material.uniforms.wake.value)this.smoothWake(position,num)
    geometry.setDrawRange(0,(num-1)*6)
    position.needsUpdate=uv.needsUpdate=true
    this.mesh.visible=num>1
  }
}

// The crossed cuts and the horizontal release reuse the same two surfaces.
export class Crescent {
  constructor(parent){
    this.mesh=ribbon(parent,'Blossom crescent')
    this.mesh.material.uniforms.wake.value=-2
  }
  draw(p,face,progress,scale,ink,alpha,tilt,angle=.969){
    const mesh=this.mesh
    mesh.visible=alpha>.015
    if(!mesh.visible)return
    mesh.position.copy(p)
    mesh.rotation.set(0,-face+angle,tilt,'YXZ')
    const u=mesh.material.uniforms
    u.wake.value=-2
    u.ink.value.copy(ink);u.gain.value=alpha;u.seed.value=progress*4
    const g=mesh.geometry,{position,uv}=g.attributes
    const n=vertexCount
    for(let i=0;i<n;i++){
      const t=i/(n-1)
      const x=2*t-1,fall=x*x
      const span=scale*(1.35+.86*progress)
      const width=scale*(.169+.08*progress)*(1-.77*fall)
      const bow=fall*(1-.9*progress)
      for(let k=0;k<2;k++){
        position.setXYZ(i*2+k,span*x,(2*k-1)*width+.26*bow,.94*bow+.047*x)
        uv.setXY(i*2+k,k,Math.abs(x))
      }
    }
    g.setDrawRange(0,(n-1)*6)
    position.needsUpdate=uv.needsUpdate=true
  }
  cross(p,angle,hand,rise,drift,scale,height,ink,gain,tip=null,guide=0){
    const mesh=this.mesh
    mesh.visible=gain>.008
    if(!mesh.visible)return
    mesh.position.copy(p)
    mesh.rotation.set(0,angle,0,'YXZ')
    const u=mesh.material.uniforms
    u.wake.value=-3-drift
    u.ink.value.copy(ink);u.gain.value=gain;u.seed.value=drift*3+hand
    const g=mesh.geometry,{position,uv}=g.attributes
    const n=vertexCount
    // Begin at the two boots, meet a hand-span in front of the keeper,
    // then straighten into two finer, drifting strands as the cut clears.
    const reach=hand*scale*(.829-.103*drift)
    const arc=(hand<0?.686:.447)*scale*(1-.94*drift)
    const top=mix(-1,hand<0?.978:.972+.131*drift,rise)
    const low=-1+.298*drift
    const reachTop=Math.max(.19,top)
    const bow=hand<0?1.103*guide*curve((top-.31)/.669):0
    // The first arc is still being carried by the point of the jian.
    // Bend just its upper portion into the measured tip, preserving the
    // crossing, and release it as the courier folds her sword away.
    let dx=0,dy=0,dz=0
    if(tip&&top>.19&&guide>0){
      const c=Math.cos(angle),s=Math.sin(angle)
      const x=tip.x-p.x,z=tip.z-p.z
      dx=clamp(x*c-z*s-reach*top+arc*top*top,-.92,.92)*guide
      dy=clamp(tip.y-p.y-height*top,-.38,.51)*guide
      dz=clamp(x*s+z*c-.059*top+.21*top*top*hand,-.58,.58)*guide
    }
    for(let i=0;i<n;i++){
      const t=i/(n-1)
      const h=mix(low,top,t)
      const pull=Math.max(0,h)/reachTop,bend=pull*pull
      const x=reach*h-arc*h*h+(dx+bow*(1-pull))*bend
      const y=h*height+dy*bend
      const z=.059*h-.21*h*h*hand+dz*bend
      const deriv=reach-2*arc*h+(2*dx+bow*(2-3*pull))*pull/reachTop
      const slope=deriv/Math.max(.247,height+2*dy*pull/reachTop)
      const taper=Math.abs(2*t-1)
      const width=(hand<0?.313:.189)*(1-.669*drift)*(1-.586*taper**3)/Math.sqrt(1+slope*slope)
      for(let k=0;k<2;k++){
        const offset=hand*width*(2*k-1)
        position.setXYZ(i*2+k,x+offset,y-slope*offset,z)
        uv.setXY(i*2+k,k,taper)
      }
    }
    g.setDrawRange(0,(n-1)*6)
    position.needsUpdate=uv.needsUpdate=true
  }
  edge(out,t){
    const {position}=this.mesh.geometry.attributes
    const f=clamp(t)*(vertexCount-1),i=Math.min(vertexCount-2,Math.floor(f)),j=i*6
    const b=(f-i)*.5,a=.5-b,v=position.array
    out.set((v[j]+v[j+3])*a+(v[j+6]+v[j+9])*b,
      (v[j+1]+v[j+4])*a+(v[j+7]+v[j+10])*b,
      (v[j+2]+v[j+5])*a+(v[j+8]+v[j+11])*b)
    return out.applyQuaternion(this.mesh.quaternion).add(this.mesh.position)
  }
}

// A thrust can reach a raised guard a tenth of a second before the
// nominal centre of its strike. Project the keeper's remaining steps toward
// a stationary guard once per windup, using the collision system's own
// blade samples. Freeze the result so strafing cannot pulse the cue twice.
function guardContact(s,k,p,q,hit){
  const [from,centre,,hand]=hit
  const {pose,duration,stop}=k.attack,info=track[pose]
  if(!info||!p||q>=centre)return centre
  const body={x:k.x,y:k.y,z:k.z,face:k.face,scale:k.scale||1}
  const target={x:p.x,y:s.y,z:p.z}
  const move={pose,duration,stop,age:q*duration,face:k.attack.face??k.face}
  let before=Math.max(q,from)
  const steps=Math.ceil((centre-before)*duration*120)
  for(let i=0;i<=steps;i++){
    const t=Math.min(centre,Math.max(q,from)+i/(120*duration))
    const delta=t*duration-move.age
    move.age=t*duration
    moveRoot(body,move,delta,target)
    if(info.air){
      const [start,end,height]=info.air,u=clamp((t-start)/(end-start))
      body.y=s.y+4*u*(1-u)*height*body.scale
    }
    const contact=bodyContact(body,target,'keeper',pose,t,before,true,hand)
    if(contact)return contact.phase
    before=t
  }
  return centre
}
export class WeaponCue{
  sample(s,k,p){
    const attack=k?.attack
    if(!s||!attack||k.hp<=0)return null
    const {pose,duration,age,delivered}=attack
    const info=track[pose]
    const hits=info?.hits||attack.hits
    const q=age/duration
    if(!hits?.length||!attack.active||!Number.isFinite(q)||!(duration>0))return null
    let strike=0
    while(strike<hits.length-1&&(q>=hits[strike+1][0]||delivered&(1<<strike)))strike++
    const [,contact,end]=hits[strike]
    if(this.windup!==attack||this.strike!==strike){
      this.windup=attack;this.strike=strike;this.beat=null
    }
    if(this.beat==null&&(hits[strike][0]-q)*duration<PARRY_TIME+.072)
      this.beat=guardContact(s,k,p,q,hits[strike])
    const remaining=((this.beat??contact)-q)*duration
    const progress=clamp(q/contact)
    // The blade flashes at .65, about 17 ms inside the live parry window.
    const cue=curve((PARRY_TIME+.044-remaining)/.101)
    const active=q<=end&&!attack.ground&&!(delivered&(1<<strike))
    return {pose,q,hits,strike,progress,cue,active}
  }
}
