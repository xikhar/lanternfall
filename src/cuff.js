import * as T from 'three'

// The socket on RForearm stays 34 mm behind the hand. The actual wrist is
// offset from that bone and narrows obliquely under the old jacket bindings.
// The following dimensions are millimetres in the local frame of the socket.
const {sin,cos,PI}=Math
const tau=PI*2
const V=T.Vector3
const pigment=new Map()
function color(hex){
  let value=pigment.get(hex)
  if(!value){value=new T.Color(hex);pigment.set(hex,value)}
  return value
}
function wrist(a,y,h=0){
  const t=y/26
  const x=8.95-4.15*t,z=12.84-8.56*t
  const rx=31.85-3.45*t,rz=34.3-3.31*t
  return new V(x+(rx+h)*cos(a)-(2.74+3.3*t)*sin(a),y,z+(rz+h)*sin(a))
}

// Parametric strips keep a real bevel on the rims and screw heads, even in
// profile. Welded rings share normals. Bake all pieces per finish, once.
class Pieces{
  p=[];c=[];uv=[];index=[]
  strip(steps,rows,at,loop=true){
    const n=steps+(loop?0:1),start=this.p.length/3
    for(let j=0;j<rows;j++)for(let i=0;i<n;i++){
      const [v,tint,wear=1,u=v.x+.37*v.z,w=v.y+.53*v.z]=at(i/steps,j,i)
      const ink=color(tint)
      this.p.push(v.x*.001,v.y*.001,v.z*.001)
      this.c.push(ink.r*wear,ink.g*wear,ink.b*wear)
      this.uv.push(u*.023,w*.023)
      if(j>0&&i<steps){
        const a=start+(j-1)*n+i,b=start+(j-1)*n+(i+1)%n
        this.index.push(a,b,b+n,a,b+n,a+n)
      }
    }
  }
  finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.index)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

// A fine, shallow cut at hand scale over a mottled leather grain. The
// same tile modulates roughness on the matte hide and the polished fittings.
function finishMap(){
  const n=128,data=new Uint8Array(n*n*4)
  let state=4553
  for(let i=0;i<n*n;i++){
    state=(Math.imul(1664525,state)+1013904223)>>>0
    const x=i%n*tau/n,y=Math.floor(i/n)*tau/n
    const grain=(state/4294967296-.5)*62
    const patina=13*sin(x*5+2*cos(y*3))+6*sin(y*13+cos(x*11))+8*sin(y*3-x*4)
    const scratch=Math.max(0,cos(x*4-y*17+.45*sin(x*3)))**24
    const v=Math.min(255,222+grain+patina+29*scratch)
    data[i*4]=data[i*4+1]=data[i*4+2]=v
    data[i*4+3]=255
  }
  const t=new T.DataTexture(data,n,n)
  t.name='Burnished hide and bronze'
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.magFilter=T.LinearFilter
  t.minFilter=T.LinearMipmapLinearFilter
  t.generateMipmaps=true
  t.needsUpdate=true
  return t
}

function leather(body){
  // A compressed lining rolls beneath the sleeve at the back. A double
  // welt and a softer inner lip leave room for flexion at the wrist.
  const lining=[
    [-20,-11,0x231511],[-24,-7,0x311a16],[-25,-.1,0x44241a],
    [-24.6,1.3,0x734129],[-23.5,1.9,0x8c5132],[-21.6,1.83,0x5b301f],
    [-20,1.08,0x412018],[-17.7,.83,0x56301e],[-15.5,.95,0x60371e],
    [13,1.14,0x72422b],[15.7,1.7,0x683621],[17.6,2.15,0x8a5032],
    [18.8,1.9,0x70402a],[19.8,.14,0x50301d],[20,-3.7,0x331d15],
    [15,-12,0x251612]
  ]
  const strap=[
    [-14,.27,0x291616],[-13.6,2.04,0x482117],[-12.8,2.87,0x905434],
    [-11.65,2.79,0x592d21],[6.51,2.36,0x5a2a1c],
    [7.35,2.76,0x8d5332],[8.52,2.65,0x753c28],
    [9.2,2.12,0x54281b],[9.85,.34,0x331911]
  ]
  const warp=a=>.78*sin(a-.41)+.29*sin(3*a+.9)
  function band(rows,bias){
    body.strip(32,rows.length,(t,j)=>{
      const a=t*tau,[flat,h,c]=rows[j]
      const y=flat+warp(a)*bias
      const wear=.88+.112*sin(a*5+flat*.12)+.098*sin(a*13-flat*.32)
      return [wrist(a,y,h+.122*cos(a*9+.06*y)),c,wear]
    })
  }
  band(lining,.4);band(strap,1)
  // The two rows of pale flax tuck into the raised lower edges.
  for(const y of [-17.46,12.65])for(let i=0;i<47;i++){
    const angle=(i+.17)*tau/47
    body.strip(1,2,(t,j)=>{
      const a=angle+.081*t
      const k=y+.4*warp(a)+j*.71+.28*t
      return [wrist(a,k,y<0?1.25:1.56),j?0xbb8453:0x875132,.91+.084*sin(i*3.7)]
    },false)
  }
}

// A bezel sits in a tangent seat. Its side skirt sinks into the curved
// strap while its dial and rose are only slightly cambered.
function seat(a,centerY){
  const center=wrist(a,centerY,2.7)
  const across=wrist(a+.01,centerY).sub(wrist(a-.01,centerY)).normalize()
  const n=new V(across.z,0,-across.x)
  const slope=wrist(a,centerY+.5).sub(wrist(a,centerY-.5)).dot(n)
  const along=new V(0,1,0).addScaledVector(n,slope).normalize()
  const out=along.clone().cross(across).normalize()
  return (u,v,h)=>center.clone().addScaledVector(across,u)
    .addScaledVector(along,v).addScaledVector(out,h-u*u*.0044)
}

function turn(parts,base,rows,n=24,scallop=0){
  parts.strip(n,rows.length,(t,j)=>{
    const a=t*tau,[radius,h,tint]=rows[j]
    const r=radius*(1+scallop*cos(6*a))
    return [base(cos(a)*r,sin(a)*r,h),tint,.93+.063*cos(3*a+.57*j)]
  })
}
function rivet(parts,at,r=1.85){
  turn(parts,at,[[r,-.42,0x472917],[r,.31,0x8e5d31],
    [r*.68,.84,0xbd8a4b],[r*.04,.97,0xdba766]],r<1?5:7)
}

// Two folded feet pass beneath each housing and end in peened brass pins.
function catches(metal,axis){
  for(const q of [-1,1]){
    const rows=[
      [.29,9.2], [.42,9.0], [.56,7.8], [.68,5.9], [.79,6.05], [.91,4.2], [.98,.77]
    ]
    const ridges=[[-1,1.44,0x372617],[-.86,3.56,0xa77640],[-.62,3.95,0x846039],
      [0,4.27,0x5d3b24],[.62,3.95,0x755131],[.86,3.56,0xc39250],[1,1.44,0x452517]]
    metal.strip(ridges.length-1,rows.length,(t,j,i)=>{
      const [d,w]=rows[j],[f,h,c]=ridges[i]
      return [wrist(axis+q*d,-2.25+w*f,h),c]
    },false)
    const a=axis+q*.765
    const pin=seat(a,-2.25)
    rivet(metal,(u,v,h)=>pin(u,v,h+1.45))
  }
}

function iris(metal,glass){
  // The inner face points toward the eyes during the idle inspection.
  const angle=2.91
  const at=seat(angle,-2.07)
  catches(metal,angle)
  turn(metal,at,[
    [16.3,-5.9,0x38291c],[17.2,-1.9,0x52351d],[17.2,.17,0x82633a],
    [16.7,1.06,0xbe9151],[16.1,1.13,0x765833],[15.5,1.21,0x4f3420]
  ],30,.054)
  turn(metal,at,[
    [15.62,.84,0x493321],[15.54,2.11,0x8c6b43],[14.98,2.86,0xc69760],
    [14.27,3.03,0xd5a663],[13.62,2.87,0xa9793f],[12.96,2.13,0x64472c],
    [12.77,1.62,0x342819],[12.58,1.46,0x231918],[.06,1.43,0x372720]
  ],26)
  // Six overlapping, curved shutters frame a small lamp behind amber glass.
  for(let i=0;i<6;i++){
    const start=i*PI/3
    const sweep=[[12.25,0,1.94],[10.67,.116,2.03],[7.3,.39,2.18],[4.48,.93,2.41]]
    metal.strip(4,sweep.length,(t,j)=>{
      const [r,turn,d]=sweep[j]
      const a=start+turn+t*.987
      const c=t===0?0xc4995b:t===1?0x37281e:i%2?0x694932:0x7c5737
      return [at(r*cos(a),r*sin(a),d+.65*(1-t)),c]
    },false)
    const a=start+.469
    rivet(metal,(u,v,h)=>at(14.58*cos(a)+u,14.58*sin(a)+v,h+2.9),.72)
  }
  turn(metal,at,[[5.33,2.32,0x281a14],[5.07,3.28,0x97662f],
    [4.74,3.64,0xc39455],[4.06,3.53,0xd0a163],[3.74,2.86,0x5c2f15]],16)
  turn(glass,at,[[3.87,2.75,0x863114],[3.72,3.42,0xce5b1a],
    [2.85,4.07,0xee8c27],[1.47,4.43,0xffb548],[.032,4.52,0xffcd67]],14)
}

function seal(metal){
  const angle=-.18
  const at=seat(angle,-2.1)
  catches(metal,angle)
  // The outer keeper has an inlaid, ribbed paper lantern. Offset arches
  // leave dark slots between the ribs all the way to the lower ferrule.
  const oval=(u,v,h)=>at(u*1.03,v*.973,h)
  turn(metal,oval,[
    [14.9,-5.32,0x372419],[15.3,-.71,0x563d28],[15.24,1.53,0x8d6638],
    [14.53,2.08,0xc59451],[13.82,2.24,0xaf8049],[13.29,1.95,0x705331],
    [12.64,1.58,0x3b261b],[.08,1.53,0x372418]
  ],30,.078)
  turn(metal,oval,[[12.89,1.66,0x5e3d22],[12.24,2.19,0xae8043],
    [11.73,1.78,0x724b31]],16)
  turn(metal,(u,v,h)=>at(u,v*.794,h),[[8.5,1.41,0x271917],[8.32,2.06,0x51231a],
    [6.94,2.31,0x72281b],[.01,2.46,0x612017]],16)
  for(let rib of [-2,-1,0,1,2]){
    metal.strip(2,9,(t,j)=>{
      const k=j/8,u=rib*(1.67+2.16*sin(k*PI))
      return [at(u+(t-.5)*1.2,k*12-6,2.42+.53*sin(PI*t)+.26*sin(k*PI)),t===0?0x654124:t===1?0x966834:0xc89a53]
    },false)
  }
  for(let side of [-1,1]){
    metal.strip(2,3,(t,j)=>[at((t-.5)*9,(5.42+j*1.29)*side,j===1?3.53:2.3),
      j===1?0xc59962:0x8c5e31],false)
    rivet(metal,(u,v,h)=>at(u,v+9.19*side,1.8+h),1.18)
  }
}

let parts
function build(){
  const hide=new Pieces(),brass=new Pieces(),light=new Pieces()
  leather(hide)
  iris(brass,light)
  seal(brass)
  pigment.clear()
  const map=finishMap()
  return [
    [hide.finish(),{name:'Saddle leather',map,roughness:.86,metalness:.038}],
    [brass.finish(),{name:'Chased brass',map,roughness:.481,metalness:.682},'cuff'],
    [light.finish(),{name:'Amber lamp',roughness:.34,metalness:.17,emissive:0xce590e,emissiveIntensity:.81}]
  ]
}

export function cuff(arm){
  parts??=build()
  const root=new T.Group()
  root.name='Grapple cuff'
  for(const [geometry,params,finish] of parts){
    const material=new T.MeshStandardMaterial({...params,vertexColors:true,side:T.DoubleSide})
    if(params.map)material.roughnessMap=params.map
    if(finish)material.userData.keeperMaterial=finish
    const o=new T.Mesh(geometry,material)
    o.name=params.name
    root.add(o)
  }
  arm.add(root)
  return root
}
