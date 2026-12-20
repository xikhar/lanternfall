import * as T from 'three'
import {add, blend, shade, colMix} from './batch.js'
import {PI, TAU, mix, clamp} from './route.js'
import {motif,brassHeight} from './inlay.js'

// Dimensions are measured against the three gate studies. In the front view
// the circular opening subtends about 3/5 of the distance between the fires.
export const hearthX=5.55, hearthInset=2.565
const R=3.465, cy=2.08, pier=4.505, wingH=3.61
const red=0x762718, soot=0x21181a, bronze=0x977144, green=0x16583d
const signs=[-1,1]
const arc=(a,r,z,sign)=>[sign*r*Math.cos(a),cy+r*Math.sin(a),z]
const crown=x=>{
  const u=Math.abs(x)/4.31
  return 5.49+1.32*Math.cos(Math.min(1,u)*PI*.5)**2+.71*Math.max(0,(u-.87)/.39)**2.36
}
const wing=x=>wingH+.19*Math.max(0,(Math.abs(x)-5.4)/5.1)**5

// The painted timber, bronze and fired clay share the renderer's light and
// shadow uniforms. Only the local surface response differs from a street sign.
export function courtFinishes(b){
  const layer=(name,key,settings)=>{
    const m=b.mats[key]
    const mat=new T.ShaderMaterial({
      vertexColors:true,side:T.DoubleSide,vertexShader:m.vertexShader,fragmentShader:m.fragmentShader,
      uniforms:{...m.uniforms,...Object.fromEntries(Object.entries(settings).map(([k,value])=>[k,{value}]))}
    })
    b.mats[name]=mat
  }
  layer('glaze','jade',{gloss:.27,power:.81,relief:.41,size:.50,richness:.72,specExp:77})
  layer('granite','stone',{gloss:.14,power:.81,relief:.97,size:.62,richness:1.21})
  layer('cast','metal',{gloss:.14,power:.82,relief:.81,size:.97,richness:.45})
  layer('lacquer','wood',{gloss:.09,power:.64,relief:.50,size:.55,richness:.57})
}

// Continuous coordinates on limewash and exposed stone avoid texture seams
// around individual radial wedges. Each vertex carries a little baked shade
// under the eaves and where the old wall meets the damp plinth.
function limewash(b,front,isWing,...points){
  const c=points.map(([x,y,z])=>{
    const fromPost=Math.abs(Math.abs(x)-pier)
    const atFire=Math.hypot(Math.abs(x)-hearthX,y-1.79)
    const eave=(isWing?wing(x):crown(x))-y
    const reveal=Math.hypot(x,y-cy)-R
    const shadePost=.56+.44*clamp((fromPost-.175)/.34)
    const underRoof=.30+.70*clamp((eave-.215)/.94)
    const underTrim=.65+.35*clamp((reveal-.38)/.28)
    const damp=.57+.43*clamp((y-.59)/.51)
    const warm=Math.max(0,1-atFire/3.64)
    const tone=colMix(0x998476,0xb48764,.25+.69*warm)
    const light=isWing?.325+.136*warm:.362+.093*warm
    return shade(tone,light*shadePost*underRoof*underTrim*damp)
  })
  b.quad('plaster',c,...points)
  const uv=b.group('plaster').uv
  for(let i=0;i<4;i++){
    uv[uv.length-8+2*i]=points[i][0]*.87
    uv[uv.length-7+2*i]=points[i][1]*.87
  }
}

// A battered edge rather than a rectangular prism for each block. Face UVs
// span the actual width of the block. The deep bevels take the hearth wash.
function block(b,x,z,w,d,profile,base=0x605b56,mat='granite'){
  let prev
  const chamfer=Math.min(.037,w*.085,d*.11)
  for(const [y,over,tint=1] of profile){
    const a=w/2+over,h=d/2+over,e=chamfer
    const ring=[[-a+e,-h],[a-e,-h],[a,-h+e],[a,h-e],[a-e,h],[-a+e,h],[-a,h-e],[-a,-h+e]]
      .map(([u,v])=>[x+u,y,z+v])
    const tone=shade(base,tint)
    if(prev){
      for(let j=0;j<8;j++){
        const k=(j+1)%8
        b.quad(mat,[prev.tone,prev.tone,tone,tone],prev.ring[j],prev.ring[k],ring[k],ring[j])
      }
    }
    prev={ring,tone}
  }
  const r=prev.ring
  b.quad(mat,prev.tone,r[0],r[1],r[4],r[5])
  b.quad(mat,prev.tone,r[1],r[2],r[3],r[4])
  b.quad(mat,prev.tone,r[5],r[6],r[7],r[0])
}

function gatewayWall(b,v){
  const front=v-.336,back=v+.336
  const low=-Math.asin(cy/R)
  for(const sign of signs){
    const edge=sign*pier
    for(const z of [front,back]){
      const spot=(a,rr=R)=>arc(a,rr,z,sign)
      const strip=(p,q,l,r)=>{
        let a=p,d=q
        for(const t of [.26,.63,1]){
          const m=blend(p,l,t),n=blend(q,r,t)
          limewash(b,front,false,a,d,n,m)
          a=m;d=n
        }
      }
      for(let j=0;j<16;j++){
        const p=spot(mix(low,0,j/16)),q=spot(mix(low,0,(j+1)/16))
        strip(p,q,[edge,p[1],z],[edge,q[1],z])
      }
      for(let j=0;j<38;j++){
        const p=spot(PI*j/76),q=spot(PI*(j+1)/76)
        strip(p,q,[p[0],crown(p[0])-.17,z],[q[0],crown(q[0])-.17,z])
      }
      for(let j=0;j<7;j++){
        const x=sign*mix(R,pier,j/7),u=sign*mix(R,pier,(j+1)/7)
        strip([x,cy,z],[u,cy,z],[x,crown(x)-.17,z],[u,crown(u)-.17,z])
      }
    }
  }
}

// Voussoirs sit a few centimetres behind the lip. Each wedge has its own
// end grain, rounded arris and fine dark joint between neighbouring stones.
function surround(b,v){
  const front=v-.336,back=v+.336
  const low=-Math.asin(cy/R),n=52
  for(const sign of signs)for(let i=0;i<n;i++){
    const angle=t=>mix(low,PI*.5,(i+t)/n)
    const radius=(a,r,d)=>arc(a,R+r,d,sign)
    const a=angle(0),z=angle(1)
    const strip=(key,c,r,d,rr,dd,p=a,q=z)=>{
      b.quad(key,c,radius(p,r,d),radius(q,r,d),radius(q,rr,dd),radius(p,rr,dd))
    }
    const ash=shade(0x474646,.76+b.random()*.39)
    strip('granite',shade(ash,.41),-.022,front-.057,-.022,back+.036)
    strip('granite',shade(ash,.63),-.031,front-.072,-.031,back+.048,angle(.023),angle(.977))
    strip('cast',0x583e27,-.031,back+.048,.135,back+.067)
    strip('granite',ash,.135,back+.067,.41,back+.037)
    strip('granite',shade(ash,.55),.41,back+.037,.43,back)
    strip('cast',0x5b3e26,-.031,front-.072,-.008,front-.113)
    strip('cast',0x987343,-.008,front-.113,.038,front-.13)
    strip('cast',0x584329,.038,front-.13,.061,front-.112)
    strip('granite',0x211f22,.061,front-.092,.289,front-.092)
    for(const [r,d,rr,dd,t] of [
      [.061,.112,.084,.128,.95],[.084,.128,.249,.124,.82],[.249,.124,.284,.11,.55]
    ])strip('granite',shade(ash,t),r,front-d,rr,front-dd,angle(.021),angle(.979))
    strip('cast',bronze,.284,front-.11,.314,front-.116)
    strip('lacquer',0x5a190f,.314,front-.116,.343,front-.133)
    strip('lacquer',red,.343,front-.133,.414,front-.121)
    strip('lacquer',0x451a13,.414,front-.121,.442,front-.07)
    strip('granite',0x494039,.442,front-.07,.442,front)
    if(i%3===1){
      const p=radius(angle(.5),.169,front-.139)
      b.ball('cast',0xaf854e,...p,.031,.031,.019,7,3)
    }
  }
}

// A longitudinal curve through a row of half-round tiles. The old pan-and-
// cover construction has a draining trough between every two glazed rolls.
// Both continue into separate overhanging end pieces at the eaves.
function tiledCap(b,v,x0,x1,height,halfDepth,peak,central=false){
  const n=Math.round((x1-x0)/(central?.271:.296))
  const step=(x1-x0)/n
  const X=j=>x0+j*step
  const ridge=(x,y=0)=>[x,height(x)+peak+.081+y,v]
  for(const side of signs){
    const at=(x,t,y=0)=>[x,height(x)+peak*(1-t)**2+y,v+side*halfDepth*t]
    const row=(i,t,h)=>at(X(i),t,h)
    for(let j=0;j<n;j++){
      let g=shade(green,.76+.36*b.random())
      const rear=side>0
      const leaf=(i,t)=>{
        const f=Math.cos(i*TAU)
        return at(X(j+i),t,.002+.038*f)
      }
      const band=(key,c,t1,h1,t2,h2)=>b.quad(key,c,row(j,t1,h1),row(j+1,t1,h1),row(j+1,t2,h2),row(j,t2,h2))
      // Deep timber fascia. Never use a bright cap where the roll meets it.
      band('lacquer',soot,.04,-.267,.947,-.262)
      band('lacquer',0x4c160e,.947,-.262,.963,-.215)
      band('lacquer',0x761e15,.963,-.215,.957,-.123)
      band('lacquer',0x592018,.957,-.123,.937,-.065)
      band('lacquer',soot,.937,-.065,.937,.028)
      band('lacquer',soot,.937,-.055,1.03,-.055)
      const np=rear?1:3
      for(let l=0;l<np;l++){
        const t=l/np,f=(l+1)/np
        for(let m=0;m<2;m++){
          const tile=shade(g,m?.72:.61)
          const a=m/2,r=a+.5
          b.quad('glaze',tile,leaf(a,t),leaf(r,t),leaf(r,f),leaf(a,f))
        }
        // Semicylindrical cover tile over the seam in the trough.
        const e=rear?4:6
        const cap=(a,d)=>{
          const x=X(j)+Math.cos(a*PI)*.085
          return at(x,d,.012+.101*Math.sin(a*PI))
        }
        for(let k=0;k<e;k++){
          b.quad('glaze',shade(g,.93-.057*l),cap(k/e,t),cap((k+1)/e,t),cap((k+1)/e,f),cap(k/e,f))
        }
        if(l<np-1)b.rod('glaze',shade(g,.70),row(j,f,.046),row(j,f+.021,.034),.083,7,.085,false)
      }
      // Drip tile with a round end cap and a recessed dark centre.
      b.rod('glaze',shade(g,.61),row(j,.987,.018),row(j,1.064,.012),.088,9,.091)
      if(!rear){
        b.rod('glaze',shade(g,.33),row(j,1.061,.012),row(j,1.077,.012),.065,9,.067)
        b.rod('cast',0x735231,row(j,1.074,.012),row(j,1.089,.012),.045,8,.039)
      }
      b.quad('glaze',shade(g,.71),leaf(.114,1),leaf(.886,1),row(j+.642,1.012,-.074),row(j+.382,1.012,-.081))
      b.quad('glaze',shade(g,.59),row(j+.382,1.012,-.081),row(j+.642,1.012,-.074),
        row(j+.51,1.022,-.117),row(j+.382,1.012,-.081))
      if(side<0){
        const a=X(j),d=X(j+1)
        b.rod('glaze',0x125344,ridge(a),ridge(d),.117,9,.117,false)
        b.rod('glaze',0x226956,ridge(a,.117),ridge(d,.117),.03,6,.03,false)
      }
    }
    for(const x of [x0,x1]){
      const outer=(central?true:Math.abs(x)>7)
      const size=central?.22:.186
      for(let j=0;j<5;j++){
        const a=j/5,d=(j+1)/5
        const p=(t,h)=>at(x,t,h+.13*(1-t))
        b.quad('lacquer',0x612419,p(a,-.34),p(d,-.34),p(d,.02),p(a,.02))
        b.rod('glaze',0x125046,p(a,.021),p(d,.021),size*.57,7,size*.56,false)
      }
      if(!outer||side>0)continue
      const u=Math.sign(x)
      b.rod('glaze',0x0e4736,ridge(x),[x+.276*u,height(x)+peak+.339,v],.127,8,.024)
      b.rod('glaze',0x194f3b,at(x,1,.026),at(x+.132*u,1,.106),.111,8,.012)
    }
  }
}

function foot(b,x,v,face){
  const side=Math.sign(x),p=face-.132
  block(b,x,v,.653,.939,[
    [.003,.016,.40],[.073,.023,.67],[.113,-.01,.68],[.594,-.017,.87],
    [.622,.027,1.17],[.713,.027,.98],[.748,.007,.64]
  ],0x665954)
  const u=3.591*side
  block(b,u,p,.868,.379,[
    [.002,.04,.37],[.05,.05,.51],[.132,.009,.85],
    [.564,.009,.78],[.608,.026,1.21],[.642,-.013,.61]
  ],0x675449)
  block(b,u,p-.201,.754,.082,[[.079,0,.98],[.559,0,1]],0x816037,'cast')
  b.box('lacquer',0x35170e,u,.319,p-.248,.673,.397,.022)
  b.box('cast',0xa48045,u,.319,p-.267,.418,.074,.018)
}

function wingWall(b,v,side,width){
  const z=v-.315,end=width-.15
  const n=16,rows=11
  const pt=(i,j,d)=>[side*mix(pier,end,i/n),.664+(wing(side*mix(pier,end,i/n))-.844)*j/rows,d]
  for(let i=0;i<n;i++)for(let j=0;j<rows;j++){
    limewash(b,z,true,pt(i,j,z),pt(i+1,j,z),pt(i+1,j+1,z),pt(i,j+1,z))
  }
  // The smaller rear extension gives the plaster an end return and leaves
  // the full face free for the fire's falloff across the limewash.
  const length=end-pier
  const x=side*(pier+length*.5)
  b.box('plaster',0x756556,x,1.78,v+.032,length,3.50,.543)
  b.box('granite',0x242122,x,.342,v,length,.687,.681)
  for(let j=0;j<5;j++){
    const at=side*mix(pier,end,(j+.5)/5)
    block(b,at,v,length/5-.008,.726,[
      [.003,0,.47],[.111,.002,.66],[.636,0,.94],[.678,-.012,1.24]
    ],shade(0x555257,.81+.36*b.random()))
  }
  for(let j=0;j<8;j++){
    const a=j/8,d=(j+1)/8,u=side*mix(pier,end,a),to=side*mix(pier,end,d)
    b.beam('lacquer',shade(red,.71),[u,wing(u)-.31,v],[to,wing(to)-.31,v],.708,.136)
  }
  const outer=width+.096,inner=pier-.105
  tiledCap(b,v,side>0?inner:-outer,side>0?outer:-inner,wing,.807,.266)
}

export function moonGate(b,s){
  const v=s.l-1.12,front=v-.336
  gatewayWall(b,v)
  surround(b,v)
  for(const sign of signs){
    const e=sign*pier
    const top=crown(pier)-.197
    // Long vertical texture coordinates give a rubbed edge to the lacquer.
    block(b,e,v,.434,.834,[
      [.637,0,.44],[1.145,0,.78],[2.37,0,.97],[3.702,0,.87],[top,0,.44]
    ],red,'lacquer')
    b.box('lacquer',0x631813,e-sign*.211,top*.5,v-.424,.037,top,.039)
    for(const h of [top-.123,top-.036]){
      b.box('cast',0x87653e,e,h,v,.512,.048,.924)
    }
    wingWall(b,v,sign,s.w/2)
    foot(b,e,v,front)
  }
  tiledCap(b,v,-5.385,5.385,crown,.962,.342,true)
}

// A weathered, octagonal stem carries the copper fire pan. The veins in
// the stone continue across the dressed faces at their real scale. Heavy
// mouldings cast a broad occlusion band onto the upper part of the shaft.
export function brazierStand(b){
  const ring=(i,y,r)=>[Math.cos(i*PI/4+PI/8)*r,y,Math.sin(i*PI/4+PI/8)*r]
  const courses=[
    [.004,.516,.23],[.068,.543,.53],[.124,.541,.64],[.152,.503,.82],
    [.260,.427,.98],[.284,.422,.46],[.306,.455,.65],[.373,.451,.83],
    [.402,.402,.91],[.435,.391,.59],[.826,.331,.58],[.892,.338,.35],
    [.921,.372,.26],[.948,.425,.58],[1.031,.448,.78],[1.072,.447,.60],
    [1.10,.412,.27],[1.123,.409,.22]
  ]
  for(let j=0;j<8;j++){
    const stone=shade(0x585861,.62+b.random()*.27)
    for(let i=1;i<courses.length;i++){
      const [a,r,lo]=courses[i-1],[d,w,hi]=courses[i]
      const end=shade(stone,hi),start=shade(stone,lo)
      b.quad('granite',[start,start,end,end],ring(j,a,r),ring(j+1,a,r),ring(j+1,d,w),ring(j,d,w),[.387,d-a,j*.387,a])
    }
  }
  b.lathe('cast',0x402525,0,0,0,[
    [1.08,.301,0x201f23],[1.125,.416,0x2d2522],[1.156,.488,0x392e2a],
    [1.227,.567,0x4e4341],[1.314,.633,0x503e37],[1.356,.654,0x39302c],
    [1.378,.653,0x261e21],[1.393,.674,0x544137],[1.431,.674,0x654d3f],
    [1.444,.645,0x855038],[1.435,.616,0x87482a],[1.389,.568,0x45160c]
  ],32)
  // Minor concentric tooling marks catch the ember light along the rim.
  b.lathe('cast',0x2f1813,0,0,0,[[1.204,.551],[1.216,.571],[1.223,.568]],32)
  b.lathe('cast',0x552d1a,0,0,0,[[1.336,.649],[1.342,.656],[1.351,.653]],32)
  b.lathe('light',0x732307,0,0,0,[[1.394,.577],[1.423,.428,0xb43d17],[1.456,.026,0xe35a14]],20)
  for(let j=0;j<10;j++){
    const a=j*2.399963,r=.469+b.random()*.061
    const p=[r*Math.cos(a),1.445,r*Math.sin(a)]
    const q=[.074*Math.cos(a+.63),1.575+.091*Math.cos(a*4.6),.082*Math.sin(a+.63)]
    b.rod('wood',j%2?0x5e2820:0x2a1515,p,q,.071,7,.056)
    b.rod('light',0xec5418,add(p,[.02,.029,0]),add(q,[.024,.05,0]),.015,5,.013,false)
  }
  for(let j=0;j<52;j++){
    const a=2.4*j,r=.08+.449*Math.sqrt(b.random()),h=1.422+.024*b.random()
    b.ball('wood',j%3?0x2d1411:0x612016,r*Math.cos(a),h,r*Math.sin(a),.064,.039,.071,5,3)
    if(j%3===1)b.ball('light',0xe03e09,r*Math.cos(a),h+.022,r*Math.sin(a),.041,.021,.026,4,2)
  }
}

// Light cannot pass clean through the metal dish. Retain bounced light
// on the worn floor-facing metal and a stronger rim above the lip.
export function shadeHearths(group,x,v){
  for(const node of group.children){
    if(!node.name.endsWith(' · cast')&&!node.name.endsWith(' · granite'))continue
    const {position,hearth}=node.geometry.attributes
    for(let j=0;j<position.count;j++){
      const u=Math.abs(position.getX(j))-x,z=position.getZ(j)+v,y=position.getY(j)
      if(u*u+z*z>.47||y>1.46)continue
      const bounce=y<1.077?.157:.08+.54*clamp((y-1.417)*42)
      hearth.setX(j,hearth.getX(j)*bounce)
    }
  }
}

// The only floor decoration used inside the four duel spaces. Broken
// highlights and short dark joins give the bronze a rubbed, flush finish.
export function courtInlay(b,s){
  const {x,z,r:radius}=motif(s),border=s.w*.344,near=2.67,far=s.l-2.89
  const brass=0x966535,aged=0x6c4d31,level=brassHeight
  const band=(width,p0,p1)=>{
    const du=p1[0]-p0[0],dv=p1[1]-p0[1],n=Math.ceil(Math.hypot(du,dv)/.71)
    const at=(f,e)=>[p0[0]+du*f+Math.sign(dv)*e,level,p0[1]+dv*f+Math.sign(du)*e]
    for(let i=0;i<n;i++){
      const t=i/n,u=(i+.99)/n,c=shade(brass,.73+.36*b.random())
      const w=width*.5*(.92+.08*b.random())
      b.quad('cast',c,at(t,-w),at(t,w),at(u,w),at(u,-w))
      b.quad('cast',shade(aged,.64),at(t,w),at(t,w+.008),at(u,w+.008),at(u,w))
    }
  }
  for(const sign of signs){
    band(.084,[sign*border,near],[sign*border,far])
    const z=sign<0?near:far
    band(.084,[-border+.042,z],[border-.042,z])
  }
  const p=(a,r,h=level)=>[x+Math.cos(a)*r*radius/1.035,h,z+Math.sin(a)*r*radius/1.035]
  for(let i=0;i<108;i++){
    const a=TAU*i/108,d=TAU*(i+(i%6===5?.955:1))/108
    const c=shade(brass,.77+.42*b.random())
    for(const [r,w,tone] of [[1.035,.039,c],[1.184,.012,aged]]){
      const w2=w*(.89+.18*b.random())
      b.quad('cast',tone,p(a,r),p(d,r),p(d,r-w2),p(a,r-w))
    }
  }
  for(let i=0;i<6;i++){
    const a=TAU*i/6+.094
    b.quad('cast',[aged,brass,brass,aged],p(a,.19),p(a-.076,.611),p(a,.787),p(a+.076,.611))
  }
}
