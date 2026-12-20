import * as T from 'three'
import {bindComb} from './hair-silk.js'
import {clamp,curve,mix,TAU,height,local} from './route.js'

const V=T.Vector3, temp=new V(),gap=new V(),direction=new V(), q=new T.Quaternion()
// A small tangent plane travels with the deck or roof under the actor.
// The guide is pushed first, then only the remaining tips of the rendered
// strands are projected. Keep the local knot attachment unchanged.
const surface=new V(),floorAxis=new V(),contactPoint=new V()
let surfaceActive=false
function setSurface(g,actor){
  const s=g?.section
  surfaceActive=!!s||actor.name==='Tumble'||actor.name==='Roll'
  surface.copy(actor.root.position)
  floorAxis.set(0,1,0)
  if(!s||s.kind==='studio')return
  if(!actor.keeper&&(g.flight||g.traverse&&g.traverse.pose!=='Tumble')){surfaceActive=false;return}
  const {u,v,y}=local(s,surface,g.time)
  const at=(x,z)=>height(s,x,z,y)
  const h=at(u,v)
  if(y-h>1.97||y-h<-.19||v<0||v>s.l){surfaceActive=false;return}
  surface.y+=h-y
  const dx=clamp((at(u+.13,v)-at(u-.13,v))/.26,-.68,.68)
  const dz=clamp((at(u,v+.13)-at(u,v-.13))/.26,-.54,.54)
  floorAxis.set(-s.cos*dx-s.sin*dz,1,-s.sin*dx+s.cos*dz).normalize()
}
function floorDistance(p){
  return (p.x-surface.x)*floorAxis.x+(p.y-surface.y)*floorAxis.y+(p.z-surface.z)*floorAxis.z
}
const gravity=new V(0,-9.81,0)
function tether(a,b,length,stiffness,weight=.5){
  gap.subVectors(b,a)
  const d=gap.length()
  if(d<.00001)return
  gap.multiplyScalar((1-length/d)*stiffness)
  if(weight)a.addScaledVector(gap,weight)
  b.addScaledVector(gap,weight-1)
}
// The guide for a lock of hair or a narrow ribbon is a simulated chain in world space.
// Restoring force follows the animated joint. Inertia remains independent of the pose.
class Chain{
  constructor(root,mesh,bone,guide,params={}){
    this.root=root
    this.map=new T.Matrix4();this.inv=new T.Matrix4()
    this.bone=bone
    this.bind=mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)]
    this.rest=guide.map(p=>new V(...p))
    this.nodes=this.rest.map((p,i)=>({p:p.clone(),prev:p.clone(),w:p.clone(),goal:p.clone(),delta:new V(),length:i?p.distanceTo(this.rest[i-1]):0}))
    this.pin=params.pin||1;this.flex=params.flex||1
    this.minZ=params.minZ
    this.clearance=(this.pin===2?.047:.022)*(params.scale??1)
    this.live=false
  }
  update(dt,time,wind,reset){
    this.map.multiplyMatrices(this.bone.matrixWorld,this.bind)
    this.inv.copy(this.map).invert()
    const nodes=this.nodes,n=nodes.length
    const snap=!this.live||reset||dt>.108
    for(let i=0;i<n;i++){
      const a=nodes[i]
      a.w.copy(this.rest[i]).applyMatrix4(this.map)
      if(snap){a.goal.copy(a.w);a.p.copy(a.w);a.prev.copy(a.w)}
    }
    this.live=true
    const steps=Math.max(1,Math.ceil(dt*120)),step=dt/steps
    for(let k=1;k<=steps;k++){
      for(let i=0;i<n;i++){
        const a=nodes[i],t=i/(n-1)
        temp.lerpVectors(a.goal,a.w,k/steps)
        if(i<this.pin){
          a.prev.copy(a.p)
          a.p.copy(temp)
        }else{
          // Transport part of the head motion between steps. The remainder drives
          // inertia. Damping against a stationary frame would blow the tail horizontal.
          const transfer=.81/steps
          gap.subVectors(a.w,a.goal).multiplyScalar(transfer)
          a.p.add(gap);a.prev.add(gap)
          const hold=mix(258,54,t)*this.flex
          direction.subVectors(a.p,a.prev).multiplyScalar(Math.exp(-step*7.5))
          a.prev.copy(a.p)
          a.p.add(direction)
          temp.sub(a.p).multiplyScalar(hold)
          temp.addScaledVector(gravity,1.24)
          temp.x+=Math.sin(time*4.4-i*.52)*1.23
          temp.z+=.85*Math.cos(time*5.19+i*.77)
          temp.addScaledVector(wind,1.16*t)
          a.p.addScaledVector(temp,step*step)
        }
      }
      for(let pass=0;pass<5;pass++){
        for(let i=this.pin;i<n;i++){
          const a=nodes[i]
          tether(nodes[i-1].p,a.p,a.length,1,i===this.pin?0:.42)
          if(i>=2)tether(nodes[i-2].p,a.p,this.rest[i].distanceTo(this.rest[i-2]),.2,i<=this.pin+1?0:.33)
          if(this.minZ){
            temp.copy(a.p).applyMatrix4(this.inv)
            if(temp.z<this.minZ(i,temp)){
              temp.z=this.minZ(i,temp)
              a.p.copy(temp).applyMatrix4(this.map)
            }
          }
          if(surfaceActive){
            const d=floorDistance(a.p),clearance=this.clearance
            if(d<clearance){
              a.p.addScaledVector(floorAxis,clearance-d)
              const normal=floorDistance(a.prev)-clearance
              if(normal>0)a.prev.addScaledVector(floorAxis,-normal)
              a.prev.lerp(a.p,.18)
            }
          }
        }
      }
    }
    for(let i=0;i<n;i++){
      const a=nodes[i]
      a.goal.copy(a.w)
      a.delta.copy(a.p).applyMatrix4(this.inv).sub(this.rest[i])
    }
  }
}
// Hair is fitted in head space while physics is integrated in metres.
// Scale about the same ear line used to fit the portrait in Blender.
const headGuide=([x,y,z],h,k)=>[x*h*k,(.896+(y-.896)*k)*h,(-.003+(z+.003)*k)*h]
class Lock{
  constructor(root,mesh,bone,h,tails,scale){
    let spine=[[0,.959,.058],[0,.967,.078],[0,.961,.095],[0,.941,.109],[0,.912,.112],[0,.88,.109],[0,.846,.1],[-.008,.819,.096],[-.014,.795,.097],[-.018,.77,.112]].map(p=>headGuide(p,h,scale))
    this.chain=new Chain(root,mesh,bone,spine,{pin:2,scale,minZ:i=>h*(-.003+scale*(i<3?.077:i<6?.081:.072))})
    this.parts=tails.map(m=>{
      const attr=m.geometry.attributes.position
      attr.setUsage(T.DynamicDrawUsage)
      if(m.geometry.userData.bands)return {attr,bend:bindComb(m.geometry,this.chain)}
      const orig=attr.array.slice()
      let coords=[]
      const nodes=this.chain.rest
      for(let j=0;j<attr.count;j++){
        const point=new V().fromBufferAttribute(attr,j)
        let best=Infinity,pair=0,k=0
        for(let i=0;i<nodes.length-1;i++){
          const axis=temp.subVectors(nodes[i+1],nodes[i])
          const f=clamp(direction.subVectors(point,nodes[i]).dot(axis)/axis.lengthSq())
          const d=direction.lerpVectors(nodes[i],nodes[i+1],f).distanceToSquared(point)
          if(d<best){best=d;pair=i;k=f}
        }
        coords.push([this.chain.nodes[pair],this.chain.nodes[pair+1],k])
      }
      return {attr,orig,coords}
    })
  }
  update(dt,time,wind,reset){
    this.chain.update(dt,time,wind,reset)
    const clip=surfaceActive&&this.chain.nodes.some(v=>floorDistance(v.p)<.16)
    for(let p of this.parts){
      const {attr,orig,coords}=p
      if(p.bend)p.bend(dt,reset)
      else{
        for(let i=0;i<coords.length;i++){
          const [a,b,t]=coords[i]
          temp.lerpVectors(a.delta,b.delta,t)
          contactPoint.fromArray(orig,i*3).add(temp)
          attr.setXYZ(i,contactPoint.x,contactPoint.y,contactPoint.z)
        }
      }
      if(clip)for(let i=0;i<attr.count;i++){
        contactPoint.fromBufferAttribute(attr,i).applyMatrix4(this.chain.map)
        const d=floorDistance(contactPoint)
        if(d>=.011)continue
        contactPoint.addScaledVector(floorAxis,.011-d).applyMatrix4(this.chain.inv)
        attr.setXYZ(i,contactPoint.x,contactPoint.y,contactPoint.z)
      }
      attr.needsUpdate=true
    }
  }
}
class Ribbon{
  constructor(root,mesh,bone,guide,width,color,gold,hair,scale=1){
    this.chain=new Chain(root,mesh,bone,guide,{pin:1,scale,flex:.68,minZ:hair?()=>.12*scale:undefined})
    const g=new T.BufferGeometry(),n=guide.length
    this.width=width
    this.pos=new T.BufferAttribute(new Float32Array(n*3*3),3).setUsage(T.DynamicDrawUsage)
    const indices=[],rgb=[]
    for(let i=0;i<n;i++){
      let j=i*3
      rgb.push(...new T.Color(gold).toArray(),...new T.Color(color).toArray(),...new T.Color(color).toArray())
      if(i<n-1)indices.push(j,j+1,j+3,j+1,j+4,j+3,j+1,j+2,j+4,j+2,j+5,j+4)
    }
    g.setIndex(indices);g.setAttribute('position',this.pos);g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    this.mesh=new T.Mesh(g,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.65}))
    this.mesh.userData={ribbon:true,isHair:hair}
    this.mesh.name=hair?'Knot ribbon':'Sash end'
    this.mesh.frustumCulled=false
    root.add(this.mesh)
    this.inv=new T.Matrix4();this.root=root
  }
  update(dt,time,wind,reset){
    const c=this.chain
    c.update(dt,time,wind,reset)
    this.inv.copy(this.root.matrixWorld).invert()
    const n=c.nodes.length
    for(let j=0;j<n;j++){
      const t=j/(n-1)
      const width=this.width*(.7+.27*Math.sin(t*2.3))
      temp.copy(c.nodes[j].p).applyMatrix4(this.inv)
      const a=t*Math.sin(time*3.5-2.1*t)
      for(let i=0;i<3;i++){
        const w=width*[-.5,-.32,.5][i]
        this.pos.setXYZ(3*j+i,temp.x+w*Math.cos(a),temp.y-(j===n-1?w*.57:0),temp.z+w*Math.sin(a))
      }
    }
    this.pos.needsUpdate=true;this.mesh.geometry.computeVertexNormals()
  }
}
// A cylindrical cloth control mesh. Pinned at the shoulders/waist, the lower edges solve
// for stretch and bending, with an elliptical torso collision. High resolution pieces
// share the field so their seam vertices cannot separate as the outfit flexes.
class Panel {
  constructor(parts,h,skirt){
    const cols=this.cols=16,rows=this.rows=skirt?7:4
    this.skirt=skirt
    this.start=skirt?.535:.702
    this.end=skirt?.122:.599
    this.height=h
    this.nodes=[]
    this.links=[]
    const cell=(i,j)=>this.nodes[i*cols+(j+cols)%cols]
    for(let y=0;y<rows;y++){
      const v=y/(rows-1)
      for(let j=0;j<cols;j++){
        const a=TAU*j/cols
        const rx=h*(skirt?mix(.083,.155,v):mix(.093,.096,v))
        const rz=h*(skirt?mix(.068,.102,v):mix(.074,.072,v))
        const center=skirt?-.004:-.026
        const p=new V(rx*Math.cos(a),h*mix(this.start,this.end,v),rz*Math.sin(a)+center*h)
        this.nodes.push({p,center:center*h,rx,rz,rest:p.clone(),prev:p.clone(),delta:new V(),angle:a,v})
      }
    }
    const link=(a,b,f)=>this.links.push([a,b,a.p.distanceTo(b.p),f])
    for(let i=1;i<rows;i++)for(let j=0;j<cols;j++){
      link(cell(i-1,j),cell(i,j),.95)
      link(cell(i,j-1),cell(i,j),.72)
      link(cell(i-1,j-1),cell(i,j),.36)
      if(i>1)link(cell(i-2,j),cell(i,j),.25)
    }
    this.parts=[]
    for(let mesh of parts){
      const attr=mesh.geometry.attributes.position
      const orig=attr.array.slice(),map=[]
      for(let i=0;i<attr.count;i++){
        const x=attr.getX(i)/h,y=attr.getY(i)/h,z=attr.getZ(i)/h
        const v=(this.start-y)/(this.start-this.end)
        const alpha=skirt?curve((.543-y)/.202)*curve((y-.10)/.04):curve((.704-y)/.08)*(1-curve((Math.abs(x)-.096)/.041))*curve((y-.568)/.034)
        if(alpha<.0001)continue
        const a=(TAU+Math.atan2((z+(skirt?.004:.026))*(skirt?1.39:1.34),x))%TAU
        const u=a/TAU*cols, t=clamp(v)*(rows-1)
        const k=Math.floor(u),j=Math.min(rows-2,Math.floor(t))
        map.push({i,alpha,k:u-k,t:t-j,a:cell(j,k),b:cell(j,k+1),c:cell(j+1,k),d:cell(j+1,k+1)})
      }
      if(map.length){
        attr.setUsage(T.DynamicDrawUsage)
        this.parts.push({attr,orig,map})
      }
    }
  }
  update(dt,time,force,reset){
    const stiff=this.skirt?51:157, speed=this.skirt?1.12:1
    if(reset)for(let n of this.nodes){n.p.copy(n.rest);n.prev.copy(n.rest)}
    const passes=Math.max(1,Math.ceil(dt*90)),step=dt/passes
    for(let it=0;it<passes;it++){
      for(let a of this.nodes){
        if(!a.v)continue
        temp.subVectors(a.p,a.prev).multiplyScalar(Math.exp(-step*7))
        a.prev.copy(a.p);a.p.add(temp)
        const flap=.6*Math.sin(a.angle*3+time*6.3+a.v*2)+.41*Math.cos(a.angle*4+time*3.9)
        direction.subVectors(a.rest,a.p).multiplyScalar(stiff)
        direction.addScaledVector(force,(.27+.73*a.v)*(1+.22*flap)*speed)
        direction.y+=flap*(1.53+.28*Math.abs(force.z))-.44
        direction.x+=2*flap*Math.cos(a.angle);direction.z+=2*flap*Math.sin(a.angle)
        a.p.addScaledVector(direction,step*step)
      }
      for(let n=0;n<3;n++){
        for(const [a,b,d,k] of this.links)tether(a.p,b.p,d,k,a.v===0?0:.5)
        for(let a of this.nodes){
          if(!a.v)continue
          const radius=Math.hypot(a.p.x/a.rx,(a.p.z-a.center)/a.rz)
          const min=1-(this.skirt?.154:.029)
          if(radius<min){
            a.p.x*=min/radius
            a.p.z=a.center+(a.p.z-a.center)*min/radius
          }
          temp.subVectors(a.p,a.rest).clampLength(0,(this.skirt?.21:.05)*a.v+.005)
          a.p.addVectors(a.rest,temp)
        }
      }
    }
    for(let n of this.nodes)n.delta.subVectors(n.p,n.rest)
    for(let {attr,orig,map} of this.parts){
      for(let {i,alpha,k,t,a,b,c,d} of map){
        temp.lerpVectors(a.delta,b.delta,k).lerp(direction.lerpVectors(c.delta,d.delta,k),t).multiplyScalar(alpha)
        attr.setXYZ(i,orig[i*3]+temp.x,orig[i*3+1]+temp.y,orig[i*3+2]+temp.z)
      }
      attr.needsUpdate=true
    }
  }
}
export class Drapery{
  constructor(actor,meshes){
    this.root=actor.root
    this.chains=[]
    this.prev=new V()
    this.vel=new V();this.wind=new V()
    this.savedAngle=0
    this.ready=false
    this.actor=actor
    const body=meshes.find(m=>m.isSkinnedMesh)
    const isKeeper=actor.keeper
    const h=isKeeper?1.81:1.73
    const fit=meshes.find(m=>m.userData.assemblyLayer==='Skull')?.userData.portraitScale??1
    const head=actor.bone('Head'),hips=actor.bone('Hips')
    if(!isKeeper){
      this.chains.push(new Lock(this.root,body,head,h,meshes.filter(m=>m.userData.assemblyLayer==='Ponytail'),fit))
    }
    for(const dir of [-1,1]){
      const guide=[]
      if(isKeeper){
        for(let j=0;j<11;j++){
          const t=j/10
          guide.push(headGuide([dir*(.018+.032*t+.012*Math.sin(t*5))/h,.978-t*(.21+dir*.024),.045+.049*Math.sin(t*1.84)],h,fit))
        }
        this.chains.push(new Ribbon(this.root,body,head,guide,.028*fit,0xf5d8a1,0xb43126,true,fit))
      }else{
        for(let j=0;j<7;j++){
          let t=j/6
          // Anchor the ends at the hip knot, outside the layered trouser seat.
          guide.push([h*(.085+dir*.005+t*.016),h*(.573-(.132+dir*.034)*t),h*(.054+.026*t+dir*.003)])
        }
        this.chains.push(new Ribbon(this.root,body,hips,guide,.033,dir===1?0x722519:0x9b3f23,0xd09748,false))
      }
    }
    let tags=isKeeper?['Robe','Tunic','SockR']:['Sash','Jacket','CuffL','Trousers']
    this.panel=new Panel(meshes.filter(m=>tags.includes(m.userData.assemblyLayer)),h,isKeeper)
    this.face=0
    this.v=new V()
  }
  update(dt,time,face,reset=false,mock=0,g=null){
    if(dt<.00001&&this.ready)return
    setSurface(g,this.actor)
    const plane=this.actor.groundFabric?.value
    if(plane){
      if(surfaceActive)plane.set(floorAxis.x,floorAxis.y,floorAxis.z,-floorAxis.dot(surface))
      else plane.set(0,0,0,1)
    }
    dt=Math.max(dt,1/240)
    const p=this.root.position
    const cut=reset||!this.ready||dt>.125||this.prev.distanceToSquared(p)>6
    this.ready=true
    const d=Math.min(.067,dt)
    const velocity=temp.subVectors(p,this.prev).multiplyScalar(1/dt)
    if(cut){this.vel.set(0,0,0);velocity.set(0,0,0)}
    const ang=cut?0:Math.atan2(Math.sin(face-this.face),Math.cos(face-this.face))/dt
    const v=velocity
    this.wind.set(1.7+.9*Math.cos(time*1.28),.22*Math.sin(time*1.98),.58)
    this.wind.addScaledVector(v,-.83).clampLength(0,13)
    this.wind.z+=mock
    this.v.copy(this.vel).sub(v).multiplyScalar(.93).add(this.wind)
    this.v.y+=.1*velocity.length()
    this.v.applyAxisAngle(direction.set(0,1,0),face)
    this.v.x-=clamp(ang,-10,10)*.91
    this.v.multiplyScalar(2.17).clampLength(0,24)
    this.vel.lerp(v,1-Math.exp(-dt*8))
    this.face=face;this.prev.copy(p)
    for(let chain of this.chains)chain.update(d,time,this.wind,cut)
    this.panel.update(d,time,this.v,cut)
  }
}
