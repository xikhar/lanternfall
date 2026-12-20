import {clamp,PI,mix,height,curve} from './route.js'
import {add,sub,unit,mul,shade,Batch} from './batch.js'
import {RUST,BLOOD,BLACK,VERMILION,DARK,CEDAR,GOLD,BRONZE,windowBay,rail,string,lantern,cloth,column} from './kit.js'
import {Imprints,deck,cover,market,marketPlan} from './market-details.js'
import {dressBarge} from './market-cloth.js'
import {roof} from './roofs.js'

const aged=0x8b6335,bronze=0xad793a,lip=0xd4ad66,iron=0x241713
// The curved, gilt strakes follow both the rake of the stem and the tumblehome
// of the sides. Each station has its own chamfer and a recessed pitch seam.
function relief(b,side,p,a,v,f,offset,thickness,depth,c){
  const A=p(side,a,f,offset),B=p(side,v,f,offset)
  const point=(x,s,h)=>add(x,[s*side,h,0])
  const top=thickness*.5,bulge=Math.min(depth*.42,thickness*.29)
  const edge=[[0,top],[depth-bulge,top],[depth,top-bulge],[depth,-top],[0,-top]]
  const tones=[shade(c,1.22),shade(c,1.34),c,shade(c,.28)]
  for(let j=1;j<edge.length;j++){
    let X=edge[j-1],Y=edge[j]
    b.quad('metal',tones[j-1],point(A,...X),point(B,...X),point(B,...Y),point(A,...Y))
  }
}

// Lay a continuous, raised bronze moulding over the curved planks. Miter
// adjoining pieces in the plane of the hull so the scrolls keep their corners.
function chase(b,side,p,line,w,base,deep,tint){
  const step=(a,d)=>unit([d[0]-a[0],(d[1]-a[1])*3.22,0])
  const edge=[[-1,0],[-.83,.66],[-.46,.93],[.29,1],[.75,.78],[1,0]]
  const tones=[.37,1.18,1.06,.83,.42].map(k=>shade(tint,k))
  let last
  for(let i=0;i<line.length;i++){
    const c=line[i],prev=line[i-1],next=line[i+1]
    const d=prev?step(prev,c):step(c,next)
    const e=next?step(c,next):d
    const k=w/Math.max(.44,1+d[0]*e[0]+d[1]*e[1])
    const along=-(d[1]+e[1])*k,down=(d[0]+e[0])*k/3.22
    const row=edge.map(([a,h])=>p(side,c[0]+a*along,c[1]+a*down,base+h*deep))
    if(last){
      for(let j=0;j<5;j++)b.quad('metal',tones[j],last[j],row[j],row[j+1],last[j+1])
    }
    if(!i||i===line.length-1)b.quad('metal',tones[0],row[0],row[2],row[3],row[5])
    last=row
  }
}
function carving(b,side,p){
  const a=.52,pitch=.849,end=a+6*pitch,top=[],bot=[]
  // The aft end of the name board sweeps back to a wing. The lower edge
  // terminates early on the chine, like the plate in frame 156.
  for(let j=0;j<=14;j++){
    const v=mix(a-.12,end+.066,j/14)
    const over=j===14?.39:0
    const A=[v+over,.119],B=[v,.289]
    top.push(A);bot.push(B)
    if(!j)continue
    const point=(s,h)=>p(side,...s,h)
    const prevT=top[j-1],prevB=bot[j-1]
    b.quad('wood',[0x40291c,0x39271b,0x1d120e,0x291815],point(prevT,.18),point(A,.18),point(B,.18),point(prevB,.18))
    b.quad('dark',0x291110,point(prevB,.185),point(B,.185),point(B,.051),point(prevB,.051))
    b.quad('wood',0x744521,point(prevT,.18),point(A,.18),point(A,.042),point(prevT,.042))
  }
  chase(b,side,p,top,.047,.157,.104,0xb19461)
  chase(b,side,p,bot,.046,.157,.108,0xa38853)
  chase(b,side,p,[top[14],[end+.29,.195],[end+.205,.195],bot[14]],.047,.153,.098,0x997546)
  const scrolls=[
    [[.01,.88],[.01,.26],[.105,.17],[.33,.17],[.33,.61],[.68,.61],[.68,.17],[.87,.17],[.96,.28],[.96,.88]],
    [[.06,.13],[.06,.74],[.134,.84],[.82,.84],[.9,.74],[.9,.19],[.36,.19],[.32,.25],[.32,.56],[.62,.56]],
    [[.058,.134],[.058,.85],[.875,.85],[.958,.74],[.958,.17],[.35,.17],[.35,.54],[.62,.54]],
    [[.064,.17],[.064,.69],[.149,.84],[.335,.84],[.335,.396],[.721,.396],[.721,.84],[.893,.84],[.955,.72],[.955,.17]]
  ]
  for(let j=0;j<6;j++){
    const line=scrolls[[0,1,2,3,0,3][j]].map(([x,y])=>[a+pitch*(j+x),.116+.176*y])
    chase(b,side,p,line,.046,.168,.088,j%2?0xb99a64:0xc19b62)
  }
  // A stepped rubbing strip runs aft around the lower window bank.
  const panel=[[5.9,.33],[6.32,.37],[6.59,.51],[9,.51],[9.29,.57],[9.69,.673],[12.31,.673]]
  for(let i=1;i<panel.length;i++){
    let a=p(side,...panel[i-1],.113),c=p(side,...panel[i],.113)
    b.beam('wood',DARK,a,c,.152,.121)
    b.beam('metal',aged,add(a,[.067*side,.045,0]),add(c,[.067*side,.045,0]),.046,.038)
  }
}
// A cheaper red paper lantern for the two rows that are visible from the roof.
// The painted ribs and finials still resolve when the camera reaches the bow.
function redString(b,x,y,v,count,r){
  const pitch=2.58*r
  const bottom=y-pitch*(count-1)
  r*=.842
  b.rod('wood',DARK,[x,y+.31,v],[x,bottom-.258,v],.011,4,.011,false)
  for(let j=0;j<count;j++){
    const h=y-j*pitch
    b.lathe('light',0xff5512,x,h,v,[
      [-r*.829,r*.48,0x751608],[-r*.54,r*.9,0xda2207],
      [0,r,0xfc4813],[r*.47,r*.904,0xec2b06],[r*.817,r*.46,0x70160a]
    ],10,1,.064)
    for(let s of [-1,1]){
      b.lathe('metal',bronze,x,h+s*.86*r,v,[[-.016,.44*r],[.017,.41*r]],8)
    }
    b.glow(x,h,v,r*8.36,0xff270c,.58)
  }
  b.lathe('silk',0xae240d,x,bottom-.28,v,[[-.18,.036],[0,.022],[.067,.014,0xddac51]],7)
}

// A small vermilion garland hangs outside the walkway. Keep the arc taut
// enough that the tops of the crates remain visible beyond the first post.
function votives(b,side){
  const cord=[]
  for(let i=0;i<=12;i++){
    const u=i/12
    const x=side*(5.17+.32*Math.sin(u*PI))
    const v=mix(6.5,14.2,u),y=3.37-.38*Math.sin(PI*u)
    cord.push([x,y,v])
    if(i%2===0)continue
    b.rod('wood',0x47261b,[x,y,v],[x,y-.098,v],.014,4,.014,false)
    b.lathe('light',0xd22d0e,x,y-.19,v,[[-.097,.042,0x782413],[-.02,.103],[.048,.096,0xec3a0f],[.091,.05,0x63170d]],6)
    b.glow(x,y-.19,v,.74,0xff260b,.29)
  }
  b.cable('wood',DARK,cord,.016,4)
}
function outline(b,s,detail){
  const L=s.l,W=s.w/2
  const breadth=t=>W*clamp(.055+.99*Math.sin(PI/2*clamp(t/9)))*(.71+.29*clamp((L+1-t)/6))
  const chine=(v,f)=>1.94*(1-clamp(v/10))**2+1.94*curve((v-(L-9))/7)-f*(4.39-.53*Math.sin(v/L*PI))+.13
  function p(side,v,f,gap=0){
    let x=(breadth(v)*(.998-.07*f-.745*f**3)+gap)*side
    return [x,chine(v,f),v+(5.05*curve(1-v/8)+.69*curve((v-L+4)/4))*Math.max(0,f)**1.45-1.15*curve(1-v/5)*(1-.45*f)]
  }
  const stops=[0,.44,1.05,1.76,2.5,3.5,4.75,6.4,7.3,8.55,9.42,10.5,13,...Array.from({length:6},(_,j)=>mix(13,L-10,(j+1)/6)),L-8,L-6,L-4.2,L-2,L]
  // The supporting skin uses longer intervals than the planks. Recess it
  // through the rising stern so the coarse chord cannot clip the curved ramp.
  const deckAt=z=>z<3.5?chine(z,0):height(s,0,z,0)-(detail&&z>=L-8&&z<L-2?.124:.034)
  for(let side of [-1,1]){
    for(let i=1;i<stops.length;i++){
      const a=stops[i-1],v=stops[i]
      for(let j=0;j<12;j++){
        const f=j/12,g=(j+1)/12
        const color=shade(j===1?BLOOD:j<4?0x633321:0x502c20,.67+.49*b.random())
        const c=shade(color,1.24),d=shade(color,.56)
        b.quad('wood',[c,c,d,d],p(side,a,f),p(side,v,f),p(side,v,g),p(side,a,g),[(v-a)*.88,.29,a*.88,j*.31])
        if(detail&&j>2&&j<10){
          const A=p(side,a,f,.029),B=p(side,v,f,.029)
          b.quad('dark',BLACK,A,B,add(B,[0,-.027,0]),add(A,[0,-.027,0]))
          b.quad('wood',shade(c,1.43),A,B,p(side,v,f),p(side,a,f))
        }
      }
      for(let f of [0,.095,.337,.64,.948]){
        const thick=f===0||f===.337||f===.64
        const g=thick?.15:.068
        const u=p(side,a,f,.05),w=p(side,v,f,.05)
        b.beam('wood',DARK,u,w,g*1.47,g*1.39)
        relief(b,side,p,a,v,f,.05,g*.58,g*.99,thick?aged:0x684221)
      }
      if(v<=7.3){
        // The raised gunwale steps down just aft of the carved plaque.
        const rail=(q,z,f,off)=>p(q,z,f-.054*(1-curve((z-5.65)/.68)),off)
        b.quad('wood',0x46201a,p(side,a,.038,.103),p(side,v,.038,.103),rail(side,v,-.011,.103),rail(side,a,-.011,.103))
        relief(b,side,rail,a,v,0,.103,.188,.113,0x9b7a46)
        relief(b,side,rail,a,v,-.024,.103,.037,.122,lip)
      }
      const U=p(side,a,0)[2],V=p(side,v,0)[2]
      b.quad('wood',0x704021,[side*breadth(a),deckAt(a),U],[side*breadth(v),deckAt(v),V],[0,deckAt(v),V],[0,deckAt(a),U])
      if(v>7&&v<L-6&&detail){
        b.beam('wood',DARK,p(side,v,.072,.03),p(side,v,.73,.03),.156,.129)
        b.beam('metal',BRONZE,p(side,v,.072,.11),p(side,v,.34,.10),.045,.045)
        b.rod('metal',aged,p(side,v,.186,.104),p(side,v,.186,.169),.083,7,.068)
      }
    }
    if(detail&&s.landing==='silk')votives(b,side)
    // The hold has timber-framed cabins between the hanging lights.
    const nw=Math.floor((L-17)/2.72)
    for(let j=0;j<nw;j++){
      const z=10.2+(L-18.2)*(j+.5)/nw
      windowBay(b,(W-.29)*side,chine(z,.458),z,1.88,.97,side,detail,j%5!==3)
    }
    carving(b,side,p)
    if(detail){
      for(let j=0;j<6;j++){
        const z=mix(7.3,L-6.4,j/5),y=chine(z,0),x=side*(breadth(z)+.235)
        redString(b,x,y+.081,z,7,.203)
        b.light(x,y-.8,z,1.88,1.81)
        b.light(x,y-2.24,z,1.58,1.39)
        b.glow(x,y-1.29,z,3.27,0xff3311,.237)
        b.rod('wood',CEDAR,[x-.4*side,y+.297,z],[x+.14*side,y+.297,z],.043,6)
        if(j===0||j===5){
          let top=y+3.96
          const u=x-side*.31
          b.rod('wood',DARK,[u,y,z],[u,top+.72,z],.068,7)
          b.rod('metal',bronze,[u,top+.307,z],[x+.11*side,top+.307,z],.052,6)
          redString(b,x,top,z,5,.18)
        }
      }
    }
  }
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1],v=stops[i]
    b.quad('dark',BLACK,p(-1,a,1),p(1,a,1),p(1,v,1),p(-1,v,1))
  }
  for(let j=0;j<12;j++){
    const a=j/12,v=(j+1)/12
    b.quad('wood',DARK,p(-1,0,a),p(1,0,a),p(1,0,v),p(-1,0,v))
    // Keep the transom flush with the exit ramp inside the playable width.
    const inner=(q,t)=>{
      let u=p(q,L,t)
      return [q*Math.min(Math.abs(u[0])*.97,3.57),Math.min(u[1],deckAt(L)),u[2]]
    }
    b.quad('wood',DARK,inner(-1,a),inner(1,a),inner(1,v),inner(-1,v))
    for(const q of [-1,1])b.quad('wood',DARK,p(q,L,a),inner(q,a),inner(q,v),p(q,L,v))
  }
  b.beam('metal',bronze,[-3.57,deckAt(L)+.023,L],[3.57,deckAt(L)+.023,L],.105,.043)
  for(let j=0;j<8;j++)b.beam('metal',BRONZE,p(0,0,j/8),p(0,0,(j+1)/8),.33,.25)
}
export function hookArm(b,h=2.82,detail=true){
  // Laminated stem with a single continuous chamfer on both faces. The
  // hanging collar stays aligned with the live chain at station -5.05.
  const end=h+2.696,N=detail?20:11
  const ctr=[[0,-2.204,4.39],[0,-1.70,3.21],[0,-1.092,2.03],[0,-.26,.779],[0,.46,-.1],[0,1.12,-.67]]
  for(let j=0;j<=N;j++){
    const t=j/N,u=1-t
    const y=(h-.87)*u**3+(h+.21)*3*u*u*t+(end-.107)*3*u*t*t+end*t**3
    const z=-1.121*u**3-1.71*3*u*u*t-2.29*3*u*t*t-5.05*t**3
    ctr.push([0,y,z])
  }
  // Width tapers above the shoe. Offsetting along the local radius keeps
  // the fine gold inlay continuous where the beam curls towards the chain.
  const size=i=>i<3?.089+i*.064:.205+.086*(1-i/(ctr.length-1))
  const frame=ctr.map((c,i)=>{
    const a=ctr[Math.max(i-1,0)],d=ctr[Math.min(i+1,ctr.length-1)]
    const [,y,z]=unit(sub(d,a))
    return [0,-z,y]
  })
  function at(i,side,r,height=0){
    return add(add(ctr[i],mul(frame[i],r*size(i))),[side*(size(i)*.91+height),0,0])
  }
  for(let side of [-1,1]){
    for(let j=1;j<ctr.length;j++){
      const a=j-1,v=j
      const A=(r,h)=>at(a,side,r,h),B=(r,h)=>at(v,side,r,h)
      const bands=[[-1.08,-.039],[-.937,.008],[-.79,.014],[-.57,.045],[.59,.045],[.753,.013],[.936,.008],[1.08,-.039]]
      const colors=[BRONZE,0x523920,0xbc8b42,0x462412,0x8a622f,0x6d4923,lip]
      for(let k=0;k<bands.length-1;k++){
        const m=bands[k],n=bands[k+1]
        b.quad(k===3?'wood':'metal',colors[k],A(...m),B(...m),B(...n),A(...n))
      }
      const u=1.08*side
      b.quad('wood',CEDAR,at(a,-1,u,-.039),at(v,-1,u,-.039),at(v,1,u,-.039),at(a,1,u,-.039))
      if(j>5){
        const c=j>7&&j<ctr.length-3?0x8b4313:0xaa681e
        b.quad('light',c,A(-.84,.022),B(-.84,.022),B(-.759,.022),A(-.759,.022))
      }
      if(j%3===1&&detail)b.rod('metal',lip,B(0,.042),B(0,.085),.04,6,.026)
    }
    // A volute outboard of the flare, then a smaller bronze leaf turning
    // toward the stem. The upper edge stays below the glide trajectory.
    const curl=[]
    for(let j=0;j<=(detail?28:14);j++){
      let t=j/(detail?28:14),a=.78+t*7.88,r=.584-.535*t
      curl.push([side*(.76+.22*Math.cos(a)*r),1.222+r*Math.sin(a),-.64+r*Math.cos(a)])
    }
    // A solid lacquer core closes the gaps behind the projecting scroll.
    const axis=[side*.847,1.258,-.628]
    b.rod('wood',0x4e2117,[side*.139,1.24,-.64],axis,.438,13,.398)
    b.rod('metal',0x806137,axis,add(axis,[side*.052,0,0]),.293,12,.206)
    b.cable('wood',0x522618,curl,.155,6)
    b.cable('metal',bronze,curl.map(p=>add(p,[side*.146,.018,0])),.052,6)
    const leaf=[[.82,1.19,-.54],[.58,1.57,-.944],[.421,2.073,-1.25],[.381,2.36,-1.31],[.424,2.59,-1.13],[.482,2.39,-.94],[.618,2.052,-.713],[.895,1.945,-.41],[1.04,2.107,-.19]]
    const pts=leaf.map(([x,y,z])=>[side*x,y,z])
    for(let j=0;j<4;j++){
      const tint=j===2?0x5a3220:0x422318
      b.quad('wood',tint,pts[j],pts[j+1],pts[7-j],pts[8-j])
    }
    b.cable('wood',DARK,pts,.108,6)
    b.cable('metal',bronze,pts.map(q=>add(q,[side*.099,0,0])),.044,5)
    const spur=[[.89,1.125,-.53],[.774,1.56,-.795],[.711,1.84,-.783],[.65,2.04,-.835],[.601,2.31,-.96],[.486,2.69,-1.23],[.384,2.93,-1.63]]
    const horn=spur.map(([x,y,z])=>[side*x,y,z])
    for(let i=0;i<5;i++){
      const back=p=>[side*.23,p[1],p[2]-.36]
      b.quad('wood',0x3c2116,horn[i],horn[i+1],back(horn[i+1]),back(horn[i]))
    }
    b.cable('wood',0x492117,horn,.117,6)
    b.cable('metal',0xb4925d,horn.map(q=>add(q,[side*.103,0,0])),.038,5)
    if(detail){
      const scroll=[]
      for(let i=0;i<=13;i++){
        const t=i/13,a=-1.15+t*6.29,r=.224-.194*t
        scroll.push([side*.734,2.407+r*Math.sin(a),-1.13+r*Math.cos(a)])
      }
      b.cable('metal',0xb08b53,scroll,.032,5)
      b.rod('metal',aged,pts[3],[.717*side,2.404,-1.121],.172,9,.23)
    }
    const point=pts[3]
    b.rod('metal',bronze,point,add(point,[side*.238,0,0]),.169,8,.155)
    b.rod('metal',detail?0x614422:lip,add(point,[side*.221,0,0]),add(point,[side*.282,0,0]),.114,8,.048)
    b.beam('metal',bronze,pts[1],pts[6],.1,.106)
  }
  b.box('wood',DARK,0,end,-5.015,.551,.475,.583)
  b.box('metal',bronze,0,end+.209,-5.014,.595,.078,.608)
  b.box('metal',aged,0,end-.19,-5.014,.563,.071,.599)
  for(let side of [-1,1]){
    const u=.279*side
    b.rod('metal',lip,[u,end,-5.05],[u+.035*side,end,-5.05],.137,8,.122)
    b.rod('wood',iron,[u+side*.035,end,-5.05],[u+side*.048,end,-5.05],.074,8,.077)
    if(detail){
      const rim=[[.295,-.192,-4.28],[.313,-.27,-4.71],[.319,-.21,-5.189],[.319,.042,-5.391],[.32,.316,-5.456],[.314,.253,-5.022],[.307,.228,-4.57],[.286,.165,-4.282]]
      const edge=rim.map(([x,h,z])=>[side*x,h+end,z])
      b.quad('metal',0x78502e,edge[0],edge[1],edge[6],edge[7])
      b.quad('metal',0x5c391d,edge[2],edge[3],edge[4],edge[5])
      b.cable('metal',0xb78e4e,edge,.038,5)
      b.rod('metal',0x886542,[u,end,-5.05],[u+.048*side,end,-5.05],.139,10,.116)
      b.rod('wood',0x522811,[u+.038*side,end,-5.05],[u+.063*side,end,-5.05],.074,10,.062)
      b.rod('metal',0xb6945c,[u+.053*side,end,-5.05],[u+.081*side,end,-5.05],.04,8,.022)
    }
  }
  b.light(0,end-.26,-5.05,.991,.73)
  b.light(0,h+.36,-1.16,2.56,.264)
}
function cabin(b,{side:q,start,pitch,roomStart}){
  // A lantern house bears on two pairs of the market posts. Its open
  // lower story leaves room for the sellers, customers and main aisle.
  const x=3.79*q,first=start+pitch*roomStart
  const last=first+2*pitch,g=4.79
  b.frame(x,6.08,first-.57,0,()=>roof(b,{w:4.38,l:2*pitch+1.14,fold:1.126},1))
  b.box('wood',DARK,x,g-1.074,first+pitch,2.94,.157,2*pitch+.19)
  b.box('wood',RUST,x,g-.46,first+pitch,2.53,.966,2*pitch-.189)
  for(let sign of [-1,1]){
    const u=x+1.3*sign
    b.box('wood',BLOOD,u,g,first+pitch,.19,.24,2*pitch+.31)
    b.quad('fret',0xe6aa72,[u+sign*.106,g-.087,first],[u+sign*.106,g-.087,last],[u+sign*.106,g+.105,last],[u+sign*.106,g+.105,first],[8,.36,0,.32])
    for(let k=0;k<=4;k++){
      const v=first+k*pitch*.5
      column(b,u,3.5,v,1.312,.091,VERMILION,0)
      b.box('metal',aged,u,4.678,v,.232,.081,.228)
      b.box('wood',RUST,u,g+.092,v,.804,.17,.162)
      if(sign===q&&k<4)windowBay(b,u,g-.585,v+pitch*.25,pitch*.395,.739,q,1)
      if(k%2===0)for(let j of [-1,1]){
        b.beam('wood',0x8c4323,[u,3.13,v],[u,3.67,v+j*.42],.098,.091)
      }
    }
    const v=first+pitch*(1+sign)
    b.box('wood',RUST,x,g,v,2.9,.23,.16)
    b.frame(x,g-.589,v,PI/2,()=>windowBay(b,0,0,0,2.11,.743,-sign,1))
    b.box('wood',BLOOD,x,g+.26,v,2.89,.22,.25)
  }
}
export function buildJunk(mats,s){
  dressBarge(mats)
  const b=new Batch(mats,134016+s.id*32)
  const contacts=new Imprints(),layout=marketPlan(s)
  outline(b,s,true)
  if(s.landing==='silk'){hookArm(b);cover(b,s)}
  deck(b,s,contacts)
  market(b,s,contacts,layout)
  for(const q of [-1,1]){
    const z=s.l-6.06
    const foot=height(s,0,z,0)
    b.rod('wood',DARK,[q*3.82,foot,z],[q*3.82,5.56,z],.082,8)
    b.rod('metal',BRONZE,[q*3.82,5.21,z],[q*2.99,5.21,z],.053,7)
    b.rod('wood',CEDAR,[q*3.82,4.82,z],[q*3.45,5.21,z],.035,6)
    for(let h of [foot+.17,4.998,5.053,5.338]){
      b.rod('metal',aged,[q*3.82,h,z],[q*3.82,h+.05,z],.095,7,.094,false)
    }
    string(b,q*3.11,4.75,z,6,.234)
  }
  cabin(b,layout)
  const out=b.finish('Market barge')
  contacts.attach(out)
  return out
}
export function distantJunk(mats,L=32){
  const s={l:L,w:8.5,kind:'ship'}
  const b=new Batch(mats)
  outline(b,s,false);hookArm(b,2.82,false)
  for(let side of [-1,1]){
    rail(b,side*4.13,.11,8,L-16,.79,0,DARK)
    for(let j=0;j<4;j++)string(b,side*4.31,.37,8+j*(L-17)/3,6,.192,true)
  }
  for(let j=0;j<4;j++){
    let z=mix(7,L-9,j/4),end=mix(7,L-9,(j+1)/4)
    for(let side of [-1,1]){
      b.rod('wood',CEDAR,[side*3,0,z],[side*3,3.1,z],.066,6)
      lantern(b,side*3,2.16,z,.22,{far:true})
    }
    cloth(b,[-3,3,z],[3,3,z],[3,3,end-.2],[-3,3,end-.2],.61,j===2?0xffcf88:0xc42b1f,4,4)
  }
  b.frame(0,4.84,L-9.1,0,()=>roof(b,{w:10,l:9.14,fold:1.17},0))
  b.box('wood',RUST,0,2.22,L-4.51,7.48,3.45,6.75)
  for(let sign of [-1,1])for(let j of [-1,0,1])windowBay(b,3.8*sign,2.36,L-4.53+j*2,1.63,1.53,sign,false)
  // The flank ferry uses the shared city batch. Its recessed metal and
  // shuttered windows need the same muted values as the playable craft.
  for(const [key,scale] of [['light',[.57,.33,.23]],['metal',[.36,.39,.42]]]){
    const col=b.group(key).col
    for(let i=0;i<col.length;i++)col[i]*=scale[i%3]
  }
  return b.finish('Night ferry')
}


