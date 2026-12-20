// Distances are metres. Station is distance along a section. Offset is distance to the right.
export const PI = Math.PI, TAU = Math.PI*2
export const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
export const mix=(a,b,t)=>a+(b-a)*t
export const curve=t=>clamp(t)**2*(3-2*clamp(t))
export const ease=(a,b,rate,dt)=>mix(a,b,1-Math.exp(-rate*dt))
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
export const turn=(a,b,rate,dt)=>a+angleDelta(a,b)*(1-Math.exp(-dt*rate))
export const facing=(p,q)=>Math.atan2(q.x-p.x,p.z-q.z)
export const dist=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
export const vec=a=>({x:Math.sin(a),z:-Math.cos(a)})
export const seed=n=>()=>{
  n=(Math.imul(1664525,n)+1013904223)>>>0
  return n/4294967296
}
export const R = Math.PI/2
export const ORIGIN = 'Eaves of Yulan'
export function path(){
  let list=[]
  function add(name,kind,x,y,z,yaw,l,w,opt={}){
    let index=list.length
    let s={id:index,name,kind,x,y,z,yaw,l,w,cos:Math.cos(yaw),sin:Math.sin(yaw),...opt}
    list.push(s)
    return s
  }
  add(ORIGIN,'roof',0,0,5,0,24,14.7,{start:5,exit:'grapple',fold:3.4})
  add('The floating bazaar','ship',-6.1,.6,-32,-R,47,10.8,
    {motion:[.14,.31,.64,.71],start:10,landing:'silk',exit:'grapple',tint:0})
  add('Gallery of the moon','gallery',-77,1.65,-32,-R,32,10,{start:5.7})
  add('Court of first bloom','court',-109,1.65,-32,-R,27,21,
    {duel:1,start:1.65,exit:'grapple',tree:0,zone:5.6})
  // Waterfall quarter. The red cord is first introduced on an unbroken span.
  add('The wind chimes','ropeway',-165,2.4,-32,-R,31,5.8,
    {start:4,exit:'jump',hazards:[['low',15.1]],seals:[[1.36,21.8]]})
  add('Tea kiln roofs','roof',-198.75,2.4,-32,-R,22,12,
    {start:2.4,exit:'jump',fold:2.7,seals:[[-1.88,10]]})
  add('Westward stairs','terrace',-223.65,2.14,-32,-R,27,9.3,
    {exit:'grapple',ring:[0,41,5.6],hazards:[['weight',12.8]],seals:[[-2.23,14.7]]})
  add('Rain on the gorge','bridge',-265,5.75,-49,0,34,6.8,
    {gorge:1,start:5.3,exit:'jump',hazards:[['low',15],['low',23.24]],seals:[[1.97,10.7]]})
  add('Firefly heights','roof',-265,5.55,-85.82,0,28,13,
    {start:2,fold:3,gorge:2,exit:'jump',seals:[[1.64,14.9]]})
  add('Thousand silk ribbons','ferry',-265,5.3,-116.56,0,22,8.7,
    {motion:[1.41,.18,.29,1.22],exit:'jump',seals:[[-1.91,12]]})
  add('Court of red rain','court',-265,5.08,-141.33,0,27,21,
    {duel:2,start:1.9,tree:1,exit:'grapple',zone:3.8,ring:[0,42,6.52],relay:[11.3,64,9.45]})
  // The lantern fleet. Use two consecutive eyes to climb above the water.
  add('The silk convoy','ship',-236.2,11,-209.8,R,47,10.8,
    {motion:[.38,.43,1.34,.72],start:10,landing:'silk',tint:1,exit:'grapple',seals:[[1.72,10.8],[1.25,31.45]]})
  add('The tea merchants','roof',-160.5,14.1,-209.8,R,31,14,
    {exit:'jump',start:6,gorge:3,fold:3.3,seals:[[-2.26,20.1]]})
  add('Two paths across the sky','split',-126.64,14.17,-209.8,R,42,12,
    {exit:'jump',hazards:[['low',16,-1],['low',26,-1],['weight',20,1]],seals:[[-3.1,21]]})
  add('Columns of incense','terrace',-81.85,13.9,-209.8,R,27,9.2,
    {gorge:3,exit:'grapple',hazards:[['weight',9],['weight',17.1]],seals:[[2.35,12.7]]})
  add('The crane procession','ropeway',-24.45,16.4,-209.8,R,35,5.9,
    {start:5,exit:'walk',hazards:[['low',13.8],['high',22.52]],seals:[[-1.41,18.75]]})
  add('Court of white jade','court',10.55,16.4,-209.8,R,27,21,
    {duel:3,start:1.72,tree:2,exit:'grapple',zone:3.8})
  // Star road. The last ascent asks for all three traversal skills.
  add('The weaver’s path','bridge',66.17,20.6,-209.8,R,26,7.7,
    {start:4.3,exit:'grapple',ring:[0,40,5.26],hazards:[['high',12.35]],seals:[[2.01,16.4]]})
  add('Sword peak','roof',106.2,23.45,-227,0,34,13.7,
    {start:5,exit:'grapple',gorge:1,fold:3.7,seals:[[1.84,15.92],[-1.8,23.46]]})
  add('The golden flotilla','ship',106.2,24.9,-291.2,0,47,10.8,
    {motion:[1.56,.52,.53,.98],start:5.6,tint:2,exit:'jump',seals:[[-1.31,16.4]],hazards:[['low',26]]})
  add('String of stars','ropeway',106.2,26.1,-341.02,0,33,5.76,
    {exit:'grapple',gorge:4,ring:[0,47,5.55],hazards:[['high',9.31],['low',18.2]],seals:[[1.55,24.14]]})
  add('House of quiet snow','gallery',89.2,29.4,-388,-R,32,10,
    {start:5.1,hazards:[['low',17.7]],seals:[[-2.1,24.56]]})
  add('Court of the last ember','court',57.2,29.4,-388,-R,27,21,
    {duel:4,start:1.72,tree:3,exit:'grapple',zone:3.8,ring:[0,42,6.1],relay:[-4.61,65,9.73]})
  add('The last thousand steps','bridge',-25.8,36.4,-388,-R,33,8.8,
    {start:5,exit:'walk',seals:[[0,24.5]],ceremony:true})
  add('The bell of dawn','belfry',-58.8,36.4,-388,-R,34,12,
    {start:1.74,exit:'finish',ceremony:true})
  // The first hidden crane lies on the market silk. Every crane can be recovered on retry.
  list[1].seals=[[-1.66,10.85]]
  list[2].seals=[[2.12,20.1]]
  list[1].vaults=[24.7]
  list[7].vaults=[28.35]
  list[9].vaults=[9.1]
  list[11].vaults=[26.76]
  list[12].wall=[12.61,18.79]
  list[17].vaults=[18.65]
  list[18].wall=[11.55,19.6]
  list[23].vaults=[13.33]
  for(let s of list)s.district=s.id<4?0:s.id<=10?1:s.id<=16?2:s.id<23?3:4
  return list
}
export const chapters=['Festival night','The hanging gardens','The cloud convoy','The star road','The bell of dawn']
export const CHAPTERS=[0,4,11,17,23]
export const totalSeals=route=>route.reduce((n,s)=>n+(s.seals?.length||0),0)
export function fork(v,L){
  return curve((v-3)/7.3)*curve((L-v-3)/7.3)
}
export function motion(s,t){
  let m=s.motion
  return m?{x:m[0]*Math.sin(m[3]*t+.14),y:m[1]*Math.sin(m[3]*t+.86),z:m[2]*Math.sin(m[3]*t)}:{x:0,y:0,z:0}
}
export function local(s,p,t=0){
  const a=motion(s,t), x=p.x-s.x-a.x,z=p.z-s.z-a.z
  return {u:s.cos*x+s.sin*z,v:s.sin*x-s.cos*z,y:p.y-s.y-a.y}
}
export function world(s,u,v,t=0,y=0){
  const a=motion(s,t)
  return {x:s.x+s.cos*u+s.sin*v+a.x,y:s.y+y+a.y,z:s.z+s.sin*u-s.cos*v+a.z}
}
export function ridge(s,u,v){
  const w=clamp(Math.abs(u)/(s.w/2))
  const k=clamp(Math.abs(v/s.l-.5)*2)
  return -(s.fold||2.45)*(w*1.72-w*w*.72)+.49*k**7*(.56+w*1.55)+.12*clamp(1-Math.abs(u)*2.5)
}
export function canopy(u,v){
  const d=Math.abs(v-10.35)/3.85
  return 3.8-.58*(1-d*d)+.47*(u/3.38)**2
}
export function marketPlan(s){
  const start=s.landing==='silk'?14.8:5.20,end=s.l-8.9
  const n=Math.max(3,Math.round((end-start)/3.78))
  const pin=s.tint|0,side=pin%2?-1:1
  const roomStart=Math.min(n-2,[2,3,5,1][pin]??2)
  return {start,end,n,pitch:(end-start)/n,pin,side,roomStart}
}
// Silks are one-way surfaces. A dropped boot can land on the wings or the
// stall awnings. A runner already under them keeps the planks as support.
export function silkLevel(s,u,v){
  const r=Math.abs(u)
  if(s.landing==='silk'&&v>=6.5&&v<14.2&&r<5.32001){
    const panel=(v-6.5)*3/7.7
    const outer=3.72-.25*Math.sin(PI*(panel%1))
    return mix(canopy(Math.min(3.38,r),v),outer,clamp((r-3.38)/1.94))
  }
  if(r<2.341||r>5.46)return null
  const {start,end,n,pitch,side,roomStart}=marketPlan(s)
  if(v<start-.024||v>end+.032)return null
  const bay=clamp(Math.floor((v-start)/pitch),0,n-1)
  const t=clamp((v+.024-start-bay*pitch)/(pitch+.056))
  const x=clamp((r-2.341)/(Math.min(5.35,s.w*.5)+.11-2.341))
  const room=Math.sign(u)===side&&bay>=roomStart&&bay<roomStart+2
  return stallLevel(t,x,room)
}
export function stallLevel(t,x,room){
  const crest=Math.sin(t*PI),sag=Math.sin(x*PI)
  const crease=.044*Math.sin(PI*t*9+1.25*x)*(.45+.55*Math.abs(x*2-1))+.023*Math.sin(PI*t*13)
  return mix(3.92,3.81,x)-.47*crest-.26*sag-.059*sag*crest+crease-(room?.435*(1-.75*crest):0)
}
export function height(s,u,v,y=30){
  if(s.kind==='roof')return ridge(s,u,v)
  if(s.kind==='ship'){
    if(y>=2.58){const cloth=silkLevel(s,u,v);if(cloth!=null)return cloth}
    return .02+curve((v-(s.l-8))/6)*1.4 + 1.08*curve((4.5-v)/4.5)
  }
  if(s.kind==='ropeway')return -2.15*Math.sin(clamp(v/s.l)*PI)
  if(s.kind==='split')return fork(v,s.l)*(u<0?2.26:-.85)
  if(s.kind==='bridge')return .68*Math.sin(clamp(v/s.l)*PI)
  return 0
}
export function ground(s,u,v,t=0,y=30){
  return world(s,u,v,t,height(s,u,v,y))
}
export function ringPosition(s,next,t,second=false){
  if(!next||s.exit!=='grapple')return null
  if(second&&s.relay)return world(s,s.relay[0],s.relay[1],t,s.relay[2])
  if(s.id===0)return world(next,0,-5.05,t,2.82)
  if(s.ring)return world(s,...s.ring.slice(0,2),t,s.ring[2])
  const a=world(s,0,s.l,t),b=world(next,0,0,t)
  return {x:mix(a.x,b.x,.5),z:mix(a.z,b.z,.5),y:Math.max(a.y,b.y)+3.6}
}
export function objective(s,next,t){
  if(!next)return world(s,0,s.l-3,t)
  return s.exit==='grapple'?ringPosition(s,next,t):world(next,0,3,t)
}
export const limits=(s,v,y=0)=>{
  if(s.kind==='ship'&&y>2.58&&v>5.16&&v<s.l-8.85)return 5.32
  if(s.kind==='ship')return 1.64+1.51*curve(((s.landing==='silk'?15.2:6.2)-v)/3.18)+1.84*curve((v-s.l+8.93)/4)
  if(s.kind==='gallery')return s.w/2-1.6
  if(s.kind==='court'&&v>s.l-6)return mix(s.w*.5-.98,2.54,curve((v-s.l+6)/3.73))
  if(s.kind==='court')return s.w*.5-.98
  if(s.kind==='belfry')return s.w*.5-1.48
  if(['terrace','bridge','ropeway','ferry','split'].includes(s.kind))return s.w/2-.56
  return Infinity
}

export function hazardU(s,h,t){
  if(h[0]!=='weight')return (h[2]||0)*3
  return h[2]?h[2]*3.08+1.69*Math.sin(t*2.34+h[1]):Math.min(3.25,s.w*.37)*Math.sin(t*1.96+h[1]*.83)
}
export function cranePoint(s,k,t){
  const [u,v]=s.seals[k]
  const p=ground(s,u,v,t)
  p.y+=1.19+.165*Math.sin(3.4*t+k+s.id)
  return p
}
