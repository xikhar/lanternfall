import {Vector3 as V,BufferAttribute} from 'three'

const clamp=x=>x<=0?0:x>=1?1:x
function ramp(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const g=(d,r)=>Math.exp(-d*d/(r*r))
const names=['Index','Middle','Ring','Pinky']

// Hands bind as a palm, five independent articulated fingers and five
// nail plates per side. Find them by connected triangles and weights.
function islands(geom,skeleton){
  const {skinIndex,position}=geom.attributes
  const groups=new Int32Array(position.count).map((_,i)=>i)
  const root=i=>groups[i]===i?i:(groups[i]=root(groups[i]))
  const id=geom.index.array
  for(let j=0;j<id.length;j+=3){
    const n=root(id[j])
    groups[root(id[j+1])]=n
    groups[root(id[j+2])]=n
  }
  const parts=new Map()
  for(let i=0;i<groups.length;i++){
    const group=root(i),name=skeleton.bones[skinIndex.getX(i)].name
    if(!parts.has(group))parts.set(group,{side:name[0],indices:[]})
    const part=parts.get(group)
    part.indices.push(i)
    if(/[123]$/.test(name))part.digit=name.slice(1,-1)
  }
  return [...parts.values()]
}
// Millimetres from the wrist, measured in bind space. U points out of
// the back of the hand, V toward the index, W toward the fingertips.
function plane(side,points){
  const pos=k=>points.get(side+k)
  const w=pos('Middle2').clone().sub(pos('Middle1')).normalize()
  const v=pos('Index1').clone().sub(pos('Pinky1'))
  v.addScaledVector(w,-w.dot(v)).normalize()
  const u=w.clone().cross(v).multiplyScalar(side==='R'?1:-1)
  const wrist=pos('Hand'),axis=pos('Grip').clone().sub(wrist).normalize()
  const digits=names.map(name=>{
    const a=pos(name+'1'),b=pos(name+'2'),c=pos(name+'3')
    const d=a.clone().sub(wrist)
    return {name,y:d.dot(v),z:d.dot(w),p:b.clone().sub(wrist).dot(w),q:c.clone().sub(wrist).dot(w)}
  })
  return {wrist,axis,u,v,w,digits}
}
function details(m){
  m.geometry=m.geometry.clone()
  const geom=m.geometry,parts=islands(geom,m.skeleton)
  const {position:p,color:c,normal:n}=geom.attributes
  const original=n.clone(),map=new Float32Array(4*p.count)
  const rest=new Map(), inverse=m.bindMatrix.clone().invert()
  for(const [i,b] of m.skeleton.bones.entries()){
    const v=new V().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert())
    rest.set(b.name,v.applyMatrix4(inverse).multiplyScalar(1000))
  }
  // handPlane.w is zero on the palm, three on nails and thumb, and
  // the distance between the last two joints on the other fingers.
  const h={R:plane('R',rest),L:plane('L',rest)}
  const normalBlend=new Float32Array(p.count)
  const P=new V(),delta=new V(),N=new V()
  for(const {side,digit,indices} of parts){
    const {wrist,axis,u,v,w,digits}=h[side]
    const d=digits.find(r=>r.name===digit)
    // The separate nail plates have only distal influence.
    const nail=digit&&indices.every(i=>m.skeleton.bones[geom.attributes.skinIndex.getX(i)].name.endsWith('3'))
    for(const i of indices){
      P.fromBufferAttribute(p,i).multiplyScalar(1000)
      delta.copy(P).sub(wrist)
      const x=u.dot(delta),y=v.dot(delta),z=w.dot(delta)
      let du=0,dv=0,dw=0,light=1,heat=0
      map[4*i]=x;map[4*i+1]=y;map[4*i+2]=z
      if(nail){
        map[4*i+3]=3
        const edge=clamp((c.getX(i)-.77)*4)
        light=.92+.13*edge
        heat=.22
      }else if(!digit){
        const along=axis.dot(delta)
        const back=ramp(1,12,x)
        const front=ramp(-.1,-10,x)
        // Blend the raised metacarpal heads into the extensor tendons.
        const knuckle=ramp(53,78,z)*(1-ramp(90,102,z))
        const bed=ramp(22,63,z)*(1-ramp(76,95,z))
        const depth=ramp(19,38,z)*(1-ramp(91,100,z))
        let crown=0,tendon=0,web=0
        for(const row of digits){
          const offset=y-row.y
          const dx=y-row.y*(.57+.43*ramp(20,86,z))
          crown+=g(offset,6.8)*g(z-row.z+12,14.8)
          tendon+=g(dx,4.1)
          web+=g(offset,5.9)
        }
        const channel=1-clamp(web)
        const pad=g(y-15,18)*g(z-48,22)
        const heel=g(y+26,15)*g(z-47,27)
        const fold=g(y-22+.35*(z-35),3.1)*g(z-45,25)
        const valley=g(z-75-.18*y,4.1)*g(y,31)
        du=back*(2.84*crown-.77*channel*knuckle+bed*(1.3*tendon-.75))
        du+=front*(-1.7*pad-1.15*heel+1.12*g(y+5,18)*g(z-52,18))
        dv=-y*.052*depth*(1-.48*back)
        dw=-1.3*channel*ramp(76,93,z)
        const shade=back*(.23*channel*knuckle+.124*bed*(1-tendon))
        light=1-shade+.107*back*crown-front*(.21*fold+.20*valley+.073*channel*knuckle)
        // Match the exposed forearm at the shared seam, under the cuff.
        const wristEdge=1-ramp(.6,31,along)
        light+=.28*wristEdge
        if(along<.05)du=dv=dw=0
        heat=back*.84*crown+front*(.43*pad+.45*heel+.5*fold)
        normalBlend[i]=.58*depth
      }else if(d){
        const off=y-d.y
        const fold=z-d.p
        map[4*i+1]=off;map[4*i+2]=fold;map[4*i+3]=d.q-d.p
        const k1=g(z-d.p,4.1),k2=g(z-d.q,3.8)
        const k=Math.max(k1,k2)
        const web=g(z-d.z,8.6)
        const shaft=g(z-(d.p+d.z)*.5,13)+g(z-(d.p+d.q)*.5,9)
        // Leave the loaded pads on the calibrated wrap surface.
        const mask=ramp(-6.8,.5,x)
        const dorsal=ramp(.5,7,x)
        const lateral=ramp(2.7,8.6,Math.abs(off))
        const crease=g(z-d.p-2.5,1.45)+g(z-d.q-2.2,1.2)
        const inner=g(z-d.p,1.9)+g(z-d.q,2)
        const base=g(z-d.z-1.8,9)
        du=dorsal*(k1*1.39+k2*.78-.63*shaft+2.96*base)
        dv=-off*mask*(.071*shaft-.021*web+.042*g(z-d.q-7,5))
        light=1-lateral*(.186*web+.092+.068*shaft)-.12*crease*dorsal
        light-=.095*inner*(1-dorsal)+.12*web*(1-mask)
        light+=.078*k*dorsal+.041*base*dorsal
        heat=(.58*k+.34*base+.41*inner+.26*crease)*(.74+.26*dorsal)
        normalBlend[i]=.4*mask*(1-.72*base)
      }else{
        map[4*i+3]=3
        const a=rest.get(side+'Thumb2'),b=rest.get(side+'Thumb3')
        const k1=g(P.distanceTo(a),15),k2=g(P.distanceTo(b),14)
        const sidewall=ramp(27,53,y)
        light=1-.21*g(y-30,8)*g(z-42,18)-.14*k2
        heat=.56*k1+.41*k2
        normalBlend[i]=.24*sidewall
      }
      P.addScaledVector(u,du).addScaledVector(v,dv).addScaledVector(w,dw)
      p.setXYZ(i,.001*P.x,.001*P.y,.001*P.z)
      c.setXYZ(i,clamp(c.getX(i)*light*(1+.045*heat)),clamp(c.getY(i)*light*(1-.123*heat)),clamp(c.getZ(i)*light*(1-.102*heat)))
    }
  }
  geom.setAttribute('handPlane',new BufferAttribute(map,4))
  shade(m.material)
  geom.computeVertexNormals()
  for(let i=0;i<n.count;i++){
    N.fromBufferAttribute(original,i).lerp(delta.fromBufferAttribute(n,i),normalBlend[i]).normalize()
    n.setXYZ(i,N.x,N.y,N.z)
  }
  c.needsUpdate=p.needsUpdate=n.needsUpdate=true
}

export function detailHands(skins){
  for(const m of skins){
    const layer=m.userData.assemblyLayer
    if((layer==='Hands'||layer==='BaseHands')&&!m.geometry.hasAttribute('handPlane'))details(m)
  }
}

// Shade the skin folds using offsets in the unposed
// hand plane so the pigment stays with the articulated skin as it bends.
const folds=`
float handLine(float d,float width){
  float edge=width+.37*min(9.,fwidth(d));
  return (1.-smoothstep(0.,edge,abs(d)))*(width/edge);
}
vec3 handSkin(vec4 coord) {
  float x=coord.x,y=coord.y,z=coord.z;
  float dark=0., light=0.;
  if(coord.w<.5){
    float palm=1.-smoothstep(-6.,4.,x);
    float side=1.-smoothstep(25.,39.,abs(y));
    float hollow=z-58.-.25*y+.002*y*y+.84*sin(.12*y)+.11*sin(.64*y);
    float cradle=z-73.-.13*y+.0055*(y+4.)*(y+4.)+.53*sin(.17*y);
    float thumb=y-4.5-.016*(z-44.)*(z-44.)-.29*(z-45.)+.38*sin(z*.31);
    float inner=handLine(thumb,1.48)*handLine(z-45.,29.);
    float lines=handLine(hollow,1.52)*handLine(y-3.,33.)+handLine(cradle,1.31)*handLine(y+16.,33.)+inner;
    dark=palm*(.203*lines+.111*handLine(thumb,7.)*handLine(z-44.,41.)+.075*handLine(hollow,7.)*side);
    light=palm*(.102*handLine(hollow+1.34,1.6)*side+.087*handLine(thumb-1.4,1.6)*handLine(z-44.,35.));
  }else if(coord.w>10.){
    float finger=handLine(y,8.5);
    float knuckle=(z>coord.w*.5?z-coord.w:z)+.022*y*y;
    float back=smoothstep(-2.,4.,x);
    float folds=handLine(knuckle+1.05,1.1)+.82*handLine(knuckle-1.8,.92);
    dark=(.21-.07*back)*folds*finger;
    light=.084*handLine(knuckle-.46,1.4)*finger;
  }
  return vec3(1.)+vec3(.87,.98,.99)*light-vec3(.70,1.,1.06)*dark;
}
`
function shade(material){
  const prev=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-hand-v1'
  material.onBeforeCompile=function(shader,renderer){
    prev.call(this,shader,renderer)
    shader.vertexShader='attribute vec4 handPlane;\nvarying vec4 vHandPlane;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHandPlane=handPlane;')
    shader.fragmentShader='varying vec4 vHandPlane;\n'+folds+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=handSkin(vHandPlane);')
  }
  material.needsUpdate=true
}
