import * as T from 'three'
import {PI,TAU,clamp,curve,seed,world} from './route.js'
import {LightStrokes,PetalCloud} from './blade-batch.js'
import {Surface} from './footwork.js'
import {fireworks as finale} from './choreography.js'
import {effectDial,effectsLook} from './tune/effects.js'

const V=T.Vector3, rgb=h=>new T.Color(h)
const honey=rgb(0xffac41), ember=rgb(0xff6324), star=rgb(0xffebad), dew=rgb(0xb8ddff)
const paper=[0xffb447,0xf98921,0xffdf85,0xfff0cd].map(rgb)
const blossom=[0xffc6d6,0xf588ac,0xffdbd0,0xfecfdb].map(rgb)
const timber=[0x9f6241,0xc7925a,0xe9ae75,0xf7d494].map(rgb)
const stone=[0x71849b,0xabb6bc,0xcedbee,0xe9d6ac].map(rgb)
const wet=new Set(['court','belfry','gallery','bridge','roof','tile'])
const wood=new Set(['ship','ferry','ropeway','barge','timber','wood'])
const pick=(list,rand)=>list[Math.floor(list.length*rand())]
const output=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

function layer(parent,name,geometry,vertexShader,fragmentShader,uniforms,lit){
  const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    blending:lit?T.AdditiveBlending:T.NormalBlending,
    transparent:true,depthWrite:false,depthTest:true,side:T.DoubleSide,forceSinglePass:true})
  const mesh=new T.Mesh(geometry,mat)
  mesh.frustumCulled=false
  mesh.name=name
  mesh.visible=false
  mesh.renderOrder=lit?4:3
  parent.add(mesh)
  return mesh
}

// A few uneven wisps close to the point of contact. Hard fragments and
// soft dust share the same draw. The courier and architecture occlude both.
const dustVS=`
  attribute vec4 origin;
  attribute float clearance;
  uniform float footDust,fireworksLight;
  attribute vec4 shape, dye;
  varying vec2 uv0;
  varying vec4 tint;
  varying float kind,above;
  void main(){
    vec4 p=modelViewMatrix*vec4(origin.xyz,1.);
    vec2 x=vec2(cos(shape.z),sin(shape.z)),y=vec2(-x.y,x.x);
    vec2 offset=x*position.x*shape.x+y*position.y*shape.y;
    float depth=clamp(.43*shape.x,.074,.14);
    above=(clearance+dot(offset,viewMatrix[1].xy))/depth;
    p.xy+=offset;
    gl_Position=projectionMatrix*p;
    uv0=position.xy;
    tint=dye;
    tint.a*=origin.w>.5?fireworksLight:footDust;
    kind=shape.w;
  }
`
const dustFS=`
  varying vec2 uv0;
  varying vec4 tint;
  varying float kind,above;
  void main(){
    vec2 p=uv0;
    float a;
    if(kind>0.){
      float edge=abs(p.y+.16*p.x)+.36*abs(p.x);
      a=1.-smoothstep(.59,.92,edge);
    }else{
      float n=sin(6.*p.x+kind)*cos(5.*p.y-.56*kind);
      float m=sin(13.*p.y+n*1.4)*sin(18.*p.x+n);
      a=1.-smoothstep(.01,.97,dot(p,p)+.08*n+.028*m);
      a*=a*(.72+.23*n+.15*m);
      a*=smoothstep(.045,1.+.16*n+.08*m,above);
    }
    gl_FragColor=vec4(tint.rgb,min(1.,tint.a*a));
    ${output}
  }
`
class Dust {
  constructor(parent,n=144){
    const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
    const attr=(name,size)=>{
      const a=new T.InstancedBufferAttribute(new Float32Array(n*size),size).setUsage(T.DynamicDrawUsage)
      g.setAttribute(name,a)
      return a
    }
    this.pos=attr('origin',4);this.shape=attr('shape',4);this.dye=attr('dye',4)
    this.height=attr('clearance',1)
    const u={footDust:effectDial('footDust'),fireworksLight:effectDial('fireworksLight')}
    this.mesh=layer(parent,'Contact dust',g,dustVS,dustFS,u,false)
    this.count=0;this.max=n
  }
  add(p,w,h,r,kind,c,alpha,sky=false,clearance=100){
    if(this.count>=this.max||alpha<.003)return
    const i=this.count++
    this.pos.setXYZW(i,p.x,p.y,p.z,sky?1:0)
    this.height.setX(i,clearance)
    this.shape.setXYZW(i,w,h,r,kind)
    this.dye.setXYZW(i,c.r,c.g,c.b,alpha)
  }
  flush(){
    const n=this.count
    this.mesh.visible=!!n
    this.mesh.geometry.instanceCount=n
    if(n)this.pos.needsUpdate=this.shape.needsUpdate=this.dye.needsUpdate=this.height.needsUpdate=true
    this.count=0
  }
}

// Each firework star is a narrow strip. Its vertices trace the star's previous
// positions with exponential drag. The same equation drives the ascent and
// the falling trails. Only the clock uniform changes from frame to frame.
const fireVS=`
  uniform float fireworksLight,fireworksTail;
  attribute vec4 origin, flight, shape, dye;
  attribute vec3 compact;
  uniform float clock,resolutionY,level,narrow;
  varying vec4 tint;
  varying vec2 st;
  void main(){
    float age=clock-origin.w;
    float life=flight.w;
    float tail=shape.y*fireworksTail;
    tint=vec4(0.);
    st=vec2(0.);
    if(age<0. || age>life+tail || (level<.5 && shape.w>.66)){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float lag=position.y;
    float t=clamp(age-lag*tail,0.,life);
    float k=shape.x;
    float v=exp(-k*t);
    float displacement=(1.-v)/k;
    float gravity=shape.z;
    vec3 q=origin.xyz+compact*narrow+flight.xyz*displacement;
    q.y-=gravity*t*t;
    q.x+=.61*t*t;
    vec3 dir=flight.xyz*v+vec3(1.22*t,-2.*gravity*t,0.);
    vec4 view=modelViewMatrix*vec4(q,1.);
    vec3 move=mat3(modelViewMatrix)*dir;
    vec2 tangent=normalize(move.xy+view.xy*move.z/max(.01,-view.z)+vec2(.0001));
    vec2 perp=vec2(-tangent.y,tangent.x);
    float pixel=-2.*view.z/max(1.,resolutionY*projectionMatrix[1][1]);
    float width=max(pixel*1.24,.273+.173*dye.a);
    float flicker=.5+.5*sin(shape.w*82.+clock*(35.+shape.w*15.)+lag*41.);
    float burn=1.-smoothstep(.54,1.,t/life);
    float ageFade=1.-smoothstep(life,life+tail,age);
    float glow=.78*exp2(-3.7*lag)+.17*exp2(-1.1*lag);
    float head=exp2(-20.*lag);
    float heat=clamp(.51*head+.053*burn,0.,1.);
    float reach=1.-smoothstep(.64,1.,lag);
    float energy=(glow*(.42+.71*flicker)+.79*head)*burn*reach;
    energy*=mix(.94,.48+.87*flicker,.81*smoothstep(.28,.89,t/life));
    energy*=smoothstep(0.,.155,t)*ageFade;
    tint=vec4(mix(dye.rgb,vec3(1.,.47,.078),heat),dye.a*energy*fireworksLight);
    view.xy+=perp*position.x*width*(1.+.52*head);
    view.xy+=tangent*head*width*.76;
    gl_Position=projectionMatrix*view;
    st=position.xy;
  }
`
const fireFS=`
  varying vec4 tint;
  varying vec2 st;
  void main(){
    float q=st.x*st.x;
    float a=exp2(-20.*q)+.31*exp2(-4.56*q);
    gl_FragColor=vec4(tint.rgb,tint.a*a);
    ${output}
  }
`

// Score cues are in seconds from the bell strike. The two lanes follow the
// openings between the posts in the finishing shot. Once launched all stars
// belong to the valley, so manual camera movement reveals depth and parallax.
function celebration(parent,frame){
  const random=seed(7503)
  const pos=[],idx=[],starts=[],flight=[],shape=[],dye=[],shells=[],compact=[]
  const steps=14
  for(let j=0;j<=steps;j++){
    const lag=(j/steps)**1.44
    pos.push(-1,lag,0,1,lag,0)
    const k=j*2
    if(j>0)idx.push(k-2,k-1,k+1,k-2,k+1,k)
  }
  const add=(p,t,vx,vy,vz,life,drag,tail,gravity,r,g,b,a)=>{
    starts.push(p.x,p.y,p.z,t)
    const d=shells[shells.length-1].shift
    compact.push(d.x,d.y,d.z)
    flight.push(vx,vy,vz,life)
    shape.push(drag,tail,gravity,random())
    dye.push(r,g,b,a)
  }
  for(const [t,side,dist,h,power] of finale){
    const sweep=.56*curve((t+.24)/5.7)
    const a=side<0?-.52-.52*sweep:t<2?.514-.75*sweep:.441-.75*sweep
    const target=new V(Math.sin(a)*dist,dist*h+1.81,-Math.cos(a)*dist)
    // In portrait the first two bursts fit under the crossbeam and the
    // later ones fill the left-hand bay as it opens up during the pan.
    const aperture=t<2?side*.256:t<3?-.321:t<4.5?-.271:side<0?-.218:-.143
    const portrait=aperture-sweep
    const shift=new V(Math.sin(portrait)*dist,target.y+(t>3&&side>0?3.21:0),-Math.cos(portrait)*dist)
    shift.sub(target)
    shells.push({t,target,power,shift})
    // The rising comet arrives at the burst center before it branches.
    const lift=.79,drag=.27,k=(1-Math.exp(-lift*drag))/drag
    const vx=side*.94,vy=(dist*h+4)/k,vz=-1.15
    const from=target.clone().sub(new V(vx*k,vy*k-2.1*lift*lift,vz*k))
    add(from,t-lift,vx,vy,vz,lift,drag,.32,2.1,1,.19,.025,1.42)
    shape[shape.length-1]=-.34
    const n=Math.floor(96+34*power)
    const willow=t===4.76||t===5.55
    for(let j=0;j<n;j++){
      const inner=j%6===0
      const a=j*2.39996+random()*.311
      const y=2*(j+random())/n-1,r=Math.sqrt(1-y*y)
      const speed=(inner?.48:1)*power*(20+random()*10.16)
      const life=(inner?.83:willow?1.68:1.29)+random()*.73
      const d=(willow?1.24:1.11)+random()*.64
      const tail=inner?.239:j%5===0?.089:willow?.51+.31*random():.24+.37*random()
      const color=random()
      add(target,t+random()*.037,Math.cos(a)*r*speed,y*speed+1.66,Math.sin(a)*r*speed,
          life,d,tail,(willow?3.87:2.4)+random()*1.16,1,.076+.139*color,.002+.009*color,.58+.36*random())
    }
  }
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('compact',new T.InstancedBufferAttribute(new Float32Array(compact),3))
  g.setIndex(idx)
  for(const [name,arr] of Object.entries({origin:starts,flight,shape,dye}))
    g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(arr),4))
  g.instanceCount=flight.length/4
  const u={clock:{value:0},resolutionY:frame.resolutionY,level:frame.level,narrow:{value:0},
    fireworksLight:effectDial('fireworksLight'),fireworksTail:effectDial('fireworksTail')}
  const mesh=layer(parent,'Valley fireworks',g,fireVS,fireFS,u,true)
  return {mesh,shells,u}
}

export class TrailFX{
  constructor(scene,mats){
    this.frame=mats.frame
    this.root=new T.Group()
    this.root.name='TrailFX'
    scene.add(this.root)
    this.cloud=new Dust(this.root)
    this.surface=new Surface()
    this.light=new LightStrokes(this.root,156)
    // The stationary glints belong to the shells during the bell finale.
    // Moving embers keep their own brightness throughout the sequence.
    const fx=this
    this.light.mesh.material.uniforms.glint={get value(){return fx.end?effectsLook.fireworksLight:1}}
    this.petals=new PetalCloud(this.root,72)
    this.sky=celebration(this.root,this.frame)
    this.parts=[]
    this.head=new V();this.tmp=new V()
    this.slip=Array.from({length:3},()=>({from:new V(),to:new V()}))
    this.reset()
  }
  reset(){
    this.rand=seed(823549)
    this.size=0
    this.end=false
    this.catchAt=null
    this.age=0
    this.last=-10
    this.slide=null
    this.root.visible=false
    for(const mesh of this.root.children)mesh.visible=false
    this.cloud.count=this.light.count=this.petals.count=0
  }
  dispose(){
    this.reset()
    this.root.removeFromParent()
    for(const child of this.root.children){
      child.geometry.dispose()
      child.material.dispose()
    }
    this.root.clear()
    this.parts.length=0
  }
  emit(p,kind,x,y,z,life,r,color,alpha,gravity,drag,deck=null){
    if(this.size>=224)return
    const i=this.size++
    let a=this.parts[i]
    if(!a)a=this.parts[i]={p:new V(),v:new V()}
    a.p.copy(p);a.v.set(x,y,z)
    a.kind=kind;a.r=r;a.color=color;a.alpha=alpha
    a.phase=this.rand()*TAU;a.age=0;a.life=life
    a.gravity=gravity;a.drag=drag;a.deck=deck
  }
  // Follow each moving contact. Emit by distance along the skid, so a longer
  // hold at a gate never piles up particles under a stationary foot.
  skid(g,hero){
    const token=g.act||hero
    if(this.slide!==token){
      this.slide=token
      for(const slot of this.slip){slot.ready=false;slot.carry=.64;slot.n=0}
    }
    const section=g.section,phase=hero.phase,rand=this.rand
    const hand=hero.hands?.chains[0]
    const rain=wet.has(section.kind),palette=wood.has(section.kind)?timber:stone
    const face=g.speed>.3?Math.atan2(g.p.vx,-g.p.vz):g.p.face
    const s=Math.sin(face),c=Math.cos(face)
    for(let k=0;k<3;k++){
      const slot=this.slip[k],{from,to}=slot
      const palm=k===2,side=k===1?1:-1
      const contact=palm?hand:hero.support?.contacts[k?'R':'L']
      const weight=(contact?.weight||0)*curve((.877-phase)/.137)
      if(weight<.02){slot.ready=false;continue}
      if(palm)hand.palm.getWorldPosition(to)
      else to.copy(contact.point)
      const deck=hero.feet.slideFloor(to.x,to.z)
      if(Math.abs(to.y-deck)>.078){slot.ready=false;continue}
      to.y=deck
      if(!slot.ready){from.copy(to);slot.ready=true;continue}
      const distance=from.distanceTo(to)
      const density=(palm?7:k?19:13)*weight*(this.frame.level.value<.5?.55:1)
      const amount=slot.carry+(distance<1?distance*density:0)
      const count=Math.min(16,Math.floor(amount))
      slot.carry=amount%1
      for(let j=0;j<count;j++){
        const start=this.head.lerpVectors(from,to,(j+rand())/count)
        const ground=start.y
        const sign=rand()<(k?.63:.91)?side:-side
        const d=sign*(.42+rand()*2.1)*(palm?.72:1)
        const f=.18+rand()*1.55
        const vx=f*s+c*d,vz=-f*c+s*d
        start.x+=c*sign*.034;start.z+=s*sign*.034;start.y+=.019
        if(!(slot.n%3)){
          this.emit(start,0,vx*.46,.24+rand()*.59,vz*.46,.23+rand()*.174,
            .123+rand()*.135,pick(palette,rand),rain?.117:.19,.06,2.47,ground)
        }
        if(!palm&&slot.n%7===2){
          this.emit(start,5,vx*1.5,.68+rand()*1.4,vz*1.5,.092+rand()*.123,
            .01+rand()*.007,star,.53+rand()*.28,10,1.43,ground)
        }else if(rain&&slot.n%4!==1){
          this.emit(start,2,vx,.6+rand()*1.94,vz,.159+rand()*.131,
            .009+rand()*.012,dew,.51+rand()*.38,12,1.6,ground)
        }else{
          this.emit(start,1,vx,.43+rand()*1.24,vz,.16+rand()*.22,
            .007+rand()*.014,pick(palette,rand),.81,10.8,1.79,ground)
        }
        slot.n++
      }
      from.copy(to)
    }
  }
  kick(p,face,side,terrain,power,wall=false,deck=null){
    const rand=this.rand,s=Math.sin(face),c=Math.cos(face)
    const warm=wood.has(terrain),silk=terrain==='silk'
    const rain=wet.has(terrain)
    const scale=this.frame.level.value<.5?.6:1
    const force=clamp(power,.24,1.65)
    const start=this.head.copy(p)
    if(deck!=null)start.y=Math.max(start.y,deck)
    start.y+=wall?.015:.023
    const palette=warm?timber:stone
    const strength=(rain?.13:.245)*clamp(force+.28)
    // A foot pushes dust back and out. A wall contact ejects material
    // away from the support, leaving space for the hand or leading boot.
    const puff=Math.ceil((silk?1:1+1.79*force)*scale)
    for(let i=0;i<puff;i++){
      const dx=(wall?-side:side*.36)+(rand()-.5)*1.52
      const f=-.38-rand()*.84
      const k=.57+.68*force
      this.emit(start,0,(s*f+c*dx)*k,.18+rand()*.51,(s*dx-c*f)*k,
        .24+rand()*.265,(.126+rand()*.137)*k,pick(palette,rand),strength,.07,2.04,deck)
    }
    const bits=Math.round((silk?2:rain?8:6)*force*scale)
    for(let j=0;j<bits;j++){
      const amt=(.49+.74*force)*(.6+rand()*.96)
      const f=rand()*.99-1.24
      const d=(wall?-side*(.3+rand()):side*.32+(rand()-.5)*2.16)
      const x=(s*f+c*d)*amt,z=(-c*f+s*d)*amt
      const y=(.65+rand()*1.57)*amt*(wall?.54:1)
      if(rain&&j%3!==2){
        this.emit(start,2,x,y,z,.119+rand()*.211,.009+rand()*.011,dew,.51+rand()*.38,10.7,1.69)
      }else{
        this.emit(start,1,x,y,z,.2+rand()*.232,.006+rand()*.012,pick(palette,rand),.76,10.6,1.83)
      }
    }
    if((terrain==='gallery'||terrain==='court'||terrain==='belfry')&&rand()<power*.75){
      for(let j=0;j<Math.min(4,Math.ceil(power*2));j++){
        const d=side*(rand()+.24),f=-rand()
        this.emit(start,3,s*f+c*d,1.03+rand()*.89,s*d-c*f,
          .54+rand()*.534,.045+rand()*.031,pick(blossom,rand),.94,4.71,1.37)
      }
    }
  }
  flash(p,face,count,scale,collect=false){
    const r=this.rand
    for(let i=0;i<count;i++){
      const a=face+(r()-.5)*(collect?TAU:4.37)
      const vel=scale*(.7+r()*3.51)
      const x=Math.sin(a)*vel,z=-Math.cos(a)*vel
      const y=scale*((collect?-.63:-1.1)+r()*4.16)
      const c=pick(paper,r)
      if(collect&&i%3===0){
        this.emit(p,3,x,y+.37,z,.65+r()*.76,.044+r()*.046,c,1,3.97,1.34)
      }else{
        this.emit(p,2,x,y,z,.196+r()*.4,.014+.012*r(),c,1.08,5.62,2.76)
      }
    }
    this.emit(p,4,0,.023,0,.23+scale*.12,.52*scale,collect?star:honey,collect?.91:.82,0,0)
  }
  event(e,g,hero){
    const type=e.type
    if(type==='spawn'){this.reset();return}
    const p=g.p,s=g.section
    const point=e.where||p
    const face=e.face??(g.speed>.3?Math.atan2(p.vx,-p.vz):p.face)
    const side=e.side==='L'||e.side===-1?-1:1
    let kind=e.kind||s.kind
    if(s.kind==='ship'&&s.landing==='silk'&&point.y>s.y+2.54)kind='silk'
    // The landing event stores the sweep endpoint, which can already be
    // under the planks. A roll has no active foot IK to get the height from.
    let deck=null
    if(type==='foot'||type==='jump'||type==='land'||type==='tumble'){
      this.surface.update(s,g.time,point)
      const y=this.surface.sample(point.x,point.z)
      if(Math.abs(point.y-y)<.25)deck=y
    }
    switch(type){
      case 'foot':{
        if(g.flight||g.dead||g.finished||hero?.name==='Slide'||g.speed<1.11||this.age-this.last<.057)break
        this.last=this.age
        const force=clamp((g.speed-1)/6.4,.18,1)*(g.fight?.42:.74)
        this.kick(point,face,side,kind,force,false,deck)
        break
      }
      case 'jump':case 'vault':case 'tumble':case 'wallRun':{
        this.kick(point,face,side,kind,type==='jump'?.9:.69,false,deck)
        // Moisture on the lifting boot carries a little of its forward speed.
        if(type==='jump'&&wet.has(kind)){
          const r=this.rand
          for(let j=0;j<6;j++){
            const forward=.56+.42*r()
            const out=(r()-.5)*2.45
            this.emit(point,2,p.vx*forward+Math.cos(face)*out,2.68+r()*1.8,p.vz*forward+Math.sin(face)*out,
              .14+.115*r(),.012+.007*r(),dew,.53,11.54,1.7)
          }
        }
        break
      }
      case 'land':{
        const n=.52+.79*(e.impact??.6)
        // The sweep reports the root at impact. On a running landing the
        // receiving boot is already a stride ahead, and the other foot is
        // still in the air. Emit once, on the actual piece of sole in IK.
        if(hero?.name?.startsWith('JumpLand')&&hero.support?.contacts){
          const {L,R}=hero.support.contacts
          const boot=L.locking?L:R.locking?R:null
          if(boot){
            const at=boot.point
            this.kick(at,face,boot===L?-1:1,kind,n,false,this.surface.sample(at.x,at.z))
            this.last=this.age
            break
          }
        }
        this.kick(point,face,-1,kind,n,false,deck)
        if(g.traverse?.pose!=='Tumble')this.kick(point,face,1,kind,n,false,deck)
        break
      }
      case 'palm':
        this.kick(point,s.yaw,side,'wood',.75,true)
        break
      case 'mantle':{
        // The clip starts with the root hanging below the ledge.
        const grip=hero?.bone?.('RHand')
        this.kick(grip?grip.getWorldPosition(this.tmp):point,s.yaw,side,kind,.44,true)
        break
      }
      case 'catch':
        this.catchAt={point:new V().copy(point),face:g.traverse?.s?.yaw??s.yaw,kind,start:this.age}
        break
      case 'pull':case 'shoulder':
        this.kick(point,g.traverse?.s?.yaw??s.yaw,side,g.traverse?.s?.kind??kind,type==='pull'?.61:.94,true)
        break
      case 'wallStep':case 'wallLeap':
        this.kick(point,s.yaw,side,'wood',type==='wallLeap'?1.16:.89,true)
        break
      case 'clear':{
        if(hero?.name==='Slide')break
        this.tmp.copy(point);this.tmp.y+=.16
        if(g.grounded)this.kick(this.tmp,face,side,kind,.59)
        else this.flash(this.tmp,face+PI,5,.46)
        break
      }
      case 'hazard':{
        this.tmp.copy(point);this.tmp.y+=e.mode==='low'?.29:1.11
        this.flash(this.tmp,face+PI,21,.93)
        this.kick(this.tmp,face,side,kind,1.04,true)
        break
      }
      case 'seal':
        this.flash(point,face,36,1.09,true)
        break
      case 'fall':{
        if(g.fight)break
        this.tmp.copy(p);this.tmp.y+=1.09
        const hand=hero?.bone?.('RHand')
        if(hand)hand.getWorldPosition(this.tmp)
        for(let j=0;j<12;j++){
          const a=this.rand()*TAU
          this.emit(this.tmp,2,Math.cos(a),.35+3*this.rand(),Math.sin(a),.49+this.rand()*.52,
            .021,j%2?honey:ember,.83,-.38,1.71)
        }
        break
      }
      case 'victory':{
        this.end=true;this.endStart=this.age
        const m=this.sky.mesh
        m.position.copy(p);m.rotation.y=-s.yaw
        m.updateMatrixWorld()
        const rim=world(s,0,s.l-4,g.time,2)
        for(let j=0;j<27;j++){
          const a=this.rand()*TAU,x=Math.sin(a),z=Math.cos(a)
          this.tmp.set(rim.x+x*1.76,rim.y,rim.z+z*1.76)
          this.emit(this.tmp,2,x*.46,-.2-this.rand()*.39,z*.46,.34+this.rand()*.83,
            .014+.012*this.rand(),j%3?honey:star,.89,1.61,1.35)
        }
        break
      }
    }
  }
  drawSky(time,camera){
    const {mesh,shells,u}=this.sky
    if(time>=9.1){
      this.end=false;mesh.visible=false;return
    }
    u.clock.value=time
    if(!mesh.visible)u.narrow.value=curve((.88-(camera?.aspect??1))/.37)
    mesh.visible=true
    for(const shell of shells){
      const t=time-shell.t
      if(t<0||t>1.31)continue
      const p=this.tmp.copy(shell.target).addScaledVector(shell.shift,u.narrow.value).applyMatrix4(mesh.matrixWorld)
      const hot=Math.exp(-t*6.2)
      const haze=(1-curve(t/1.3))*.66
      this.light.add(p,ember,haze,24+18*t,19+17*t,0,null,0)
      this.light.add(p,star,1.31*hot,13*shell.power,13*shell.power,.38)
      for(let i=0;i<5;i++){
        const phase=1.27*i+shell.t
        const q=this.head.copy(p)
        const d=14*shell.power*(1-Math.exp(-1.33*t))
        q.x+=Math.sin(phase)*d;q.y+=Math.cos(phase)*d
        q.z+=Math.sin(phase*.82)*d
        this.cloud.add(q,10+8*t,8+5*t,phase,-phase,honey,.164*haze,true)
        this.light.add(q,ember,.16*haze,9+t*7,9+t*6,0,null,0)
      }
    }
  }
  update(g,dt,hero,camera){
    this.age+=dt
    // A short jump begins its catch as soon as the root meets the lip.
    // Hold the small shower of grit for the point at which both hands arrive.
    if(this.catchAt){
      const {point,face,kind,start}=this.catchAt
      const hand=hero?.bone?.('RHand')
      if(g.dead)this.catchAt=null
      else if(!hand||this.age-start>.157||hand.getWorldPosition(this.tmp).distanceToSquared(point)<.029){
        this.kick(point,face,1,kind,.84,true)
        const other=hero?.bone?.('LHand')
        if(other)this.kick(other.getWorldPosition(this.tmp),face,-1,kind,.59,true)
        this.catchAt=null
      }
    }
    if(hero?.name==='Slide'&&g.grounded&&!g.dead&&!g.fight){if(dt>0)this.skid(g,hero)}
    else this.slide=null
    if(!this.size&&!this.end){this.root.visible=false;return}
    this.root.visible=true
    let sampled=false
    for(let i=this.size-1;i>=0;i--){
      const a=this.parts[i]
      a.age+=dt
      const life=a.kind===2&&a.color!==dew?a.life*effectsLook.sparkLife:a.life
      if(a.age>=life){
        this.parts[i]=this.parts[--this.size]
        this.parts[this.size]=a
        continue
      }
      const {p,v,r,color,kind,phase}=a,t=a.age/life
      const alpha=a.alpha*(1-curve((t-.22)/.78))
      v.y-=dt*a.gravity
      v.multiplyScalar(Math.exp(-dt*a.drag))
      p.addScaledVector(v,dt)
      const spin=phase+a.age*(5+phase)
      // Fade out across the moving surface instead of cutting the wisp
      // with the depth buffer as it drifts, even through a full tumble.
      if(kind===0&&a.deck!=null){
        if(!sampled){this.surface.update(g.section,g.time,g.p);sampled=true}
        const y=this.surface.sample(p.x,p.z)
        if(Math.abs(y-a.deck)<.18)a.deck=y
      }
      const above=a.deck==null?100:p.y-a.deck
      if(above<.002&&v.y<=0){a.age=life;continue}
      if(kind===0){
        const width=r*(.58+1.39*t)
        this.cloud.add(p,width,width*.56,.22*Math.sin(spin),-phase,color,alpha*curve(t/.18),false,above)
      }else if(kind===1){
        this.cloud.add(p,r,r*.53,spin,1,color,alpha)
      }else if(kind===2){
        this.light.add(p,color,alpha,.009+.011*v.length(),r,0,v)
      }else if(kind===3){
        this.petals.add(p.x,p.y,p.z,r,spin,.82*spin+phase,phase-spin*.55,color,alpha)
      }else if(kind===5){
        const energy=alpha*(.74+.26*Math.cos(spin*2.61))
        this.light.add(p,color,energy,.017+.026*v.length(),r,0,v)
      }else{
        this.light.add(p,color,alpha,r*(1+t*.22),r*.91,.29+t)
      }
    }
    if(this.end)this.drawSky(g.endingTime??this.age-this.endStart,camera)
    this.cloud.flush()
    this.petals.flush()
    this.light.flush()
  }
}
