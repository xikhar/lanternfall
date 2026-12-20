import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { seed, height, clamp, curve, PI, TAU, marketPlan } from './route.js'

// One texel row per resident. Thirteen pivot transforms, eleven garment colours
// and one local lantern position. Updating a crowd never rewrites its geometry.
const JOINTS=13
const DYES=JOINTS*4
const WIDTH=DYES+12
const NAMES=['TeaSeller','Boatman','Dancer','Scholar','Traveler','Porter']
const CLOTH=[
  [0x48625e,0x303746,0x956039,0xd0b481],
  [0x506886,0x2c4963,0x9f7454,0xb9ab92],
  [0x536e63,0x273f42,0x906445,0xdfcaa3],
  [0x805045,0x403843,0xb1885f,0xc3a079],
  [0x34525a,0x46545a,0x9c795a,0xbfac82],
  [0x634659,0x402f45,0x8e6345,0xc6a58e],
  [0x817459,0x353d45,0x70513f,0xffd393],
  [0x7e856c,0x41424a,0x886239,0xc6ad89],
  [0x396276,0x303854,0xb88460,0xb4a593],
  [0x81513a,0x352633,0x846148,0xc39e67]
]
const vertexShader=`
  attribute vec3 _pose, _weave;
  uniform sampler2D poses;
  uniform int first;
  uniform float clock;
  varying vec3 dye, P, N, candle,modelPoint;
  varying vec2 faceUV;
  varying float lamp, paint;
  mat4 joint(int id,int row){
    int x=4*id;
    return mat4(texelFetch(poses,ivec2(x,row),0),texelFetch(poses,ivec2(x+1,row),0),
                texelFetch(poses,ivec2(x+2,row),0),texelFetch(poses,ivec2(x+3,row),0));
  }
  void main(){
    int row=gl_InstanceID+first;
    int slot=int(_weave.x+.5);
    vec4 dyed=texelFetch(poses,ivec2(${DYES}+slot,row),0);
    dye=dyed.rgb*_weave.y;
    paint=slot==0?1.:0.;
    faceUV=uv;
    mat4 a=joint(int(_pose.x+.5),row);
    mat4 b=joint(int(_pose.y+.5),row);
    mat4 skin=a*(1.-_pose.z)+b*_pose.z;
    vec3 p=position;
    // The palette alpha stores two damped oscillators, one for each material.
    vec2 cloth=vec2(texelFetch(poses,ivec2(${DYES},row),0).w,texelFetch(poses,ivec2(${DYES+1},row),0).w);
    float hair=texelFetch(poses,ivec2(${DYES+2},row),0).w;
    float wind=clock*1.83+float(row)*.78;
    p.xz+=(cloth+.006*vec2(sin(wind+position.z*14.),cos(wind*1.31+position.x*11.)))*_weave.z;
    if(slot==2||slot==9||slot==10||slot==6){
      p.x+=hair*smoothstep(1.637,1.77,position.y)+hair*_weave.z*1.7;
    }
    mat4 object=modelMatrix*instanceMatrix*skin;
    vec4 world=object*vec4(p,1.);
    P=world.xyz;
    modelPoint=p;
    N=normalize(mat3(object)*normal);
    vec4 lightData=texelFetch(poses,ivec2(${WIDTH-1},row),0);
    candle=(modelMatrix*vec4(lightData.xyz,1.)).xyz;
    lamp=lightData.w;
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`
const fragmentShader=`
  varying vec3 dye,P,N,candle,modelPoint;
  varying vec2 faceUV;
  varying float lamp,paint;
  uniform sampler2D portrait,damask;
  uniform vec3 mist,moonDir;
  uniform float clock,haze,flame,vessel;
  void main(){
    vec3 view=cameraPosition-P;
    float dist=length(view);
    vec3 V=view/max(dist,.001);
    vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
    vec3 L=candle-P;
    float d=length(L);
    L=L/max(d,.001);
    float candlelight=lamp*flame*(.965+.035*sin(clock*4.2+candle.z))*clamp(1.42-d*.37,.10,1.);
    float back=pow(1.-clamp(dot(n,V),0.,1.),3.);
    float dark=clamp(n.y*.5+.5,.0,1.);
    vec3 dyeColor=dye;
    vec2 clothUV=vec2(modelPoint.x+.47*modelPoint.z,modelPoint.y)*1.76;
    float thread=texture2D(damask,clothUV).r;
    if(paint>.5)dyeColor*=texture2D(portrait,faceUV).rgb;
    else {
      float pleats=modelPoint.x*73.+modelPoint.z*34.+modelPoint.y*2.4;
      float hem=1.-smoothstep(.83,1.18,modelPoint.y);
      float folds=.98+hem*(.094*sin(pleats)+.051*sin(pleats*1.77));
      dyeColor*=(.79+.38*thread)*folds;
    }
    float moon=max(0.,dot(moonDir,n));
    float bounce=1.-smoothstep(.36,1.54,modelPoint.y);
    float lit=pow(max(0.,dot(n,L)),1.23)*candlelight;
    vec3 sky=vec3(.021,.033,.074)+vec3(.048,.075,.11)*dark+vec3(.15,.238,.42)*moon;
    vec3 night=sky+vec3(1.,.297,.081)*(.045+.61*lit);
    // The awning blocks the skylight. Small pools of deep amber light
    // alternate with occlusion under the bamboo trusses and stall shelves.
    float clothShadow=.5+.5*cos(candle.z*1.79+.74*sin(candle.x*1.31));
    float pool=.39+.59*clothShadow;
    vec3 warm=vec3(.052,.019,.013)+vec3(.047,.012,.002)*bounce;
    warm+=sky*vec3(.26,.12,.06);
    warm+=vec3(1.13,.345,.078)*(.036+.79*lit)*pool;
    warm+=vec3(.22,.072,.019)*pow(max(0.,n.y),2.)*smoothstep(1.12,1.36,modelPoint.y);
    float occ=.71+.29*smoothstep(.03,.47,modelPoint.y);
    occ*=.74+.26*smoothstep(.0,.08,abs(modelPoint.y-1.024));
    vec3 col=mix(night,warm,vessel)*dyeColor*occ;
    col+=vec3(1.,.32,.052)*lit*back*.098;
    col+=vec3(.017,.037,.056)*back*moon*(1.-.89*vessel);
    // The lacquered counter bounces amber light back into the shoulders.
    // Dark silks and hair should still read as silhouettes.
    float counter=smoothstep(.34,1.26,modelPoint.y)*vessel*occ;
    float wrap=.31+.69*clamp(.49+.87*dot(L,n),.04,1.24);
    float pigment=smoothstep(.014,.072,max(max(dyeColor.r,dyeColor.g),dyeColor.b));
    counter*=mix(.16,1.,pigment)*(.33+.55*pool)*(1.-.4*paint);
    col+=counter*wrap*vec3(.97,.266,.061)*(dyeColor*.85+.045);
    float fog=1.-exp(-max(0.,dist-10.)*haze);
    gl_FragColor=vec4(mix(col,mist*.96,fog),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
function roster(s){
  const random=seed(842211+s.id*771)
  const cast=[]
  // The late convoy has a ninth booth and starts at a different station.
  // Buyers need the same rug height and pitch as those actual counters.
  const {start,n:count,pitch}=marketPlan(s)
  const add=(style,role,x,v,yaw,candle,power,partner)=>{
    const ship=s.kind==='ship'
    const stall=Math.floor((v-start)/pitch)
    const rug=ship&&stall%2===0&&Math.abs(x)<2.65
    const floor=ship?height(s,x,v,0)+(rug?.055:.014):s.kind==='court'?-.076:0
    const tall=(style%2===1?.972:.93)+random()*.084
    const width=(.921+random()*.153)*tall
    const lead=random()<.5?1:-1
    const colors=CLOTH[Math.floor(random()*CLOTH.length)]
    const complexion=.69+random()*.28
    const palette=[0xfff9f4,0xe8a581,style===3&&random()>.62?0x4f4540:0x21151a,
      colors[0],colors[1],0xe3d2b6,0x58341e,colors[2],0x26191a,0xdaac65,colors[3]]
    const attire=palette.map((c,i)=>new T.Color(c).multiplyScalar(i<2?complexion:1))
    cast.push({style,role,x,v,y:floor,yaw,tall,width,attire,candle,power,lead,look:0,
      phase:random()*TAU,speed:.82+random()*.32,other:partner??random()*TAU,
      rug,watches:random()<.62,clothX:0,clothZ:0,speedX:0,speedZ:0,hair:0,hairVelocity:0})
  }
  if(s.kind==='ship'){
    if(pitch<1.2)return []
    const shift=s.tint??0
    for(let i=0;i<count;i++)for(let q of [-1,1]){
      const v=start+pitch*(i+.5)
      // Each pair favours the nearer of the two paper lamps. Stagger the
      // customer's stance so facing stalls don't mirror one another.
      const atFront=(i+shift+(q>0?2:0))%3!==0
      const candle=[q*2.86,2.49,-v+(atFront?1:-1)*pitch*.25]
      const pair=random()*TAU
      const merch=[0,5,1,3,0,1][(i+shift+(q===1?2:0))%6]
      const fleet=shift===2
      const styles=fleet?[5,1,3,0,4,1]:q>0?[5,1,3,0,2,4]:[5,2,3,0,4,1]
      const actor=styles[(i+shift+(q===1?3:0))%6]
      add(merch,'sell',q*(4.012+random()*.192),v-.27+random()*.44,
        q*PI/2+(random()-.5)*.52,candle,1.76,pair)
      const hazard=s.hazards?.some(([,z])=>Math.abs(z-v)<pitch*.5)
      const guest=fleet?i===0||i===count-1||q===(i%2?1:-1):(i+(q<0?1:0))%4!==2
      if(guest&&!hazard){
        const browsing=(i+(q>0?1:0))%3!==0&&!(q>0&&i===4)
        const station=v+(atFront?-.75:-.083)+random()*.79
        add(actor,browsing?'buy':'wait',q*(2.026+.16*random()),station,
          browsing?-q*(PI*.5+.43*Math.cos(pair)):q*(PI*.837+.196*Math.sin(pair)),candle,1.61,pair)
      }
    }
    if(s.l>=32)for(let q of [-1,1]){
      const z=s.l-7.41
      add(q===1?4:3,'watch',q*3.48,z,q*2.14,[q*3.11,2.83,-z-.42],1.84)
      add(q===1?1:0,'wait',q*4.29,z-.69,q*1.57,[q*3.11,2.83,-z-.42],1.66)
    }
  }else if(s.kind==='gallery'||s.kind==='belfry'){
    const bridge=s.kind==='gallery'
    const end=s.l-(bridge?1:12)
    for(let q of [-1,1]){
      const walkStart=bridge&&end>22?(q<0?end*.28:end*.64):Infinity
      let v=1.35+random()*1.75
      while(v<end){
        const cluster=bridge?1+Math.floor(random()*3.7):1+Math.floor(random()*1.8)
        const cue=random()*TAU
        for(let j=0;j<cluster&&v<end;j++){
          const x=q*(s.w*.5-(bridge?.91:.84)+.14*random()-.07)
          const gaze=(j===0?1:-1)*.48+random()*.27
          const angle=q*((random()<.26?-1:1)*PI*.5+gaze)
          if(v<walkStart-.92||v>walkStart+5.32)
            add(Math.floor(random()*6),'watch',x,v,angle,[x*.79,2.86,-v+.72],bridge?1.42:1.24,cue)
          v+=.74+random()*.36
        }
        v+=bridge?.79+random()*1.37:2.5+random()*2.4
      }
      if(Number.isFinite(walkStart)){
        const x=q*(s.w*.5-.93)
        add(q<0?1:5,'stroll',x,walkStart,0,[x*.78,2.86,-walkStart-2.2],1.39)
        cast[cast.length-1].pathStart=walkStart
      }
    }
  }else if(s.kind==='court'){
    // The two pairs stand on the outer garden ledge behind the rail.
    // Match the pockets between the trees in the four orchard layouts.
    const orchard=s.tree??((s.duel||1)-1)
    const middle=orchard===1||orchard===2
    const guests=[[3,4,2,1],[0,5,4,3],[2,3,1,0],[5,2,3,4]][orchard%4]
    for(let q of [-1,1]){
      const v=s.l*(middle?(q>0?.464:.38):(q>0?.56:.41))-.445
      for(let i=0;i<2;i++){
        const x=q*(s.w*.5+.52)
        add(guests[(q>0?0:2)+i],'court',x,v+i*.89,
          q*(PI*.5+.25*random()-.13),[x*.85,2.76,-v],.86)
      }
    }
  }
  return cast.sort((a,b)=>a.style-b.style)
}

const poseMatrices=Array.from({length:JOINTS},()=>new T.Matrix4())
const angles=new T.Euler()
const visitor=new T.Vector3()
const opponent=new T.Vector3()
const sin=Math.sin
function pivot(id,parent,x,y,z,rx,ry,rz,bob=0){
  const m=poseMatrices[id].makeRotationFromEuler(angles.set(rx,ry,rz,'YXZ'))
  const e=m.elements
  e[12]=x-(x*e[0]+y*e[4]+z*e[8])
  e[13]=y-(x*e[1]+y*e[5]+z*e[9])+bob
  e[14]=z-(x*e[2]+y*e[6]+z*e[10])
  if(parent>=0)m.premultiply(poseMatrices[parent])
}
// The two sideline walkers have reserved lanes in the gallery. Their step
// phase follows distance traveled. A stance foot thus stays put on the tile.
const pathMatrix=new T.Matrix4(),pathScale=new T.Vector3()
function stroll(a,t,shadow,i){
  const period=8.6,travel=5.4,ramp=.55,range=4.4
  const time=(t+a.phase*2.5)%(2*period)
  const step=time%period,reverse=time>=period
  const start=Math.min(step,ramp),left=clamp(travel-step,0,ramp)
  const amount=Math.min(start,left)/ramp
  const ratio=step<ramp?step*step/(2*ramp):
    step>travel-ramp?travel-ramp-left*left/(2*ramp):step-ramp*.5
  const moved=range*ratio/(travel-ramp)
  const face=curve((step-travel-.84)/1.59)
  a.v=a.pathStart+(reverse?range-moved:moved)
  a.yaw=Math.sign(a.x)*PI*(reverse?1-face:face)
  pathMatrix.makeRotationY(a.yaw).setPosition(a.x,a.y+.005,-a.v)
  shadow.setMatrixAt(i,pathMatrix)
  shadow.instanceMatrix.needsUpdate=true
  a.batch.setMatrixAt(a.index,pathMatrix.scale(pathScale.set(a.width,a.tall,a.width)).setPosition(a.x,a.y,-a.v))
  a.batch.instanceMatrix.needsUpdate=true
  a.walk=amount
  a.phaseStep=moved/(.91*a.width)
}
function stepLegs(a){
  if(!a.walk){
    poseMatrices[0].identity()
    for(let j=7;j<JOINTS;j++)poseMatrices[j].identity()
    return
  }
  const shift=a.walk*(.044+.008*Math.cos(a.phaseStep*2*TAU))
  poseMatrices[0].makeTranslation(.016*sin(a.phaseStep*TAU)*a.walk,-shift,0)
  for(let side of [-1,1]){
    const j=side<0?7:10
    const z=side*(a.style===1?-.048:.023)
    const q=(a.phaseStep+(side<0?.5:0))%1
    const k=clamp((q-.5)*2)
    const lift=.084*sin(k*PI)*a.walk
    const dz=(q<.5?.91*(q-.25):.91*(.25-.5*curve(k))+.048*sin(k*TAU))*a.walk
    const y=.738-shift-lift,A=.346,B=.392
    const bend=Math.acos(clamp((y*y+dz*dz-A*A-B*B)/(2*A*B),-1,1))
    const hip=Math.atan2(-dz,y)+Math.atan2(B*sin(bend),A+B*Math.cos(bend))
    pivot(j,0,.095*side,.811,z,hip,0,0)
    pivot(j+1,j,.107*side,.465,z,-bend,0,0)
    pivot(j+2,j+1,.115*side,.073,z,bend-hip-.25*sin(PI*k)*a.walk,0,0)
  }
}
function pose(a,t,dt,person,floats,offset,world){
  stepLegs(a)
  const stride=a.walk?a.walk*Math.cos(a.phaseStep*TAU):0
  const h=t*a.speed+a.phase
  const idle=sin(h*1.34),breath=sin(h*2.03)
  const sell=a.role==='sell',buy=a.role==='buy',court=a.role==='court'
  let dx=person.x-a.x,dz=person.z+a.v,dist2=dx*dx+dz*dz
  if(court&&Math.abs(opponent.y)<4){
    const ex=opponent.x-a.x,ez=opponent.z+a.v
    dist2=Math.min(dist2,ex*ex+ez*ez)
    dx=(dx+ex)*.5
    dz=(dz+ez)*.5
  }
  const facing=Math.atan2(-dx,-dz)-a.yaw
  const desired=Math.atan2(sin(facing),Math.cos(facing))
  const nearby=court?1-curve((dist2-80)/230):1-curve((dist2-4)/27)
  const glance=nearby*(1-curve((Math.abs(desired)-1.21)/.98))
  a.look+=((court?1:a.watches?.94:.27)*glance-a.look)*(1-Math.exp(-dt*9))
  const focus=a.look,flinch=court?1-curve((dist2-1.6)/10):0
  // A vendor indicates a tray, then a customer responds a beat later.
  const paired=sin(t*1.23+a.other-(buy?.91:0.))
  const cue=curve((paired+.42)/1.29)
  const tilt=(sell?.15:buy?.105:.038)*cue
  const chat=sin(h*3.98)*.031+sin(h*5.45)*.017
  const lean=(sell?.06:buy?.045:.02)+tilt*.43+.07*(a.walk||0)-.205*flinch
  const raise=a.role==='watch'&&a.watches?focus:0
  pivot(1,0,0,.933,0,-lean-.025*idle,.121*sin(h*.93)+focus*.17*desired,
        .037*sin(h*1.07)+a.lead*.016,.0058*breath)
  pivot(2,1,0,1.404,0,-.065+chat-tilt+.043*sin(h*1.17),
        clamp(.224*sin(h*.76)+.125*sin(h*1.61)+focus*.58*desired,-.82,.82),.047*sin(h*.92))
  for(let side=-1;side<=1;side+=2){
    const slot=side<0?3:5
    const leading=side===a.lead
    const offer=cue*(leading?1:.16)
    const wave=leading?raise:0
    const spread=.052+.029*sin(h*1.2+side)
    const reach=sell?-.059+.5*offer:buy?.064+.24*offer:court?.08:.047+.081*offer
    const bend=sell?.54+.7*offer:buy?.115+.77*offer:court?.687:.01+.74*offer
    pivot(slot,1,.168*side,1.322,-.009,
      reach+.039*sin(h*1.31+side)+wave*.61-.26*stride*side+.33*flinch,
      side*(.051+.117*offer),side*(spread+.38*wave))
    pivot(slot+1,slot,.217*side,1.053,-.022,
      bend+.081*sin(h*1.19+side)+wave*.86+.79*flinch,
      side*((court?.44:.13)+.142*offer+.104*wave*sin(h*7)),
      side*(.044*sin(h*1.53)+.176*wave*sin(h*7)))
  }
  for(let j=0;j<JOINTS;j++)poseMatrices[j].toArray(floats,offset+j*16)
  // Local spring inertia keeps fabric and loose locks moving after a gust.
  // Small bounded steps handle occasional slow frames and the distant LOD.
  const phase=1.83*t+.51*(world[0]*a.x-world[8]*a.v+world[12])+.78*(world[2]*a.x-world[10]*a.v+world[14])
  const x=.018*sin(phase)+.015*sin(phase*1.4+.24*a.phase)
  const z=.022*sin(phase*.93+.31)+.012*sin(h*2.09)
  const hair=.008*sin(phase+.32)+.005*sin(h*1.79)-focus*desired*.008
  for(let left=dt;left>0;left-=1/60){
    const d=Math.min(1/60,left)
    a.speedX+=((x-a.clothX)*65-a.speedX*8.7)*d
    a.speedZ+=((z-a.clothZ)*62-a.speedZ*8.6)*d
    a.hairVelocity+=((hair-a.hair)*139-a.hairVelocity*12)*d
    a.clothX+=a.speedX*d
    a.clothZ+=a.speedZ*d
    a.hair+=a.hairVelocity*d
  }
  floats[offset+DYES*4+3]=a.clothX
  floats[offset+DYES*4+7]=a.clothZ
  floats[offset+DYES*4+11]=a.hair
}
const shoe=new T.Vector3()
function solePosition(attr,p,i){
  const width=p.style%2===1?.115:.087
  const step=p.style===0||p.style===1||p.style===4?.048:.023
  for(let side=-1;side<=1;side+=2){
    shoe.set(side*width,.002,-side*step*(p.style<3?1:-1)-.05)
    if(p.role==='stroll')shoe.applyMatrix4(poseMatrices[side<0?9:12])
    const offset=i*4+(side<0?0:2)
    attr.array[offset]=shoe.x*p.width/.73
    attr.array[offset+1]=-shoe.z*p.width/.55
  }
}
function contacts(cast){
  const geo=new T.PlaneGeometry(1.46,1.1)
  geo.rotateX(-PI/2)
  const soles=new T.InstancedBufferAttribute(new Float32Array(cast.length*4),4)
  geo.setAttribute('soles',soles)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 soles;
      varying vec2 q;
      varying vec4 contact;
      void main(){
        q=2.*uv-1.;
        contact=soles;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }
    `,fragmentShader:`
      varying vec2 q;
      varying vec4 contact;
      void main(){
        float r=dot(q,q);
        vec2 l=(q-contact.xy)*vec2(1.83,1.);
        vec2 k=(q-contact.zw)*vec2(1.83,1.);
        float foot=min(dot(l,l),dot(k,k));
        gl_FragColor=vec4(.007,.002,.006,min(.95,.70*exp(-18.*foot)+.51*exp(-3.4*r))*(1.-smoothstep(.49,1.,r)));
      }
    `
  })
  const m=new T.InstancedMesh(geo,mat,cast.length)
  m.name='Crowd contact shadows'
  const matrix=new T.Matrix4()
  cast.forEach((p,i)=>{
    solePosition(soles,p,i)
    m.setMatrixAt(i,matrix.makeRotationY(p.yaw).setPosition(p.x,p.y+(p.rug?.016:.009),-p.v))
  })
  return m
}
function instantiate(cast,mats,source,s){
  const group=new T.Group()
  group.name='Festival crowd'
  if(!cast.length)return {group,update(){}}
  const data=new Float32Array(WIDTH*4*cast.length)
  const poses=new T.DataTexture(data,WIDTH,cast.length,T.RGBAFormat,T.FloatType)
  poses.needsUpdate=true
  let first=0
  const matrix=new T.Matrix4(),scale=new T.Vector3()
  NAMES.forEach((name,id)=>{
    const model=source.getObjectByName(name)
    const people=cast.filter(p=>p.style===id)
    if(!people.length)return
    const mat=new T.ShaderMaterial({
      uniforms:{...mats.frame,portrait:{value:model.material.map},poses:{value:poses},first:{value:first},
        damask:mats.silk.uniforms.atlas,vessel:{value:s.kind==='ship'?1:0}},
      side:T.DoubleSide,vertexShader,fragmentShader
    })
    const instances=new T.InstancedMesh(model.geometry,mat,people.length)
    instances.name='Festival · '+name
    people.forEach((p,i)=>{
      matrix.makeRotationY(p.yaw).scale(scale.set(p.width,p.tall,p.width))
      instances.setMatrixAt(i,matrix.setPosition(p.x,p.y,-p.v))
      const offset=(first+i)*WIDTH*4
      p.batch=instances
      p.index=i
      p.attire.forEach((c,index)=>c.toArray(data,offset+(DYES+index)*4))
      data.set(p.candle,offset+(WIDTH-1)*4)
      data[offset+(WIDTH-1)*4+3]=p.power
    })
    instances.computeBoundingSphere()
    instances.boundingSphere.radius+=people.some(p=>p.role==='stroll')?5:.58
    group.add(instances)
    first+=people.length
  })
  const shadow=contacts(cast)
  group.add(shadow)
  let last=-999
  function update(t){
    if(!group.visible)return
    group.worldToLocal(visitor.copy(mats.frame.primary.value))
    // The floor shader hides airborne shadows by offsetting primary.y.
    // Keep expressions and gestures live while the courier swings past.
    const distance=Math.max(Math.abs(visitor.x),visitor.z,-visitor.z-s.l)
    if(distance>75&&last>-998)return
    if(distance>28&&Math.abs(t-last)<1/18)return
    if(s.kind==='court')group.worldToLocal(opponent.copy(mats.frame.secondary.value))
    const dt=clamp(t-last,0,.1)
    last=t
    for(let i=0;i<cast.length;i++){
      const p=cast[i]
      if(p.role==='stroll')stroll(p,t,shadow,i)
      pose(p,t,dt,visitor,data,i*WIDTH*4,group.matrixWorld.elements)
      if(p.role==='stroll'){
        const attr=shadow.geometry.attributes.soles
        solePosition(attr,p,i)
        attr.needsUpdate=true
      }
    }
    poses.needsUpdate=true
  }
  update(0)
  return {group,update}
}
export async function loadCrowd(mats){
  const asset=await new GLTFLoader().loadAsync('models/crowd.glb')
  return {create:s=>instantiate(roster(s),mats,asset.scene,s)}
}
