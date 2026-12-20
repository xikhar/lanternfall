import * as T from 'three'
import {lineExtent} from './swing.js'
import {angleDelta,clamp,PI,TAU,curve,ringPosition,seed} from './route.js'
import {RELEASE} from './choreography.js'
import {LightStrokes} from './blade-batch.js'
import {effectDial,effectsLook} from './tune/effects.js'

export function haloMap(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  const g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(let [a,p] of [[0,1],[.07,.92],[.17,.48],[.36,.18],[.68,.042],[1,0]])
    g.addColorStop(a,'rgba(255,255,255,'+p+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(canvas)
}

const vec=()=>new T.Vector3()
const points=n=>Array.from({length:n},vec)
const count=84,palmVertices=4
const sun=new T.Color(0xffce62),amber=new T.Color(0xff921c),ivory=new T.Color(0xfff3c4)
const output=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
function glowMesh(name,geometry,vertexShader,fragmentShader,uniforms){
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,depthWrite:false,transparent:true,
    blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name=name;mesh.frustumCulled=false;mesh.renderOrder=7
  return mesh
}

// Widen the thread perpendicular to the local projected tangent. A single
// normal for the whole rope disappears as soon as a loop turns edge-on.
const threadVS=`
  uniform float cableWidth;
  attribute vec3 heading;
  attribute float layer;
  varying vec2 st;
  varying float weight,depthFade;
  void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    vec3 v=mat3(modelViewMatrix)*heading;
    vec2 d=v.xy-v.z*p.xy/min(-.02,p.z);
    vec2 across=vec2(-d.y,d.x)*inversesqrt(max(1.e-10,dot(d,d)));
    float width=mix(.15,.269,smoothstep(1.2,5.,-p.z));
    depthFade=smoothstep(.2,1.1,-p.z);
    // Keep the quad rectangular. Varying its width at each end would
    // make the centre of the filament kink across its diagonal.
    float span=layer<0. ? .61 : 1.;
    p.xy+=across*width*uv.x*cableWidth*span;
    st=uv;
    weight=layer;
    gl_Position=projectionMatrix*p;
  }
`
const threadFS=`
  uniform float cableLight,cableEcho;
  uniform vec3 cableTint;
  varying vec2 st;
  varying float weight,depthFade;
  uniform float energy,fade,age,pulse,echo,loose;
  void main(){
    float d=abs(st.x)/(1.+.37*min(weight,0.));
    float x=clamp(st.y,0.,1.);
    float flash=exp2(-86.*pow(abs(x-pulse),2.));
    float gain=1.+energy*.41+flash*.69;
    float width=.043*gain;
    float aa=clamp(.63*fwidth(st.x),.003,.43);
    float wire=1.-smoothstep(max(0.,width-aa),width+aa,d);
    float wick=exp2(-23.*d/gain);
    float aura=exp2(-6.8*d*d)*(1.-smoothstep(.76,1.,d));
    float striation=.91+.06*sin(82.*x-age*28.)+.03*cos(107.*x+age*47.);
    float tip=1.-smoothstep(.92,1.,x);
    vec3 white=vec3(1.65,1.18,.598)*wire;
    vec3 core=vec3(1.42,.769,.181)*(wick+.161*exp2(-74.*d*d));
    vec3 halo=vec3(.247,.094,.027)*aura;
    vec3 fire=(white+core)*striation+halo;
    float history=mix(1.,echo*cableEcho,step(.5,weight));
    history*=mix(1.,.34,step(1.5,weight));
    float tail=mix(1.,tip*smoothstep(0.,.12,x),step(.5,weight));
    // Extinguish some reflected light beside the core. This copper edge
    // keeps the filament visible against gilded rails and the red canopies.
    float lip=exp2(-279.*pow(abs(d-width-.094),2.));
    float power=fade*depthFade*history*tail*(1.+.76*min(weight,0.));
    // Ease the light on the upper strand as it peels past the courier.
    // The final wisp burns away from the old tow point back to the bend.
    float peel=loose*smoothstep(.154,.218,age)*(1.-smoothstep(.255,.319,age));
    float heat=1.-.42*peel*smoothstep(.37,.57,x);
    float wisp=loose*smoothstep(.211,.263,age)*smoothstep(.812,1.,x);
    // Both loose ends taper as the line falls. An untapered butt
    // reads as a bright clipped chord when it crosses the ship.
    float falling=loose*smoothstep(.181,.284,age);
    float trim=loose*smoothstep(.252,.321,age);
    float ends=smoothstep(0.,.142,x-.244*trim)*smoothstep(.028,.199,1.-x-.073*trim);
    power*=(1.-.927*wisp)*mix(1.,ends,falling);
    gl_FragColor=vec4(fire*(.93+flash*.29)*heat*cableTint*cableLight,
      .397*lip*min(cableLight,1.));
    ${output}
    gl_FragColor*=power;
  }
`
const attribute=n=>new T.BufferAttribute(new Float32Array(((count+1)*6+palmVertices)*n),3).setUsage(T.DynamicDrawUsage)
class Thread {
  constructor(){
    const g=new T.BufferGeometry()
    const uv=[-1,0,1,0,-1,0,1,0],layers=[-1,-1,-.5,-.5],indices=[0,1,2,1,3,2]
    this.pos=attribute(3);this.dir=attribute(3)
    // An independent quad connects the palms. Sharing its last
    // tangent with the long strand would fold it on oblique views.
    for(let j=0;j<3;j++)for(let i=0;i<=count;i++){
      const k=palmVertices+2*(i+j*(count+1))
      uv.push(-1,i/count,1,i/count);layers.push(j,j)
      if(i)indices.push(k-2,k-1,k,k-1,k+1,k)
    }
    g.setAttribute('position',this.pos)
    g.setAttribute('heading',this.dir)
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('layer',new T.Float32BufferAttribute(layers,1))
    g.setIndex(indices)
    const tint=new T.Color()
    this.u={energy:{value:0},age:{value:0},pulse:{value:0},fade:{value:1},echo:{value:0},loose:{value:0},
      cableLight:effectDial('cableLight'),cableEcho:effectDial('cableEcho'),cableWidth:effectDial('cableWidth'),
      cableTint:{get value(){return tint.set(effectsLook.cableTint)}}}
    this.mesh=glowMesh('Tether · glowing silk',g,threadVS,threadFS,this.u)
    Object.assign(this.mesh.material,{
      blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,
      blendDst:T.OneMinusSrcAlphaFactor
    })
    this.history=[points(count+1),points(count+1)]
    this.delta=vec()
  }
  strip(path,layer){
    const {pos,dir,delta}=this
    for(let i=0;i<=count;i++){
      const k=palmVertices+2*(i+layer*(count+1)),p=path[i]
      delta.subVectors(path[Math.min(count,i+1)],path[Math.max(0,i-1)])
      pos.setXYZ(k,p.x,p.y,p.z);pos.setXYZ(k+1,p.x,p.y,p.z)
      dir.setXYZ(k,delta.x,delta.y,delta.z);dir.setXYZ(k+1,delta.x,delta.y,delta.z)
    }
  }
  draw(path,dt,age,energy,pulse,fade,echo,loose,lower){
    const {u,pos,dir,delta}=this
    this.strip(path,0)
    if(lower){
      delta.subVectors(path[0],lower)
      for(let i=0;i<palmVertices;i++){
        const p=i<2?lower:path[0]
        pos.setXYZ(i,p.x,p.y,p.z)
        dir.setXYZ(i,delta.x,delta.y,delta.z)
      }
    }
    // Two short, time-based exposures trail the cast and the loose end.
    // A taut line needs no echo.
    let layers=1
    if(echo>.001){
      for(let i=0;i<2;i++){
        const next=this.history[i],w=dt>0&&this.after?1-Math.exp(-dt*(i?20:42)):1
        for(let j=0;j<=count;j++)next[j].lerp(path[j],w)
        this.strip(next,layers++)
      }
    }
    this.after=layers>1
    const skip=lower?0:6
    this.mesh.geometry.setDrawRange(skip,(1+layers*count)*6-skip)
    const offset=lower?0:palmVertices*3
    for(const a of [pos,dir]){
      a.clearUpdateRanges();a.addUpdateRange(offset,palmVertices*3+layers*(count+1)*6-offset);a.needsUpdate=true
    }
    u.age.value=age;u.fade.value=fade;u.energy.value=energy
    u.pulse.value=pulse;u.echo.value=echo;u.loose.value=loose?1:0
  }
}
function towGlow(){
  const vs=`
    varying vec2 xy;
    void main(){
      xy=position.xy;
      vec4 v=modelViewMatrix*vec4(position,1.);
      v.z+=.118;
      gl_Position=projectionMatrix*v;
    }
  `
  const fs=`
    varying vec2 xy;
    uniform float power,snap,age,knot;
    void main(){
      float d=abs(length(xy)-.881);
      float aa=clamp(fwidth(d)*.59,.01,.164);
      float edge=1.-smoothstep(.016,.044+aa,d);
      float glow=.37*exp2(-9.*d)+.19*exp2(-11.*d*d);
      float a=atan(xy.y,xy.x+.00001);
      float thread=.86+.14*sin(a*2.-age*3.);
      float surge=snap*exp2(-19.*abs(d-.16-.42*(1.-snap)));
      vec3 heat=vec3(1.43,.948,.326)*edge*thread+vec3(1.,.395,.038)*(glow+.56*surge);
      // The strand passes through the centre of the tow eye. A short
      // continuation wraps the upper inside edge of the brass ring.
      float span=smoothstep(-.064,.013,xy.y)*(1.-smoothstep(.79,.88,xy.y));
      float line=exp2(-21.*abs(xy.x-.011*sin(4.*xy.y)));
      vec3 tie=knot*span*line*vec3(1.54,.81,.19);
      gl_FragColor=vec4(heat*power+tie,1.);
      ${output}
    }
  `
  return glowMesh('Tether · tow eye',new T.PlaneGeometry(3.8,3.8),vs,fs,
    {power:{value:0},age:{value:0},snap:{value:0},knot:{value:0}})
}

// Three cubic sections meet with common tangents at the low point and on
// the returning strand. The upper end stays on the moving eye until slack
// has travelled along the rope.
function cubic(p,a,b,c,d,t){
  const k=1-t
  p.copy(a).multiplyScalar(k*k*k)
    .addScaledVector(b,3*t*k*k).addScaledVector(c,3*k*t*t).addScaledVector(d,t*t*t)
}

export class Tether{
  constructor(scene,mats,spill=null){
    this.mats=mats
    this.spill=spill
    this.root=new T.Group()
    this.root.name='Tether'
    this.root.visible=false
    this.aim=towGlow();this.aim.frustumCulled=true
    this.aim.visible=false
    this.thread=new Thread()
    this.light=new LightStrokes(this.root,92,'cableLight')
    this.light.mesh.name='Tether · embers'
    this.root.add(this.thread.mesh)
    scene.add(this.root,this.aim)
    this.points=points(count+1)
    this.knots=points(10)
    this.lower=vec();this.grip=vec();this.tip=vec();this.releaseStart=vec();this.anchor=vec()
    this.right=vec();this.forward=vec()
    this.p=vec();this.v=vec()
    this.last=null
    const r=seed(71731)
    this.glints=Array.from({length:32},(_,j)=>({
      angle:r()*TAU,speed:.73+2.78*r(),offset:r(),
      spin:(r()-.5)*11,hot:.52+.48*r(),ink:j%3?sun:amber
    }))
  }
  // A relay can be pressed in the middle of a flip. Charge the cuff
  // immediately, but only pay out silk as the wrist clears the chest
  // and the forearm turns toward the eye. Leave the spool clock alone.
  prime(hero,f,fresh){
    const {tip,grip,p,v,anchor}=this
    if(f.mode==='tether'){
      this.emitted=lineExtent(f,f.age)
      if(f.leg){
        hero.bone('RHand').getWorldPosition(p)
        const aim=v.subVectors(tip,p).normalize()
        hero.bone('RForearm').getWorldPosition(anchor)
        const point=-anchor.sub(p).normalize().dot(aim)
        hero.bone('Chest').getWorldPosition(anchor)
        const front=Math.min(p.dot(aim),grip.dot(aim))-anchor.dot(aim)
        // A somersault can put the near knee directly in the path of
        // the throw. Measure clearance to the ray from the palm.
        const knee=hero.bone('RShin').getWorldPosition(anchor).sub(grip)
        const space=knee.addScaledVector(aim,-Math.max(0,knee.dot(aim))).length()
        // While curled, reserve room for the moving knee and the loop.
        // As the loop straightens only the knee itself needs clearance.
        const straight=curve((f.age-f.cast+.05)/.035)
        const kneeRoom=(space-.225+.115*straight)/(.192-.041*straight)
        const clearance=Math.min((point-.30)/.48,(front-.15)/.164,kneeRoom)
        // When inverted the last few centimetres open up very fast.
        // Use the whole sweep into alignment to spool out the thread.
        const extent=f.flipping?Math.min(this.emitted,f.age/f.cast):this.emitted
        this.emitted=Math.min(extent,curve(clearance*(f.flipping?.69:1)))
      }
    }else if(fresh)this.emitted=0
    if(this.emitted>=.19)return 0
    // The lantern sits just behind the hand. Pass the light through
    // the palm as the first length uncoils. A tap can cancel mid-cast.
    hero.cuff.getWorldPosition(p)
    const charge=1-curve(this.emitted/.19)
    grip.lerp(p,charge)
    const power=charge*(f.mode==='sail'?1-curve(f.age/.119):.68+.32*curve((f.age-f.fire+.092)/.125))
    this.light.add(grip,sun,power*.61,.143,.112,.31)
    this.light.add(grip,amber,power*.43,.347,.286,0,null,0)
    return power
  }
  cast(f){
    const {points:path,grip,tip,right,forward}=this
    const flight=this.emitted
    const reach=1-(1-flight)**2
    const kick=Math.sin(PI*flight)
    tip.lerpVectors(grip,tip,reach).addScaledVector(right,.38*kick)
    tip.y+=.56*kick
    // The loop tightens on the original clock. A late throw from a
    // tucked flip has little time for a deep sag past the raised knee.
    const draw=curve(lineExtent(f,f.age))
    const slack=f.flipping?.18:1
    const sag=(.11+.59*draw)*(1-curve((draw-.61)/.39))*curve(flight/.12)*slack
    const coil=(.28+.32*kick)*reach*(1-curve((draw-.71)/.29))*slack
    for(let i=0;i<=count;i++){
      const u=i/count,k=Math.sin(u*PI),phase=4.95*u-4.37*draw
      const a=path[i].lerpVectors(grip,tip,u)
      a.addScaledVector(right,k*coil*Math.cos(phase))
        .addScaledVector(forward,k*coil*.44*Math.sin(phase))
      a.y+=k*(.33*coil*Math.sin(phase)-sag)
    }
  }
  tension(f){
    const {points:path,grip,tip,right}=this
    const t=f.age-f.cast
    const wave=.135*Math.exp(-9.1*t)
    const sag=.016+.041*(1-clamp(Math.abs(f.omega)*.84))
    for(let i=0;i<=count;i++){
      const u=i/count,bend=Math.sin(PI*u)
      const pulse=wave*Math.sin(8*u+t*31)
      const a=path[i].lerpVectors(grip,tip,u)
      a.addScaledVector(right,bend*(pulse+.009*Math.sin(5*u-f.age*5)+.021*f.lean))
      a.y-=sag*bend
    }
  }
  knot(i,x,y,z){
    const p=this.knots[i].copy(this.grip).addScaledVector(this.right,x).addScaledVector(this.forward,z)
    p.y+=y
    return p
  }
  release(f,t){
    const {points:path,knots:k,grip,tip,right,forward,p}=this
    const curl=curve(t/.177)
    const peel=curve((t-.178)/.135)
    const flick=curve((t-.202)/.106)
    const drop=curve((t-.29)/.111)
    const scale=f.boost?1:.48+.39*clamp(f.gust||0)
    const r=scale*curl*(1-.53*peel)
    const depth=scale*curl*(1.23+.61*peel)+peel*.81+drop*2.49
    const bx=-1.06*r
    const fly=Math.sin(PI*peel)
    this.knot(0,-.132*peel+.611*fly,-1.34*peel-2.46*drop,.131*peel)
    this.knot(1,-.42*peel-.11*r+fly*.615,-.65*depth-.02*peel,.172*peel)
    const tangent=.621*r-1.18*peel*peel
    this.knot(2,bx+tangent,-depth,.071*r)
    this.knot(3,bx,-depth,.13*r)
    this.knot(4,bx-tangent,-depth,.189*r)
    const rx=-1.87*r+1.73*peel
    const ry=.43*curl-.66*peel-.31*fly-2.67*drop
    const lift=.94*r
    this.knot(5,rx+.36*peel,ry-lift,.39*r)
    this.knot(6,rx,ry,.63*r)
    this.knot(7,rx-.36*peel,ry+lift,.87*r)
    this.knot(8,.16,-.87-2.46*drop,.117).lerp(tip,1-flick)
      .addScaledVector(right,-4.7*(1-flick)).addScaledVector(forward,-1.2*(1-flick))
    k[8].y+=2.78*(1-flick)
    this.knot(9,-.113,-1.305-drop*2.47,.142).lerp(tip,1-flick)
    const bend=curve(t/.091)
    for(let i=0;i<=count;i++){
      const u=i/count,w=u*3,j=Math.min(2,Math.floor(w)),l=j*3
      cubic(path[i],k[l],k[l+1],k[l+2],k[l+3],w-j)
      if(bend<1){
        p.lerpVectors(grip,tip,u)
        path[i].lerp(p,1-bend)
      }
    }
  }
  // A fast tap can let the thread go before it ever reaches the eye.
  retract(t){
    const {points:path,grip,tip,right}=this
    const phase=this.emitted
    const reach=(1-(1-phase)**2)*(1-curve(t/.194))
    tip.lerpVectors(grip,tip,reach)
    for(let j=0;j<=count;j++){
      const u=j/count,k=Math.sin(PI*u)*reach
      const a=path[j].lerpVectors(grip,tip,u)
      a.addScaledVector(right,k*.54*Math.sin(7*u-t*23))
      a.y-=k*(.61+3*t)
    }
  }
  // All grains and star points share one instanced draw. Positions are
  // deterministic functions of the cast clock, including on a held swing.
  embers(at,t,power){
    if(t<0||t>.3*effectsLook.sparkLife)return
    const {light,p,v,glints}=this
    for(const s of glints){
      const life=(.109+.177*s.hot)*effectsLook.sparkLife
      if(t>=life)continue
      const a=s.angle+s.spin*t*.39
      const speed=s.speed*power
      v.set(Math.sin(a),.48+Math.cos(a),1.57*s.offset-.76).multiplyScalar(speed)
      p.copy(at).addScaledVector(v,.025+t*.87)
      p.y-=t*t*4.4;v.y-=8.8*t
      const glow=s.hot*(1-t/life)
      light.add(p,s.ink,1.67*glow,.021+.022*speed,.017*glow+.007,0,v)
    }
  }
  stars(f,t,fade,energy){
    const {light,points:path,p,grip,right,forward}=this
    const sail=f.mode==='sail'
    const head=path[0],end=path[count]
    const snap=f.ready&&!sail?f.age-f.cast:-1
    const burst=snap>=0?1-curve(snap/.211):0
    if(f.ready||sail||f.age>.024){
      const near=fade*(sail?curve((.294-t)/.123):1)
      light.add(head,sun,(.32+.29*energy)*near,.348,.302,.54)
      light.add(head,amber,(.37+.23*energy)*near,.69,.53,0,null,0)
    }
    if(!sail){
      this.embers(end,snap,1.89)
      light.add(end,ivory,(.71+burst)*fade,.23+.54*burst,.218+.42*burst,.17)
      light.add(end,amber,(.43+burst)*fade,.73+.96*burst,.73+.96*burst,0,null,0)
    }else if(f.ready){
      this.embers(grip,t,.77)
      this.embers(path[28],t-.174,.42)
      light.add(end,sun,.54*fade*curve((.328-t)/.086),.28,.28,.27)
    }
    const grains=sail?20:f.ready?11:17
    for(let i=0;i<grains;i++){
      const s=this.glints[i]
      const x=(s.offset+t*s.speed*.16)%1
      const index=x*count,j=Math.floor(index)
      const radius=(.035+.09*s.offset)*(sail?1.16:.79)
      const a=s.angle+t*s.spin
      p.lerpVectors(path[j],path[j+1],index-j)
      p.addScaledVector(right,radius*Math.cos(a)).addScaledVector(forward,radius*Math.sin(a))
      p.y+=radius*Math.sin(.64*a)
      const gain=s.hot*(.412+.337*Math.sin(17*x-t*8.17))*fade
      light.add(p,s.ink,gain,.047,.042,a)
    }
    light.flush()
  }
  update(g,hero,camera){
    const f=g.flight,hook=g.anchor
    const sail=f?.mode==='sail',held=f?.mode==='tether'
    const snap=held&&f.ready?Math.max(0,f.age-f.cast):0
    const glow=held&&f.ready?1-curve(snap/.238):1
    this.aim.visible=!!hook&&(g.aiming||held)
    if(this.aim.visible){
      this.aim.position.copy(hook)
      this.aim.rotation.set(0,-g.section.yaw,.023*Math.sin(g.time*1.83+2*g.index))
      const u=this.aim.material.uniforms
      u.age.value=g.time
      u.snap.value=f?.ready&&held?glow:0
      const visibility=curve((camera.position.distanceTo(hook)-1.8)/1.8)
      u.power.value=(.94+.11*Math.cos(g.time*5)+u.snap.value*.48)*glow*visibility
      u.knot.value=held?curve((f.age/f.cast-.76)/.22)*visibility:0
    }
    const beacon=this.mats.frame.beacon.value
    beacon.set(0,-600,0)
    const lifetime=f?.ready ? .373 : .194
    if(!f||!hook||sail&&f.age>=lifetime){
      this.root.visible=false
      this.last=null
      return
    }
    this.root.visible=true
    const fresh=this.last!==f
    const dt=fresh?0:g.time-this.at
    this.last=f;this.at=g.time
    hero.grip(this.grip)
    // Sample the departing hand once. After detachment the free end
    // carries the body's momentum without inheriting wrist rotations.
    if(!sail||f.age<.178||fresh)this.releaseStart.subVectors(this.grip,g.p)
    else this.grip.lerp(this.anchor.addVectors(this.releaseStart,g.p),curve((f.age-.178)/.067))
    // During a relay, the second eye can be targetable while the old
    // filament is still visible. The old end must stay on its own ship.
    this.tip.copy(sail&&g.relayReady?ringPosition(g.section,g.next,g.time,!!f.leg):hook)
    const turn=angleDelta(f.inFace,f.outFace)
    const yaw=f.inFace+(sail?turn*.284:0)
    const dir=sail&&turn>.05?-1:1
    this.right.set(Math.cos(yaw)*dir,0,Math.sin(yaw)*dir)
    this.forward.set(Math.sin(yaw),0,-Math.cos(yaw))
    const t=f.age
    const charge=f.ready?0:this.prime(hero,f,fresh)
    let energy=0,pulse=-1,echo=0,fade=1
    if(sail){
      if(f.ready)this.release(f,t)
      else this.retract(t)
      fade=curve((lifetime-t)/.122)*(f.ready?1:curve(this.emitted/.18))
      energy=(f.boost ? .96 : .58)*fade
      pulse=.68-t*1.63
      echo=curve(t/.113)*(.052-.03*curve((t-.184)/.119))
    }else if(f.ready){
      this.tension(f)
      const on=f.omega>.26&&f.t>=RELEASE[0]&&f.t<=RELEASE[1]
      energy=.79*glow+(on ? .71 : 0)
      pulse=on?(f.t-RELEASE[0])/(RELEASE[1]-RELEASE[0]):1-snap*5.47
    }else{
      this.cast(f)
      fade=Math.min(curve((t-f.fire)/.042),curve(this.emitted/.14))
      if(f.leg)this.aim.material.uniforms.knot.value*=curve((this.emitted-.46)/.51)
      energy=.31;echo=.042
    }
    // Only join the two sockets once the free hand has reached the line.
    // A partial catch must not stretch a second rope across the body.
    let lower=null
    if(held&&f.ready){
      const reach=hero.hands.chains[0].weight
      if(reach>.88){
        hero.bone('LGrip').getWorldPosition(this.lower)
        const weight=curve((reach-.88)/.12)*curve((.188-this.lower.distanceTo(this.grip))/.047)
        if(weight>.001)lower=this.lower.lerp(this.grip,1-weight)
      }
    }
    this.thread.draw(this.points,dt,t,energy,pulse,fade,echo,sail,lower)
    this.stars(f,t,fade,energy)
    const head=this.points[0]
    beacon.copy(head)
    if(sail)beacon.addScaledVector(this.forward,-4.36*curve(t/.319))
    if(this.spill){
      this.spill.position.copy(head).addScaledVector(this.forward,.11)
      this.spill.intensity=(.69+energy*1.26)*fade+.16*charge
    }
  }
}
