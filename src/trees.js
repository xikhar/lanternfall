import * as T from 'three'
import {DARK} from './kit.js'
import {add, sub, mul, unit, cross, blend, shade, colMix} from './batch.js'
import {PI, TAU, clamp, seed} from './route.js'
import {petalGeometry} from './blade-batch.js'
import {barkMaterial, limb} from './tree-bark.js'
import {blossoms} from './tree-blossoms.js'
export {preloadGarden} from './tree-bark.js'

const palettes=[
  [0xab5876,0xffadc3,0xffded9],
  [0x893346,0xdc8991,0xfec9c8],
  [0x8d768b,0xd2b4c9,0xf7dfe5],
  [0xa34960,0xf296ad,0xffd6c9]
]
const up=[0,1,0]
const radial=(a,r,y)=>[r*Math.cos(a),y,r*Math.sin(a)]
const azimuth=d=>Math.atan2(d[2],d[0])

export class Orchard{
  constructor(mats,flavor){
    mats.bark=barkMaterial(mats)
    this.mats=mats
    this.flavor=flavor
    this.palette=palettes[flavor]
    this.centers=[];this.u=[];this.v=[];this.hues=[]
  }

  shoot(b,root,u,v,hue){
    const start=b.to(root),du=sub(b.to(add(root,u)),start),dv=sub(b.to(add(root,v)),start)
    this.centers.push(start[0],start[1],-start[2])
    this.u.push(du[0],du[1],-du[2])
    this.v.push(dv[0],dv[1],-dv[2])
    this.hues.push(...hue)
  }

  // A fan of short flowering shoots shares the same parent twig. Outer and
  // upper sprays see more moon, inner buds inherit the shade of the crown.
  fan(b,base,end,count,tone,scale){
    const rand=b.random
    const d=unit(sub(end,base))
    const radial=unit(cross(d,Math.abs(d[1])>.9?[1,0,0]:up))
    const turn=cross(radial,d),phase=rand()*TAU
    const [dark,mid,light]=this.palette
    const blush=colMix(mid,light,.18+.81*rand())
    for(let j=0;j<count;j++){
      const a=phase+j*2.39996+rand()*.37
      const sweep=add(mul(radial,Math.sin(a)),mul(turn,Math.cos(a)))
      const aim=unit(add(d,mul(sweep,j?.45+.72*rand():.14)))
      const root=blend(base,end,j?.22+.77*rand():1)
      const length=(.526+.482*rand())*scale
      const u=mul(aim,length)
      const normal=unit(cross(aim,Math.abs(aim[1])>.94?[1,0,0]:up))
      const right=cross(normal,aim)
      const angle=(rand()-.5)*2.52
      const v=mul(add(mul(right,Math.cos(angle)),mul(normal,Math.sin(angle))),length*.5625)
      const aperture=clamp(.36+.28*aim[1]+.12*(root[1]-3.6)+.28*rand())
      const hue=colMix(dark,blush,.41+.59*aperture)
      const shadeLevel=this.flavor===1?.858:this.flavor===2?.815:1
      this.shoot(b,root,u,v,shade(hue,tone*shadeLevel*(.49+.65*aperture)))
    }
  }

  tree(b,x,v,side,scale=1,turn=.06,near=true,form=''){
    const rand=b.random,special=form==='reach'
    let suspension
    b.frame(x,-.21,v,side>0?PI-turn:turn,()=>{
      const bark=shade([.57,.57,.61],.71+.36*rand())
      const grow=(path,radii,n=5,samples=1,tone=1,parent)=>limb(b,path,radii,n,shade(bark,tone),rand,samples,parent)
      const jitter=(r,y=r)=>radial(rand()*TAU,r*(.34+.66*rand()),(rand()-.5)*y)
      const shift=rand()*TAU,arch=.28+.33*rand(),lean=(rand()-.4)*.43
      // A spreading root flare, a compressed elbow, then two competing leaders.
      // All small offsets are tree-local, so opposite banks have independent forms.
      const axis=[[-.07,-.31,0],[0,.15,.02],[.084,.47,-.035],[.23,.98,.065],[.24,1.32,.09],
        [.105,1.82,.16],[.14,2.17,.04],[-.12,2.46,.11],[-.07,2.88,.11],[.03,3.22,0],
        [.06,3.57,.04],[.12,3.98,.19],[-.27,4.47,.38],[-.1,4.96,.47]]
      for(let i=2;i<axis.length;i++){
        const t=i/axis.length
        axis[i][0]+=Math.sin(shift+t*7.71)*arch*clamp(3*t)+lean*t
        axis[i][2]+=Math.sin(shift*.73+t*8.63)*.36*clamp(3*t)
      }
      const gauge=.89+.19*rand()
      const width=[.87,.71,.568,.472,.418,.403,.44,.406,.342,.293,.251,.196,.143,.087].map(r=>gauge*r)
      const trunk=grow(axis,width,near?20:15,2)
      for(let i=0;i<7;i++){
        const aim=radial(i*TAU/7+.54*rand(),.81+rand()*.55,0)
        const p=axis[i%2?3:4]
        grow([p,add(mul(aim,.43),[0,.62,.05]),add(mul(aim,.76),[0,.34,0]),add(aim,[0,.215,.05]),mul(aim,1.28)],
          [.172,.194,.14,.074,.013],6,1,.82,trunk)
      }
      const tips=(start,d,r,tone,size=1)=>{
        const end=add(start,d),p=add(blend(start,end,.41),jitter(.097)),q=add(blend(start,end,.78),jitter(.087))
        grow([start,p,q,end],[r,r*.74,r*.39,.005],4,1,.83)
        const density=near?5:4
        if(rand()<.85)this.fan(b,p,q,density-1,tone*.81,size*.79)
        this.fan(b,q,end,density,tone,size)
        if(rand()<.74){
          const spur=add(p,radial(azimuth(d)+1.32*(rand()<.5?1:-1),.19+rand()*.37,rand()*.44-.12))
          grow([p,add(blend(p,spur,.57),jitter(.058)),spur],[r*.49,r*.38,.003],3)
          if(rand()>.25)this.fan(b,p,spur,3,tone*.97,size*.7)
        }
      }
      const fork=(start,d,r,tone,airy=false)=>{
        const end=add(start,d),angle=azimuth(d)
        const p=add(blend(start,end,.28),jitter(.171)),q=add(blend(start,end,.64),jitter(.151))
        grow([start,p,q,end],[r,r*.81,r*.56,r*.21],5)
        for(let j=0;j<3;j++){
          const a=angle+(j-1)*(.69+.79*rand())+.28*(rand()-.5)
          const h=(j===1?-.29:.11)+.64*rand()
          const stretch=.52+.56*rand()
          tips([p,end,q][j],radial(a,stretch,h),r*.43,tone*(j===0?.78:1),airy?1.15:1)
        }
        if(rand()<.62)this.fan(b,p,q,near?5:3,.61*tone,.85)
      }
      const leader=(start,d,r,tone)=>{
        const end=add(start,d),angle=azimuth(d)
        const p=add(blend(start,end,.29),add(jitter(.217),[0,.121,0]))
        const q=add(blend(start,end,.58),jitter(.281))
        const e=add(blend(start,end,.83),jitter(.179))
        grow([start,p,q,e,end],[r,r*.81,r*.62,r*.40,r*.178],r>.137?8:6,2,1,trunk)
        for(let i=0;i<4;i++){
          const t=angle+[-1.22,.71,-.38,.13][i]+.84*(rand()-.5)
          fork([p,q,e,end][i],radial(t,.68+rand()*.89,rand()*.91+.06),r*(i<2?.43:.31),tone*(.8+i*.099))
        }
      }
      // Build a low sheltered crook for the lamp, and the flat, outstretched
      // flowering bough seen by the combat camera at the far corner.
      const moth=special&&this.flavor===1
      const elbow=special?[2.42,moth?4.05:3.92,.32]:[2.05,4.06,.08]
      const d=special?(moth?1.28:1.05):.89
      const collar=blend(axis[7],[1.34,3.47,.132],.43)
      const low=[axis[7],collar,[1.21,3.62,.15],[1.63,3.74,.11],elbow,
        add(elbow,[.63*d,.164,.094]),add(elbow,[1.01*d,.012,.263]),add(elbow,[1.44*d,.068,.377])]
      grow(low,[.248,.201,.151,.112,.071,.048,.035,.014],9,2,1,trunk)
      suspension=b.to(elbow)
      fork(low[3],[.81,.92,-.43],.088,.89)
      fork(low[5],[.79,.39,.51],.061,1.11,special)
      tips(low[6],[.71,.165,-.42],.049,1.16,special?1.22:1)
      tips(low[7],[.59,-.19,.22],.023,1.34,special?1.29:1)
      if(special){
        fork(low[6],[.65,.61,.14],.048,1.19,true)
        tips(low[4],[.91,moth?-.48:-.13,.36],.041,1.02)
      }
      const arms=[
        [6,[-1.75,1.71,-1.17],.183,.93],
        [9,[.58,1.01,-2.26],.136,.91],
        [10,[.14,1.42,2.22],.158,1.0],
        [12,[-1.62,1.26,.2],.112,1.05],
        [13,[1.11,.94,.44],.091,1.17]
      ]
      for(const [i,d,r,tone] of arms)leader(axis[i],add(d,jitter(.525)),r,tone)
      if(moth){
        const arm=[low[3],[2.07,4.09,.26],[2.45,4.43,.19],[2.7,4.76,.36],[3.27,4.87,.53]]
        grow(arm,[.102,.084,.061,.037,.012],6,2)
        fork(arm[3],[.74,.64,.19],.049,.89,true)
        tips(arm[2],[.91,.07,-.09],.031,.86,1.08)
        const twig=[low[3],[2.22,3.87,.21],[2.82,3.74,.35],[3.32,3.77,.12]]
        grow(twig,[.06,.046,.035,.019],5)
        tips(twig[3],[.71,-.07,.18],.026,1.35,1.26)
        tips(arm[2],[.62,.17,.45],.029,.93,1.06)
        tips(low[3],[.46,-.18,.28],.035,.79,1.22)
        tips(low[6],[.39,-.32,.21],.035,1.07,1.16)
        const tip=[3.89,3.94,.32]
        grow([twig[3],tip],[.014,.004],4)
        this.fan(b,twig[3],tip,13,1.39,1.26)
        this.fan(b,arm[2],arm[3],15,.86,1.14)
      }else if(special){
        this.fan(b,low[5],low[6],9,1.03,1.14)
        this.fan(b,low[6],low[7],8,1.16,.96)
      }
      if(special){
        // The exposed, full-sized flowers on the pendant tips catch the moon.
        // Keep the stems in the same wind field as their parent.
        this.shoot(b,low[7],[.91,-.29,.08],[.15,.507,.032],shade(0xffe1da,1.53))
        this.shoot(b,low[7],[.73,-.52,-.27],[.303,.396,.134],shade(0xffbdbd,1.42))
        this.shoot(b,low[6],[.97,-.17,.46],[.13,.558,-.097],shade(0xffe8e2,1.64))
      }
    },scale)
    return suspension
  }
  // Share the parry petal's folded, notched outline. Static petals collect
  // along the rail. Falling ones begin on real flowers and tumble in a breeze.
  petals(b,half,length,count=420) {
    const rand=b.random, fallCount=[133,184,121,159][this.flavor]
    const g=petalGeometry()
    const offset=[],motion=[],tint=[]
    for(let i=0;i<count+fallCount;i++) {
      const size=.031+rand()*.043
      const phase=rand()
      if(i<count) {
        const edge=rand()**2.34,x=(i%2?1:-1)*(half-.4-edge*half*.811)
        offset.push(x,.019+rand()*.004,-.48-rand()*(length-1.14),size)
        motion.push(phase,0,rand()*TAU,0)
      }else{
        const j=Math.floor(rand()*this.centers.length/3)*3
        const [x,y,z]=this.centers.slice(j,j+3)
        const carry=(.45+rand()**1.52)*Math.abs(x)*.83
        offset.push(x,y,z,size*(.75+.33*rand()))
        motion.push(phase,(.076+.058*rand())*(this.flavor===1?1.34:1),rand()*TAU,-Math.sign(x)*carry)
      }
      tint.push(...shade(this.palette[i%3],.68+rand()*.51))
    }
    g.instanceCount=count+fallCount
    for(const [key,values,n] of [['bud',offset,4],['motion',motion,4],['pigment',tint,3]]) {
      g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),n))
    }
    const max=half+10,pad=this.flavor===0?13:7
    g.boundingBox=new T.Box3(new T.Vector3(-max,-.3,-length-pad),new T.Vector3(max,17,pad))
    g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
    const material=new T.ShaderMaterial({
      side:T.DoubleSide,
      uniforms:this.mats.frame,
      vertexShader:`
        uniform float clock,haze,sun;
        uniform vec3 primary,moonDir;
        attribute vec4 bud,motion;
        attribute vec3 pigment;
        varying vec2 st;
        varying vec3 col;
        varying float fog;
        mat2 turn(float a) {
          float c=cos(a),s=sin(a);
          return mat2(c,s,-s,c);
        }
        void main(){
          vec3 center=bud.xyz,leaf=position;
          float scale=bud.w;
          float angle=motion.z;
          float tilt=1.57;
          if(motion.y>0.){
            float t=fract(clock*motion.y+motion.x);
            float gust=1.08*sin(motion.z+clock*.64)+.33*sin(t*14.64);
            center.x+=motion.w*t+.71*sin(t*9.11+motion.z)+gust*t;
            center.y=mix(bud.y,.043,t)+.53*sin(t*18.62)*t*(1.-t);
            center.z+=1.04*sin(t*10.12+motion.z)+2.81*t*gust;
            float roll=t*14.27+motion.z+gust*.85;
            leaf.xy=turn(roll)*leaf.xy;
            tilt+=sin(roll*1.83)*1.36;
            angle+=roll*1.831;
            scale*=smoothstep(0.,.087,t)*(1.-smoothstep(.87,1.,t));
            // A close orbit can cross the drifting petals. Taper each
            // whole petal before it can obscure the blades or a face.
            float depth=-(modelViewMatrix*vec4(center,1.)).z;
            scale*=smoothstep(.47,1.24,depth);
          }
          vec3 n=vec3(0.,0.,1.);
          leaf.yz=turn(tilt)*leaf.yz;
          n.yz=turn(tilt)*n.yz;
          leaf.xz=turn(angle)*leaf.xz;
          n.xz=turn(angle)*n.xz;
          vec4 w=modelMatrix*vec4(center+scale*leaf,1.);
          float incidence=abs(dot(mat3(modelMatrix)*n,moonDir));
          float exposure=motion.y>0.?.84:.54;
          col=exposure*pigment*(vec3(.19,.26,.34)+vec3(.34,.32,.29)*sun*incidence);
          col*=1.-.64*exp(-5.81*dot(primary-w.xyz,primary-w.xyz));
          st=uv;
          fog=1.-exp(-max(0.,length(cameraPosition-w.xyz)-10.)*haze);
          gl_Position=projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader:`
        varying vec2 st;
        varying vec3 col;
        varying float fog;
        uniform vec3 mist;
        void main(){
          float vein=exp(-abs(st.x)*11.)*(1.-st.y);
          vec3 color=col*mix(vec3(.69,.28,.41),vec3(1.),smoothstep(.03,.94,st.y));
          color+=col*(.14*vein+.27*pow(abs(st.x),3.));
          gl_FragColor=vec4(mix(color,mist,fog),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    })
    const petals=new T.Mesh(g,material)
    petals.userData.skipReflection=true
    petals.name='Petals caught on the breeze'
    return petals
  }
  finish(){
    return blossoms(this.mats,this.centers,this.u,this.v,this.hues)
  }
}

// Per-bank station, scale, lean and the purpose of the lowest branch. Leave a
// window behind the combatants. Frame the gate with the terminal branchlets.
const gardens=[
  [[[.066,.91,.29],[.82,.972,-.24]],[[.051,1.46,-1.30],[1.041,1.524,1.39,'reach']]],
  [[[.144,1.07,.23,'lamp'],[.605,1.02,-.44,'reach']],[[.087,.93,.24],[.477,1.17,-.17,'lamp'],[.709,.94,.53]]],
  [[[.15,.939,-.08],[.608,1.167,-.059]],[[.19,1.15,.36,'lamp'],[.631,1.16,.41]]],
  [[[.142,1.12,.04,'lamp'],[.656,1.17,.37]],[[.175,1.04,.18],[.715,1.06,-.33,'reach']]]
]
export function garden(b,s,flavor,silkLamp){
  const half=s.w/2,trees=new Orchard(b.mats,flavor)
  const prev=b.random
  b.random=seed(14827+s.id*1503)
  const rand=b.random
  for(const sign of [-1,1]){
    // At the Court of First Bloom, root the two framing boughs on a
    // projecting spur. The trunks then flank the courier's airborne cut.
    const ledge=flavor===0&&sign===1
    if(ledge){
      b.box('stone',0x443534,half+1.45,-.556,s.l*.545,3.23,.96,s.l*1.127)
      for(const v of [1.42,s.l+1.07]){
        b.rod('hill',0x343c41,[half-3.4,-16,v*.73+3.1],[half+1.24,-1.12,v],3.31,8,2.29)
        b.ball('hill',0x283e38,half+1.45,-.43,v,2.16,.68,2.22,9,5)
      }
    }else b.box('stone',0x443534,sign*(half+1.29),-.556,s.l*.49,2.89,.96,s.l*.938)
    for(let j=0;j<26;j++){
      let x=sign*(half+1.03+rand()*1.45),v=1.57+rand()*(s.l-3.85)
      if(v>s.l*.38-1.96&&v<s.l*.56+1.96)x+=sign*.94
      const tone=colMix(0x142939,0x466142,rand())
      b.ball('hill',tone,x,-.12,v,.36+rand()*.83,.32+rand()*.566,.603+rand()*.828,7,4)
    }
    for(const [t,scale,turn,form] of gardens[flavor][sign>0?1:0]){
      const hook=trees.tree(b,sign*(half+1.24),s.l*t,sign,scale,turn,scale>=1,form)
      if(form!=='lamp')continue
      const drop=.72+.17*rand()
      b.rod('wood',DARK,hook,add(hook,[0,-drop,0]),.019,6)
      const p=add(hook,[0,-drop-.37,0])
      silkLamp(b,...p,.341,flavor!==1,true)
      b.light(...p,4.63,1.02)
    }
  }
  const result=[trees.finish(),trees.petals(b,half,s.l,flavor===3?511:377)]
  b.random=prev
  return result
}
