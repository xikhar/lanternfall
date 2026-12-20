import * as T from 'three'
import {clamp,mix,height,canopy,PI,stallLevel,marketPlan} from './route.js'
import {shade,colMix,add} from './batch.js'
import {BLACK,BRONZE,BLOOD,CEDAR,DARK,GOLD,rail} from './kit.js'
import {pucker,panelUV} from './market-cloth.js'

// The beams, lamp cords, flags and even the landing cloth share the deck's frame.
// Width is measured across a barge, station from stem to stern.
const colours=[
  [0xc73d32,0xab2925,0xf9e8d2,0x781924,0xffbf72],
  [0x8f221d,0xd1452d,0xf8e2c0,0x226158,0xffca74],
  [0x842036,0xb03428,0xf2ddca,0x602752,0xe89d71],
  [0xcb4328,0xab2324,0xf5e8d1,0x204768,0xffdf87]
]
const ink=0x1a0d0b,oak=0x834328,rope=0xa67543
const palette=s=>colours[s.tint|0]||colours[0]
export {marketPlan}

// One transparent batch gives small movable props a soft shadow on their host
// surface without allocating a full shadow map for each of the market lamps.
export class Imprints{
  constructor(){
    this.p=[];this.i=[];this.q=[]
  }
  add(x,y,v,rx,rz,alpha=.67){
    const base=this.p.length/3
    for(const [u,w] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      this.p.push(x+u*rx,y+.004,-v+w*rz)
      this.q.push(u,w,alpha,0)
    }
    this.i.push(base,base+2,base+1,base+2,base,base+3)
  }
  // The outer lamps cast tapered shadows across each rug. Local coordinates
  // keep the projected contact patches attached to the moving deck and props.
  stroke(x,z,tx,tz,y,width,opacity){
    let dx=tx-x,dz=tz-z,d=Math.hypot(dx,dz)
    if(d<.004)return
    const base=this.p.length/3
    for(const [u,t] of [[-1,0],[1,0],[1,1],[-1,1]]){
      const w=u*width*(.66+.73*t)/d
      this.p.push(x+dx*t-dz*w,y+.006,-z-dz*t-dx*w)
      this.q.push(u,t,opacity,1)
    }
    this.i.push(base,base+2,base+1,base+2,base,base+3)
  }
  attach(group){
    if(!this.i.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('print',new T.Float32BufferAttribute(this.q,4))
    g.setIndex(this.i)
    const m=new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`
        attribute vec4 print;
        varying vec4 loc;
        void main() {
          loc=print;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec4 loc;
        void main() {
          float d=dot(loc.xy,loc.xy);
          float weight=loc.z*(.64*exp(-5.4*d)+.36*(1.-smoothstep(.01,.92,d)));
          float penumbra=(1.-smoothstep(.24,.99,abs(loc.x)))*(1.-smoothstep(.05,.97,loc.y));
          weight=mix(weight,loc.z*penumbra,loc.w);
          gl_FragColor=vec4(.013,.002,.006,weight);
        }`
    })
    const o=new T.Mesh(g,m)
    o.name='Lamp shadows'
    group.add(o)
  }
}
function nail(b,x,y,z,r=.014){
  // Flush nail heads need only their visible face, even in the foreground.
  const p=i=>[x+Math.sin(i*PI/3)*r,y+.003,z+Math.cos(i*PI/3)*r]
  b.quad('dark',BLACK,p(0),p(1),p(2),p(3))
  b.quad('dark',BLACK,p(3),p(4),p(5),p(0))
}

// Each stave has its own length, stain, planed lip and grain origin. Across the
// aisle, longitudinal timber is let into transverse ledgers every few metres.
function board(b,x0,x1,z0,z1,y0,y1,colour,across=false,pegs=0){
  const w=x1-x0,d=z1-z0,rand=b.random
  if(d<.023||w<.023)return
  const gap=.006+rand()*.003
  const l=x0+gap,r=x1-gap,v=z0+gap,t=z1-gap
  const a=[l,y0,v],c=[l,y1,t],e=[r,y1,t],f=[r,y0,v]
  const uv=[(across?w:d)*(.68+.24*rand()),(across?d:w)*(.73+.27*rand()),2*rand(),2*rand()]
  const points=across?[f,a,c,e]:[a,c,e,f]
  const base=shade(colour,.79+.41*rand())
  const dim=shade(base,.81),lit=shade(base,1.05)
  b.quad('wood',[dim,base,lit,base],...points,uv)
  const rim=[[-gap,-.009,-gap],[-gap,-.009,gap],[gap,-.009,gap],[gap,-.009,-gap]]
  const ring=[a,c,e,f]
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    const p=ring[i],q=ring[j]
    b.quad('wood',shade(base,[.28,.67,1.13,.38][i]),p,q,add(q,rim[j]),add(p,rim[i]))
  }
  if(pegs){
    for(let x of [l+.039,r-.039])nail(b,x,y0+.001,v+.057,.0125)
    if(pegs===2)for(let x of [l+.039,r-.039])nail(b,x,y1+.001,t-.057,.0125)
  }
}

// Flush cargo hatch. Leave the real boards showing through the central
// opening and sink dull iron rings into the forward timber.
function hatch(b,z){
  const edge=.856,l=1.07
  function cut(x0,x1,z0,z1,c,across=false,h=.038){
    const a=[x0,h,z0],e=[x1,h,z0],d=[x1,h,z1],f=[x0,h,z1]
    b.quad('wood',c,...(across?[a,e,d,f]:[a,f,d,e]))
  }
  for(const q of [-1,1]){
    const h=q*edge,x=h-q*.104
    cut(h+q*.021,x-q*.013,z-l,z+l,0x3c211a)
    cut(h,x,z-l,z+l,[0x6c3622,0x76432b,0x8e5433,0x975939],false,.041)
    const v=z+q*l
    cut(-edge-.022,edge+.022,v+q*.024,v-q*.21,0x2f1b14,true,.042)
    cut(-edge,edge,v,v-q*.193,[0x65361c,0x6b3921,0x8c4f32,0x834327],true,.045)
    for(const side of [-1,1])nail(b,side*(edge-.057),.045,v-q*.084,.016)
    const cx=q*.573,cv=z-l+.099
    cut(cx-.079,cx+.079,cv-.071,cv+.073,0x281411,true,.047)
    const pt=(a,r)=>[cx+r*Math.cos(a),.050,cv+r*Math.sin(a)]
    for(let j=0;j<10;j++){
      const a=j*PI/5,d=(j+1)*PI/5
      b.quad('metal',j<5?0x865533:0x604732,pt(a,.055),pt(a,.037),pt(d,.037),pt(d,.055))
    }
    b.box('metal',0x634722,cx,.052,cv-.048,.047,.011,.029)
  }
}

function afterdeck(b,s,begin){
  const W=s.w*.5,channel=1.25
  const step=s.l-begin
  const stations=16
  const floor=v=>height(s,0,v,0)
  for(let j=0;j<stations;j++){
    const a=begin+step*j/stations,v=begin+step*(j+1)/stations
    const h=floor(a),h2=floor(v)
    const out0=mix(W-.15,W*.765,clamp((a-begin-2)/6))
    const out1=mix(W-.15,W*.765,clamp((v-begin-2)/6))
    // Seven worn lengths form the actual sloping landing, flush with collision.
    for(let k=0;k<7;k++){
      let x=mix(-channel,channel,k/7),r=mix(-channel,channel,(k+1)/7)
      const u=x+.006,e=r-.006
      const stain=shade(0x996849,.75+.23*Math.sin(k*11.34))
      const shadow=shade(stain,.63),edge=shade(stain,1.21)
      b.quad('wood',[shadow,shadow,edge,edge],[u,h+.014,a],[u,h2+.014,v],[e,h2+.014,v],[e,h+.014,a],[(v-a)*.61,(r-x)*.93,a*.61,k*.532])
      b.quad('wood',0x321a0e,[x,h+.004,a],[x,h2+.004,v],[u,h2+.014,v],[u,h+.014,a])
      b.quad('wood',0x422416,[e,h+.014,a],[e,h2+.014,v],[r,h2+.004,v],[r,h+.004,a])
      if(j===0||j===7||j===14)nail(b,x+.055,h+.014,a+.019)
    }
    for(let sign of [-1,1]){
      const e=sign*channel,u=sign*out0,f=sign*out1
      b.quad('wood',shade(0x774331,.71+b.random()*.34),[e,h+.011,a],[u,h+.011,a],[f,h2+.011,v-.015],[e,h2+.011,v-.015])
      // Edge flashing and small ladder-like steps to either side.
      b.beam('wood',0x472214,[e,h+.038,a],[e,h2+.038,v],.127,.063)
      const zh=Math.min(.124,(h2-h)*.84)
      b.quad('dark',BLACK,[e,h,a],[u,h,a],[u,h+zh,a],[e,h+zh,a])
      if(h2>h+.044){
        b.quad('wood',j<5?0x733d24:0x562915,[e,h+zh,a],[u,h+zh,a],[f,h2+.018,v-.017],[e,h2+.018,v-.017])
        b.beam('wood',j<5?0x985333:0x572913,[e,h+zh-.006,a],[u,h+zh-.006,a],.085,.043)
        if(j<5)b.beam('metal',BRONZE,[e,h+zh+.019,a+.009],[u,h+zh+.019,a+.009],.027,.016)
      }
    }
  }
  // Split the curved stern post to keep the straight-ahead grapple lane open.
  for(const side of [-1,1]){
    const x=Math.max(3.90,W*.729)*side
    const tall=side===(s.tint%2?1:-1)
    const outline=[[0,.19],[.22,.34],[.47,.49],[.73,.89],[.89,1.24],[.957,tall?1.96:1.52],[1,tall?3.37:1.82]]
    let A,B,C,D,E
    for(let [t,rise] of outline){
      const v=begin+step*t,y=floor(v),u=x+side*(1-t)*.89
      const top=[u,y+rise,v],low=[u,y+.006,v],outer=add(top,[side*.24,0,0])
      const inner=add(top,[-side*.045,-.157,0]),bottom=add(low,[side*.24,0,0])
      if(A){
        b.quad('wood',0x592c20,A,top,low,B)
        b.quad('wood',DARK,C,outer,bottom,E)
        b.beam('wood',0x67301c,A,top,.292,.164)
        b.beam('metal',BRONZE,add(A,[0,.085,0]),add(top,[0,.085,0]),.322,.036)
        b.beam('metal',0xc58f45,D,inner,.053,.066)
        b.beam('wood',DARK,add(B,[0,.048,0]),add(low,[0,.048,0]),.144,.115)
        if(t>.47){
          let q=add(inner,[side*-.033,-.255,0])
          b.rod('metal',0xb8803a,q,add(q,[-side*.032,0,0]),.055,6,.036)
        }
      }
      A=top;B=low;C=outer;D=inner;E=bottom
    }
    b.rod('metal',GOLD,A,add(A,[0,.22,.06]),.164,8,.093)
    b.ball('metal',BRONZE,...add(A,[0,.24,.06]),.121,.126,.121,8,4)
    // Outboard quarter timbers wrap the lip without blocking a late jump.
    const join=[3.816*side,1.53,s.l-.18]
    const shoulder=[x,2.39,s.l-.04]
    b.beam('wood',DARK,join,shoulder,.22,.23)
    b.beam('metal',BRONZE,add(join,[0,.108,0]),add(shoulder,[0,.125,0]),.24,.056)
    b.box('wood',0x45221b,x,(A[1]+1.42)/2,s.l-.036,.231,A[1]-1.397,.212)
    for(let k of [-1,1]){
      b.beam('metal',0xd39d51,[x+k*.105,2.116,s.l-.146],[x+k*.105,A[1],s.l-.146],.027,.038)
    }
    b.quad('fret',0xcb9551,[x-.105,2.417,s.l-.147],[x-.105,A[1]-.047,s.l-.147],
      [x+.105,A[1]-.047,s.l-.147],[x+.105,2.417,s.l-.147],[5,.36,0,.32])
    b.box('metal',BRONZE,x,2.415,s.l-.036,.314,.093,.294)
    b.box('metal',BRONZE,x,A[1]-.066,s.l-.036,.312,.069,.29)
  }
}

export function deck(b,s,contacts){
  const W=s.w*.5,L=s.l,begin=L-8,front=4.3
  const channel=1.54,width=channel*2/9
  const plankShade=s.tint===1?0xa56a42:0x9f6341
  let base=front
  const fields=Math.max(1,Math.round((begin-front)/4.18))
  for(let j=0;j<fields;j++){
    let z=mix(front,begin,(j+1)/fields)
    const end=z-(j===5?.327:.254)
    for(let k=0;k<9;k++){
      const x=-channel+width*k
      const split=k%3===j%3||b.random()>.68
      const m=split?mix(base,end,.28+b.random()*.49):end
      const d=height(s,x,base,0)+.014
      board(b,x,x+width,base,m,d,.034,plankShade,false,k%2?1:0)
      if(split)board(b,x,x+width,m,end,.034,.034,plankShade,false,2)
    }
    board(b,-1.71,1.71,end,z,.056,.056,j===5?0x653321:0x764127,true)
    if(j===4||j===5){
      const at=(base+end)*.5
      b.quad('dark',0x38211c,[-1.56,.037,at-.145],[1.56,.037,at-.145],[1.56,.037,at+.145],[-1.56,.037,at+.145])
      b.quad('wood',[0x754126,0x7b4026,0x92532e,0x985f3c],[-1.56,.044,at-.12],[1.56,.044,at-.12],[1.56,.044,at+.12],[-1.56,.044,at+.12],[2.41,.244,j*.59,0])
      for(let x of [-1.43,1.43])nail(b,x,.044,at,.017)
    }
    b.quad('wood',0x492016,[-1.7,.022,end],[1.7,.022,end],[1.7,.056,end],[-1.7,.056,end])
    for(let x of [-1.41,1.41])nail(b,x,.057,z-.116,.019)
    for(let q of [-1,1]){
      board(b,Math.min(q*channel,q*1.71),Math.max(q*channel,q*1.71),base,end,.048,.048,0x734026)
      for(let k=0;k<11;k++){
        const a=mix(base,z,k/11),v=mix(base,z,(k+1)/11)
        const w=Math.min(1,.042+Math.sin(clamp(a/9)*PI*.5))*(W-.19)
        board(b,Math.min(q*1.71,q*w),Math.max(q*1.71,q*w),a,v,.033,.033,0x83442a,true)
      }
    }
    if(j===3||j===6)hatch(b,(base+end)*.5)
    base=z
  }
  for(let q of [-1,1]){
    rail(b,(W-.13)*q,.15,8.8,Math.max(1,L-17),.93,1,DARK)
    // Freight hidden below the landing canopy fills out the silhouette in flight.
    if(s.landing==='silk')for(let j=0;j<6;j++){
      const v=8.81+j*.91
      const x=q*(W-.79-.16*Math.sin(j))
      const h=.48+b.random()*.53
      b.box('wood',0x77391d,x,h/2+.035,v,.83,h,.84)
      for(let side of [-1,1]){
        b.box('wood',0xbc7e4a,x,h+.035,v+side*.346,.866,.066,.064)
        b.box('wood',0x9b5d34,x-q*.432,h*.5+.058,v+side*.346,.054,h,.064)
      }
      b.beam('wood',0x9d5d2c,[x-q*.465,.087,v-.32],[x-q*.465,h,v+.32],.052,.064)
      contacts.add(x,.033,v,.85,.67)
    }
  }
  afterdeck(b,s,begin)
}

// A light paper box inside a timber cage. Narrow red seams reveal the
// four facets even at a distance, while a brass cap catches the moon.
function boxLamp(b,x,y,v,r,top,turn=0){
  const h=r*1.45,post=.019,lo=-h+.024,hi=h-.021
  b.frame(x,y,v,turn,()=>{
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]]
    for(let j=0;j<4;j++){
      const [a,z]=corners[j],[e,f]=corners[(j+1)%4]
      const key=j%2?.91:1.17
      const bright=shade(0xffcf7a,key*1.08),red=shade(0xda5716,key*.82)
      // Set the paper into the open span of the cage. Covering even half
      // a post with paper made the corner alternate between dark and lit.
      const u=a===e?r:r-post*.5,w=z===f?r:r-post*.5
      for(const y of [lo,hi]){
        b.quad('light',[red,red,bright,bright],[a*u,y,z*w],[e*u,y,f*w],[e*u,0,f*w],[a*u,0,z*w])
      }
      // Corner fillets cover the two exposed sides of the paper cage.
      const u1=a*(r+.5*post),u0=a*(r-.5*post),w1=z*(r+.5*post),w0=z*(r-.5*post)
      b.quad('wood',DARK,[u0,lo,w1],[u1,lo,w1],[u1,hi,w1],[u0,hi,w1])
      b.quad('wood',DARK,[u1,lo,w1],[u1,lo,w0],[u1,hi,w0],[u1,hi,w1])
      const top=r*1.31
      b.quad('wood',BLOOD,[a*top,h+.021,z*top],[e*top,h+.021,f*top],[e*.041,h+.114,f*.041],[a*.041,h+.114,z*.041])
    }
    b.box('wood',DARK,0,h,0,r*2.68,.042,r*2.68)
    b.box('wood',DARK,0,-h,0,r*2.31,.048,r*2.31)
    b.box('metal',BRONZE,0,-h-.024,0,r*2.39,.015,r*2.39)
    b.lathe('metal',BRONZE,0,h+.096,0,[[0,.042],[.057,.031],[.069,.008]],6)
  })
  if(top>y+h+.12)b.rod('dark',ink,[x,y+h+.125,v],[x,top,v],.008,4,.008,false)
  const flicker=.91+.23*Math.cos(3.5*x+.734*v)
  b.light(x,y,v,r*20.6,2.68*flicker)
  b.glow(x,y,v,r*10.6,0xff7823,1.39*flicker)
}
function post(b,contacts,x,z,high,ground){
  const r=.055
  b.rod('wood',0x9a6239,[x,ground,z],[x,high,z],r*1.18,8,r*.86)
  b.rod('wood',DARK,[x,ground,z],[x,ground+.17,z],.078,7,.071,false)
  for(let h of [ground+.19,1.14,2.04,3.04,3.12,high-.21]){
    b.rod('wood',h===3.04||h===3.12?rope:0x65351e,[x,h-.03,z],[x,h+.015,z],r*1.25,7,r*1.29,false)
  }
  contacts.add(x,ground,z,.28,.23)
}
function arch(b,s,x,z,v,shadeIndex,first,last,underRoom,nextRoom){
  const q=Math.sign(x),c=(z+v)*.5
  const shadeColour=shade(palette(s)[shadeIndex],.9+.135*Math.sin(z*2.21+q))
  const left=2.448,right=Math.min(5.35,s.w*.5)
  b.rod('wood',0xb9814c,[left*q,3.09,z-.17],[left*q,3.09,v+.19],.042,7)
  b.rod('wood',0x874223,[q*right,3.06,z-.09],[q*right,3.06,v+.06],.04,6)
  b.rod('wood',0x9a5b32,[left*q,3.1,z],[q*right,3.1,z],.045,6)
  if(last)b.rod('wood',0x9a5b32,[left*q,3.1,v],[q*right,3.1,v],.045,6)
  b.rod('wood',oak,[left*q,2.49,z],[q*left,3.11,z+.55],.027,6)
  b.rod('wood',oak,[left*q,2.49,v],[q*left,3.11,v-.55],.027,6)
  // Two tiny pegs retain the lantern wire as it sags between poles.
  const pts=[]
  for(let i=0;i<=8;i++){
    const t=i/8
    pts.push([q*(2.83+.03*Math.sin(t*PI)),3.09-.275*Math.sin(t*PI),mix(z,v,t)])
  }
  b.cable('dark',ink,pts,.013,4)
  for(let vtx of [2,6]){
    let [u,y,w]=pts[vtx]
    boxLamp(b,u,y-.366+b.random()*.104+.114*Math.sin(w*7.54+q),w,.077+.022*b.random(),y,q*(-.28+b.random()*.39))
  }
  boxLamp(b,q*4.61,2.34+.13*Math.sin(c),c+.44,.082,3.37,.51)
  // A sun-bleached hem and narrow dark seam sit along each folded awning.
  const nx=9,nv=20,rows=[]
  for(let i=0;i<=nx;i++){
    const u=i/nx,sin=Math.sin(PI*u),row=[]
    for(let j=0;j<=nv;j++){
      const t=j/nv,wave=Math.sin(t*PI)
      // A cabin interrupts the high run of awnings. Finish each bay at
      // its actual support station so a lower panel never protrudes into
      // the adjacent higher bay. Secure both ends against lateral drift.
      const station=mix(first?z-.024:z+.0001,last?v+.032:v-.0001,t)
      const y=stallLevel((station+.024-z)/(v-z+.056),u,underRoom)+.016*pucker(u,t)*wave
      const wind=(.019+.009*sin)*wave
      const p=[q*mix(2.341,right+.11,u),y,station]
      row.push({p,wind,tint:shade(shadeColour,.79+.137*Math.sin(PI*t*7+u*.64)+.15*wave)})
    }
    rows.push(row)
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nv;j++){
    const f=[rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1]]
    b.quad('silk',f.map(e=>e.tint),...f.map(e=>e.p),panelUV(i,j,nx,nv),f.map(e=>e.wind))
  }
  if(!last){
    for(let i=0;i<nx;i++){
      const edge=j=>[rows[j][nv].p[0],stallLevel(.0241/(v-z+.056),j/nx,nextRoom),v+.0001]
      b.quad('silk',shade(shadeColour,.47),rows[i][nv].p,rows[i+1][nv].p,edge(i+1),edge(i))
    }
  }
  for(const row of [rows[0],rows[nx]]){
    const inner=row===rows[0],pole=q*(inner?2.49:5.09)
    for(let j of [0,nv]){
      const join=row[j].p,at=j?v:z
      b.rod('wood',rope,join,[pole,join[1]+.112,at],.024,5,.019,false)
      if(!j||last){
        b.rod('wood',0x966034,[pole,join[1]+.055,at],[pole,join[1]+.14,at],.069,6,.067,false)
        b.rod('wood',rope,add(join,[0,-.027,j?-.25:.25]),[pole,join[1]+.092,at],.015,4,.018,false)
      }
    }
    const hem=j=>{
      const p=row[j].p,prev=row[Math.max(0,j-1)].p,next=row[Math.min(nv,j+1)].p
      const swell=Math.sin(PI*j/nv)
      return [p[0]-.017*q,(p[1]*2+prev[1]+next[1])*.25-.146-.047*swell+.024*Math.sin(j*.89),p[2]]
    }
    for(let j=0;j<nv;j++){
      const {p:a,wind:h}=row[j],{p:e,wind:k}=row[j+1]
      const u=hem(j),r=hem(j+1)
      b.quad('silk',[shadeColour,shadeColour,shade(shadeColour,.53),shade(shadeColour,.53)],a,e,r,u,[1/nv,.154,j/nv,.7],[h,k,k+.029,h+.029])
      b.quad('silk',colMix(shadeColour,0xc9824b,.21),u,r,add(r,[0,-.016,0]),add(u,[0,-.016,0]),null,[h+.029,k+.029,k+.029,h+.029])
    }
  }
}

function streamer(b,z,end,c,depth,skew){
  // Banners are narrow, suspended from four visible bamboo poles. Leave
  // the diving corridor immediately past the landing silk entirely open.
  const n=22,m=12,rows=[]
  // Low lantern spill under the canopy brings out the ridges of the silk.
  b.light(0,3.64,z+depth*.43,3.51,1.46)
  for(let i=0;i<=n;i++){
    const u=i/n,k=Math.sin(PI*u),dx=2*u-1,row=[]
    const y=4.33-.672*k+.057*dx
    for(let j=0;j<=m;j++){
      const t=j/m,wave=Math.sin(t*PI)
      const pleats=Math.cos(PI*t*7+u*1.26-.11*z)
      const flute=.081*pleats*dx*dx+.03*Math.sin(PI*t*3+2.37*u)
      const v=z+depth*(.23*dx*dx+t*(1-.66*dx*dx))+skew*u+.11*k
      const q=wave*(.35+.65*k)
      const p=[dx*2.52,y-.127*q+flute+.026*Math.sin(t*16.-u*7.)*k,v]
      const tint=shade(c,(1.06+.14*k+.24*pleats+.16*Math.sin(t*21.-u*3.))*(.76+.41*wave))
      row.push({p,tint,wind:.045*k+.032*q})
    }
    rows.push(row)
  }
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    const a=[rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1]]
    b.quad('silk',a.map(f=>f.tint),...a.map(f=>f.p),panelUV(i,j,n,m),a.map(f=>f.wind))
  }
  for(let j of [0,m])for(let i=0;i<n;i++){
    const {p:a,wind:h}=rows[i][j],{p:e,wind:k}=rows[i+1][j]
    let u=add(a,[0,-.027,0]),r=add(e,[0,-.027,0])
    b.quad('silk',colMix(c,0xfbc480,.16),a,e,r,u,null,[h,k,k,h])
  }
  for(let side of [-1,1]){
    const [a,d]=side<0?[rows[0][0].p,rows[0][m].p]:[rows[n][0].p,rows[n][m].p]
    for(let p of [a,d]){
      const support=[2.49*side,4.352,p===a?z:end]
      b.rod('wood',rope,p,support,.019,5,.016,false)
      b.rod('wood',rope,add(support,[0,-.053,0]),add(support,[0,.012,0]),.068,7,.068,false)
    }
  }
}
function basket(b,contacts,x,y,z,r,c,fruit=true){
  const wood=0xaa632f
  const scale=r/.26
  b.frame(x,y,z,0,()=>{
    b.lathe('wood',wood,0,0,0,[[0,.163,0x623519],[.084,.202],[.129,.214],[.184,.231],[.2,.228],[.2,.2],[.14,.189,0x4b2719]],12)
    for(let i=0;i<3;i++){
      const rad=[.191,.216,.235][i],h=[.042,.11,.185][i]
      b.lathe('wood',0xd09b59,0,0,0,[[h,rad],[h+.013,rad+.003]],12)
    }
    for(let k=0;k<12;k++){
      const p=(i,r,h)=>[Math.sin(i)*r,h,Math.cos(i)*r]
      const a=k*PI/6
      b.quad('wood',k%2?0x7f3716:0xa85722,p(a,.178,.012),p(a+.054,.178,.012),p(a+.054,.234,.177),p(a,.234,.177))
    }
    b.ball('silk',shade(c,.52),0,.176,0,.213,.073,.207,9,3)
    if(fruit)for(let j=0;j<9;j++){
      const t=j*2.3999,v=.163*Math.sqrt(j/9),u=v*Math.cos(t),w=v*Math.sin(t)
      const rad=.052+.016*b.random(),h=.315-v*.603
      b.ball('jade',shade(c,.84+.44*b.random()),u,h,w,rad,rad*.93,rad,8,5)
      if(j%3===0)b.rod('wood',0x6f6527,[u,h+rad*.81,w],[u+.016,h+rad*1.28,w],.006,4,.004,false)
    }
  },scale)
  contacts.add(x,y,z,r*1.39,r*1.38,.98)
}
function crock(b,contacts,x,y,z,r,c){
  // The inside rolls over a thick rim into a dark, glazed neck.
  b.lathe('jade',c,x,y,z,[[0,.61*r,shade(c,.42)],[r*.13,r*.76],[r*.69,r],[1.14*r,.94*r],[r*1.42,.68*r],[r*1.49,.54*r],[r*1.61,.54*r],[r*1.68,.65*r],[r*1.735,.61*r],[r*1.735,.49*r],[r*1.34,.45*r,ink],[r*.88,.01,ink]],12)
  b.lathe('metal',BRONZE,x,y,z,[[r*1.52,.567*r],[r*1.587,.57*r]],12)
  contacts.add(x,y,z,r*1.39,r*1.39)
}
function parcel(b,contacts,x,y,z,l,c,n){
  for(let j=0;j<n;j++){
    b.frame(x+.028*j,y+.064+j*.115,z+.024*j,.042+b.random()*.12,()=>{
      // Folded fabric, rolled around both long edges. The inset stripe
      // marks the return fold and the two narrow ties compress the stack.
      const corners=[[-.188,.018],[-.158,.056],[.153,.056],[.188,.025],[.186,-.024],[.161,-.056],[-.161,-.056],[-.188,-.022]]
      const point=(i,xx)=>[xx,corners[i][1],corners[i][0]]
      const tint=shade(c,1-.145*j)
      for(let i=0;i<8;i++){
        const k=(i+1)%8
        b.quad('silk',shade(tint,[1,1.12,.84,.62,.68,.41,.65,.91][i]),point(i,-l*.5),point(i,l*.5),point(k,l*.5),point(k,-l*.5))
      }
      for(let k of [-1,1]){
        const u=k*l*.5
        for(let i=0;i<3;i++)b.quad('silk',tint,point(i,u),point(i+1,u),point(6-i,u),point(7-i,u))
        b.box('wood',0xc68b40,k*l*.285,0,0,.022,.124,.39)
      }
      b.quad('silk',shade(c,.43),[-l*.46,-.009,-.189],[l*.46,-.009,-.189],[l*.46,.006,-.189],[-l*.46,.006,-.189])
    })
  }
  contacts.add(x,y,z,l*.9,.28,.81)
}
function tray(b,contacts,x,y,z,c){
  b.box('wood',0x7c3f23,x,y+.052,z,.45,.105,.67)
  for(let k of [-1,1]){
    b.box('wood',0xd5864b,x+.22*k,y+.119,z,.031,.083,.68)
    b.box('wood',0xb87234,x,y+.119,z+.33*k,.45,.083,.032)
  }
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
    let p=z+i*.153-.24,u=x-.137+j*.137
    b.ball('jade',shade(c,.87+b.random()*.27),u,y+.167,p,.058,.071,.061,7,4)
  }
  contacts.add(x,y,z,.39,.51)
}

function counter(b,contacts,x,z,len,y,type,rug){
  const q=Math.sign(x)
  const a=z-len*.5,d=z+len*.5
  for(let u of [x-.365,x+.365])for(let v of [a+.14,d-.14]){
    b.box('wood',0x703c21,u,y/2,v,.076,y,.078)
    b.box('metal',0x7c572d,u,.088,v,.086,.044,.09)
    const at=rug&&Math.abs(u)<3.44?.075:.034
    contacts.add(u,at,v,.22,.23,.81)
    contacts.stroke(u,v,u-q*.217,v+.42*(v<z?-1:1),at,.104,.86)
  }
  for(let u of [x+.358*q,x-.358*q]){
    b.box('wood',0x64311b,u,.25,z,.067,.067,len-.19)
    b.box('wood',0x834427,u,y-.128,z,.08,.108,len-.189)
  }
  for(let v of [a+.08,d-.08]){
    b.box('wood',0x673820,x,y-.1,v,.88,.081,.082)
    b.beam('wood',0x6d3b24,[x-.371*q,y-.383,v],[x+.21*q,y-.11,v],.052,.057)
  }
  if(type%3===1){
    const u=x-q*.388
    b.box('wood',0x5d2019,u,y-.256,z,.039,.37,len-.16)
    const base=u-.023*q
    b.quad('fret',0x5b2815,[base,y-.39,a+.094],[base,y-.39,d-.094],[base,y-.133,d-.094],[base,y-.133,a+.094],[3,.36,0,.32])
    for(let v of [a+.149,z,d-.149]){
      b.box('wood',0x823720,base-.018*q,y-.256,v,.039,.377,.065)
      b.rod('metal',0x805932,[base-.028*q,y-.25,v],[base-.046*q,y-.25,v],.02,6,.018)
    }
    b.box('wood',0x713820,base-.023*q,y-.428,z,.059,.048,len-.13)
  }
  const top=y-.052
  for(let j=0;j<4;j++){
    const u=x-.351+j*.234
    b.box('wood',0x68371e,u,top,z,.232,.1,len)
    b.quad('wood',shade(0xaf6b39,.83+.25*b.random()),[u-.114,y,a],[u-.114,y,d],[u+.114,y,d],[u+.114,y,a],[len*.61,.26,.18*j,.27*j])
  }
  b.box('wood',0xb16539,x-q*.47,y-.05,z,.045,.088,len+.025)
  b.box('metal',BRONZE,x-q*.493,y-.03,z,.007,.012,len-.039)
  contacts.add(x,.034,z,1.08,len*.72,.81)
  if(rug)contacts.add(x-.16*q,.075,z,1.13,len*.59,.84)
}
function wares(b,contacts,z0,z1,q,type,rug,pin){
  const c=(z0+z1)/2,len=z1-z0
  const top=.972+(type%4)*.034,x=q*(3.173+.026*(type%3))
  counter(b,contacts,x,c,len-.328,top,type,rug)
  const rad=Math.min(.30,len*.098)
  const pitch=Math.min(.83,len*.274)
  const cloth=palette({tint:type%4})
  switch(type%6){
    case 0:
      parcel(b,contacts,x,top,c-pitch,.56,0xe1ba86,2)
      crock(b,contacts,x+.021,top,c,.182,0x227768)
      tray(b,contacts,x,top,c+pitch,0xe6b158)
      break
    case 1:
      for(let j of [-1,0,1])basket(b,contacts,x-.086*q,top,c+j*pitch,rad,[0xcc3321,0xe19034,0x9dae3e][j+1])
      break
    case 2:
      for(let j=-2;j<=2;j++)crock(b,contacts,q*(3.08+b.random()*.192),top,c+j*len*.166,.131+.094*b.random(),[0x8ea69a,0x335b50,0xa74a25][(j+2)%3])
      break
    case 3:
      basket(b,contacts,x,top,c-pitch,rad,0xb1521a)
      tray(b,contacts,x,top,c,0xefbd84)
      parcel(b,contacts,x,top,c+pitch,.52,0xcfa36c,3)
      break
    case 4:
      parcel(b,contacts,x,top,c-pitch,.53,cloth[3],3)
      parcel(b,contacts,x-.08*q,top,c,.49,0xe1b878,1)
      parcel(b,contacts,x,top,c+pitch,.61,0xe4ac74,2)
      break
    default:
      tray(b,contacts,x,top,c-pitch,0xda6a2b)
      basket(b,contacts,x,top,c,rad,0xb02f13)
      crock(b,contacts,x,top,c+pitch,.166,0xa27038)
  }
  if(rug){
    const y=.075,u=(1.735+.153*Math.sin(z1*.769+q*1.23))*q,v=3.44*q
    const tone=[type%4?0x993114:0xbd582e,0x15695c,0xb27628,0x1f4560][pin]??0x9b3321
    b.quad('silk',[tone,shade(tone,.64),shade(tone,.54),shade(tone,.86)],[u,y,z0+.19],[v,y,z0+.19],[v,y,z1-.14],[u,y,z1-.14],[.95,1.87,0,.1])
    b.quad('silk',shade(tone,.35),[u,y,z0+.19],[u,y,z1-.14],[u,y-.04,z1-.14],[u,y-.04,z0+.19])
    for(let w of [u+.023*q,u+.09*q]){
      b.quad('silk',0xb56c3d,[w,y+.002,z0+.185],[w,y+.002,z1-.14],[w+q*.019,y+.002,z1-.14],[w+q*.019,y+.002,z0+.185])
    }
    for(let vtx of [z0+.19,z1-.14])for(let j=0;j<21;j++){
      let p=u+q*(.06+j*.048),u1=p+q*(.014+b.random()*.011)
      let sign=vtx<c?-1:1
      b.quad('silk',0xc39159,[p,y,vtx],[u1,y,vtx],[u1+.01,y-.035,vtx+sign*.074],[p+.01,y-.035,vtx+sign*.091])
    }
  }
  const y=rug?.075:.034
  for(const [start,end] of [[z0,z0+1.69],[z1,z1-1.44]]){
    let dt=start<end?1:-1
    const e=rug?dt*(dt>0?.19:.14):0
    contacts.stroke(2.49*q,start+e,1.85*q,end,y,.163,.68)
  }
  if(type%3===2&&len>2.8){
    // Low side table at the corner. Keep the shopper's standing spot clear.
    const bx=q*2.395,v=z1-.63
    b.box('wood',0x844122,bx,y+.486,v,.614,.066,.821)
    for(let a of [-1,1])for(let d of [-1,1]){
      b.box('wood',DARK,bx+.253*a,y+.228,v+.305*d,.044,.456,.044)
      contacts.stroke(bx+.253*a,v+.305*d,bx+.253*a-q*.259,v+.305*d+.096,y,.075,.72)
    }
    basket(b,contacts,bx,y+.52,v,.274,0xd55516)
    contacts.add(bx,y,v,.58,.65)
  }else if(type%2){
    crock(b,contacts,q*2.529,y,z1-.49,.216,0x714425)
  }else{
    basket(b,contacts,q*2.587,y,z1-.398,.249,0xcc7132,false)
  }
  if(type%3!==1){
    crock(b,contacts,q*2.535,y,z0+.415,.241,0x883920)
    crock(b,contacts,q*2.961,.034,z0+.66,.209,0x634431)
  }
  if(type%3===0||type===5)return
  // Some stalls open onto the night. Others carry braced storage racks.
  for(let v of [z0+.355,z1-.355]){
    b.box('wood',DARK,q*4.917,1.21,v,.077,2.37,.094)
  }
  b.beam('wood',0x6e3923,[q*4.973,.53,z0+.354],[q*4.973,2.26,z1-.354],.054,.096)
  for(let j=0;j<3;j++){
    const h=.847+j*.52
    b.box('wood',CEDAR,q*4.887,h,c,.601,.073,len-.458)
    b.box('wood',0xc48045,q*4.591,h+.01,c,.048,.036,len-.429)
    for(let a of [-1,0,1]){
      const v=c+a*pitch
      if((a+j+type)%3===0)crock(b,contacts,q*4.831,h+.043,v,.19,[0xa64f2c,0x558579,0xbe8536][j])
      else if(j===1&&a===0)basket(b,contacts,q*4.82,h+.043,v,.246,0xc17f2d,false)
      else parcel(b,contacts,q*4.843,h+.043,v,.441,[0xeda355,0x9e3a19,0xe2bd88][j],j%2===0?2:1)
    }
  }
}
function quarterStall(b,s,contacts,q,front){
  // The last merchant has a smaller awning strung from the lantern mast.
  // Its outer corner rises where the passenger stairs meet the afterdeck.
  const end=s.l-6.06
  const deep=front+.627,top=.866
  b.box('wood',0x734028,q*3.872,top-.053,deep,1.933,.099,1.035)
  for(let x of [3.06,4.655])for(let z of [front+.257,front+1.004]){
    b.box('wood',0x532715,q*x,.44,z,.094,.866,.092)
    b.box('metal',BRONZE,q*x,.163,z,.113,.047,.106)
    contacts.add(q*x,.036,z,.181,.204)
  }
  contacts.add(3.769*q,.034,deep,1.65,.71,.83)
  basket(b,contacts,3.251*q,top,deep,.316,0xe8a742)
  crock(b,contacts,3.829*q,top,deep+.163,.237,0x89442b)
  parcel(b,contacts,4.448*q,top,deep-.195,.52,0xcd9d61,3)
  b.rod('wood',0x764121,[q*2.49,3.43,front],[q*3.82,3.71,end],.035,6)
  b.rod('wood',0x764121,[q*5.09,3.43,front],[q*3.82,3.71,end],.035,6)
  const topLamp=[q*3.472,3.635,end-.75]
  b.rod('wood',0x764121,topLamp,[q*4.18,3.635,end-.75],.035,6)
  boxLamp(b,q*3.56,2.56,end-.75,.114,3.63,.22)
  b.light(q*3.185,1.372,deep+.174,2.238,2.164)
  const cloth=palette(s)[s.tint===1?3:0]
  for(let j=0;j<11;j++){
    const p=(i,t)=>[mix(mix(2.478,5.126,i),3.82,t*.983)*q,mix(3.481,3.772,t)-.247*Math.sin(PI*t)-.162*Math.sin(i*PI)+.035*Math.cos(t*31),mix(front,end,t)]
    const u=j/11,v=(j+1)/11,h=.123*Math.sin(u*PI),k=.123*Math.sin(v*PI)
    for(let i=0;i<5;i++){
      const a=i/5,z=(i+1)/5
      b.quad('silk',cloth,p(a,u),p(a,v),p(z,v),p(z,u),[.141,.254,j*.141,i*.254],[h,k,k,h])
    }
  }
}
export function market(b,s,contacts,layout){
  // Pitch is shared by the stall frames and the animated seller-buyer pairs.
  const {start,end,n,pitch,pin,side,roomStart}=layout
  if(pitch<1.2)return
  const dyes=palette(s)
  for(let i=0;i<n;i++){
    const a=start+i*pitch,v=start+(i+1)*pitch,center=(a+v)/2
    for(let q of [-1,1]){
      const type=(i+(q>0?2:0)+pin*2)%6
      const dye=(i+2*(q>0)+pin)%5
      const tint=dye===2?2:dye===0&&pin>0?3:dye%2
      const high=4.379+.106*b.random()
      for(let x of [q*2.49,q*5.09]){
        post(b,contacts,x,a,high,.034)
        if(i===n-1)post(b,contacts,x,v,high,.034)
      }
      const room=q===side&&i>=roomStart&&i<roomStart+2
      const nextRoom=q===side&&i+1>=roomStart&&i+1<roomStart+2
      arch(b,s,q,a,v,tint,i===0,i===n-1,room,nextRoom)
      b.light(q*2.678,1.52,center-.24,3.94,2.87)
      if(pitch>2.4)wares(b,contacts,a,v,q,type,i%2===0,pin)
      else counter(b,contacts,q*3.2,center,pitch-.19,.97,type)
    }
    if(i>=(pin===2?3:2)){
      const ivory=i===(pin===0?4:3)||pin===2&&i===6
      const accent=i===5&&pin||pin===1&&i===2
      const tone=ivory?2:accent?3:i%2
      const length=pitch*(i===4?.39:.74)
      streamer(b,a,v,dyes[tone],length,(i%2?.143:-.086))
    }
  }
  quarterStall(b,s,contacts,side,end)
  // The vault rails are batched by the traversal kit. Their feet and central
  // silk cast on the market's planks, so keep this shadow in the deck batch.
  for(const z of s.vaults||[]){
    contacts.add(0,.034,z,2.19,.385,.64)
    for(const q of [-1,1]){
      contacts.add(q*1.754,.034,z,.294,.733,.91)
      contacts.stroke(q*1.754,z,q*1.351,z+.369,.034,.158,.51)
    }
  }
}

// Multiple turns under load, and a crossing pair where the line changes
// direction. Kept in the timber batch so the knot inherits the lamp spill.
function lashing(b,x,y,v,sign,r=.071){
  const end=y+.182
  for(let i=0;i<4;i++){
    const p=y+i*.041
    b.rod('wood',i===0?0x633b22:i===2?0xb68859:rope,[x,p,v],[x,p+.035,v],r+.013,7,r+.016,false)
  }
  b.rod('wood',0xc8a16b,[x-sign*(r+.019),end,v-.071],[x-sign*(r+.01),y+.014,v+.074],.019,5,.016,false)
  b.rod('wood',0x744227,[x+sign*r,end,v+.06],[x+sign*r,y-.03,v-.066],.014,5,.016,false)
}

export function cover(b,s){
  // All four panels remain one walkable surface. At a shared seam the
  // displacement approaches zero from either side, even when wind changes.
  const half=3.38,nx=34,nz=8
  const dyes=palette(s)
  const cuts=[6.5,8.36,10.35,12.43,14.2]
  const tones=[dyes[0],dyes[2],dyes[1],dyes[0]]
  function stitch(a,d,length,dir,c){
    const lift=[0,.009,0],edge=[0,.011,dir*length]
    b.quad('silk',c,add(a.p,lift),add(d.p,lift),add(d.p,edge),add(a.p,edge),null,[a.w,d.w,d.w,a.w])
  }
  for(let k=0;k<4;k++){
    const start=cuts[k],end=cuts[k+1],tone=tones[k]
    const grid=[]
    for(let i=0;i<=nx;i++){
      const u=i/nx,x=half*(u*2-1),ax=Math.abs(x/half),row=[]
      for(let j=0;j<=nz;j++){
        const a=j/nz,v=mix(start,end,a),t=(v-6.5)/7.7
        const crease=.007*Math.sin(14*t+x*6.1)+.005*ax*ax*Math.sin(t*64+x*1.42)
        const pull=clamp(.031*pucker(u,a),-.018,.018)*Math.sin(a*PI)
        const p=[x,canopy(x,v)+crease+pull,v]
        const tint=.88+.08*Math.sin(t*47+x*2.)+.049*Math.sin(x*4.7+Math.cos(t*7))+.067*ax
        row.push({p,w:.004+.012*ax*Math.sin(a*PI),tint})
      }
      grid.push(row)
    }
    for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
      const nodes=[grid[i][j],grid[i+1][j],grid[i+1][j+1],grid[i][j+1]]
      b.quad('silk',nodes.map(e=>shade(tone,e.tint)),...nodes.map(e=>e.p),panelUV(i,j,nx,nz),nodes.map(e=>e.w))
    }
    for(let i=0;i<nx;i++){
      stitch(grid[i][0],grid[i+1][0],.047,1,shade(tone,.51))
      if(!k)stitch(grid[i][0],grid[i+1][0],.019,-1,0x7a271a)
      stitch(grid[i][nz],grid[i+1][nz],.026,-1,colMix(tone,0xb67846,.29))
    }
    for(const q of [-1,1]){
      const rim=grid[q<0?0:nx],rail=[]
      // The solid handrail is outside the running lane. Slung hemp toward
      // the center of each span leaves the bearing line on the hem.
      const low=q*half,high=q*5.32
      const width=4
      const wing=[]
      for(let i=0;i<=width;i++){
        const u=i/width,row=[]
        for(let j=0;j<=nz;j++){
          const a=j/nz,at=rim[j]
          const v=at.p[2],phase=(v-6.5)*3/7.7
          const outside=3.72-.25*Math.sin(PI*(phase%1))
          const y=mix(at.p[1],outside,u)+.024*pucker(u,a)*Math.sin(a*PI)*Math.sin(u*PI)
          const w=at.w+.013*u*Math.sin(PI*a)
          row.push({p:[mix(low,high,u),y,v],w})
        }
        wing.push(row)
      }
      for(let i=0;i<width;i++)for(let j=0;j<nz;j++){
        const f=[wing[i][j],wing[i+1][j],wing[i+1][j+1],wing[i][j+1]]
        b.quad('silk',shade(tone,q<0?.91:1.01),...f.map(e=>e.p),panelUV(i,j,width,nz),f.map(e=>e.w))
      }
      for(let j=0;j<=nz;j++){
        const {p,w}=rim[j],a=j/nz
        rail.push(add(p,[0,.055+.024*Math.sin(a*PI),0]))
        if(!j)continue
        const r=wing[width][j-1],d=wing[width][j]
        const lip=x=>add(x,[q*.018,-.144-.041*Math.sin(x[2]*11),0])
        b.quad('silk',shade(tone,.71),r.p,d.p,lip(d.p),lip(r.p),[.119,.147,j*.119,.4],[r.w,d.w,d.w+.045,r.w+.045])
        b.quad('silk',0x995025,lip(r.p),lip(d.p),add(lip(d.p),[0,-.018,0]),add(lip(r.p),[0,-.018,0]),null,[r.w+.045,d.w+.045,d.w+.045,r.w+.045])
        const last=rim[j-1]
        b.quad('silk',0x591f13,add(last.p,[-.102*q,.006,0]),add(p,[-.102*q,.006,0]),add(p,[.072*q,.006,0]),add(last.p,[.072*q,.006,0]),null,[last.w,w,w,last.w])
      }
      b.cable('wood',0x945b37,rail,.041,6)
      for(let a of [0,nz]){
        const r=rail[a]
        b.rod('wood',rope,add(r,[-q*.23,-.028,a?.212:-.212]),add(r,[.032*q,.107,0]),.019,5,.029,false)
        b.rod('wood',rope,add(r,[q*.15,.019,a?.219:-.219]),add(r,[.021*q,.128,0]),.017,5,.029,false)
      }
    }
  }
  for(const q of [-1,1]){
    for(let i=0;i<cuts.length;i++){
      const v=cuts[i],x=half*q,y=canopy(x,v)
      const foot=i%2===0
      b.rod('wood',CEDAR,[x,foot?.034:y-.055,v],[x,y+(foot?.34:.235),v],.068,8)
      lashing(b,x,y+.067,v,q)
      if(foot){
        boxLamp(b,x+q*.16,y-.71,v,.139,y,.26)
        b.beam('wood',0x814421,[x,y,v],[x+q*.26,y,v],.044)
      }
    }
    for(let j=0;j<=3;j++){
      let v=6.5+j*7.7/3,x=5.17*q
      b.rod('wood',0x78431d,[x,.031,v],[x,3.926,v],.049,7,.041)
      for(let h of [3.661,3.762])b.rod('wood',rope,[x,h,v],[x,h+.066,v],.06,6,.06,false)
    }
  }
}
