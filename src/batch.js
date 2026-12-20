import * as T from 'three'
import {seed, mix, PI, TAU, clamp} from './route.js'

const lut=new Map()
export function rgb(hex){
  if(Array.isArray(hex))return hex
  if(!lut.has(hex))lut.set(hex,new T.Color(hex).toArray())
  return lut.get(hex)
}
export const shade=(hex,f)=>rgb(hex).map(a=>a*f)
export const colMix=(a,b,f)=>rgb(a).map((v,i)=>mix(v,rgb(b)[i],f))
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k]
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const len=a=>Math.sqrt(dot(a,a))
export const unit=a=>mul(a,1/(len(a)||1))
export const blend=(a,b,k)=>[mix(a[0],b[0],k),mix(a[1],b[1],k),mix(a[2],b[2],k)]
const identity=p=>p
const UP=[0,1,0]
const WHITE=0xffffff
// Builders work in architectural coordinates. The third component is station along the route.
export class Batch{
  constructor(mats,random=828){
    this.mats=mats;this.groups=new Map()
    this.random=seed(random|0)
    this.lights=[];this.halos=[]
    this.to=identity
    this.factor=1
    this.space=null
  }
  frame(x,y,v,yaw,fn,scale=1){
    const old=this.to,fac=this.factor
    const c=Math.cos(yaw)*scale,s=Math.sin(yaw)*scale
    this.to=([u,h,w])=>old([x+u*c+w*s,y+h*scale,v+w*c-u*s])
    this.factor*=scale
    fn(this)
    this.to=old;this.factor=fac
  }
  group(k){
    let a=this.groups.get(k)
    if(!a){a={pos:[],norm:[],col:[],uv:[],index:[],bend:[]};this.groups.set(k,a)}
    return a
  }
  // All sidedness and texture axes come from the winding, so tilted planks and
  // curved eaves keep their grain in the same direction after placement.
  quad(k,color,p,q,r,s,uv=null,bend=null){
    const a=this.group(k)
    const base=a.pos.length/3
    p=this.to(p);q=this.to(q);r=this.to(r);s=this.to(s)
    const u=sub(q,p),v=sub(s,p)
    let nr=unit(cross(u,v))
      // Triangles (notably rod caps) can have the first and fourth corner
      // in common. Pick the non-degenerate face before normalizing.
      if(dot(nr,nr)<.01){
        const middle=sub(r,p)
        nr=unit(cross(u,middle))
        if(dot(nr,nr)<.01)nr=unit(cross(middle,v))
        if(dot(nr,nr)<.01)return
      }
    const corners=[p,q,r,s]
    const L=uv?uv[0]:len(u),H=uv?uv[1]:len(v)
    const X=uv?.[2]??p[0]*.31+p[2]*.13,Y=uv?.[3]??p[1]*.42
    const multi=Array.isArray(color)&&color.length===4
    const c=multi?null:rgb(color)
    for(let j=0;j<4;j++){
      let b=corners[j], tint=multi?rgb(color[j]):c
      a.pos.push(b[0],b[1],-b[2]);a.norm.push(-nr[0],-nr[1],nr[2])
      a.col.push(tint[0],tint[1],tint[2])
      a.bend.push(bend?bend[j]:0)
    }
    a.uv.push(X,Y,X+L,Y,X+L,Y+H,X,Y+H)
      a.index.push(base,base+1,base+2)
      if(dot(v,v)>0)a.index.push(base,base+2,base+3)
  }
  box(k,c,x,y,v,w,h,d){
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,n=v-d/2,f=v+d/2
    const A=[l,b,n],B=[r,b,n],C=[r,b,f],D=[l,b,f]
    const E=[l,t,n],F=[r,t,n],G=[r,t,f],H=[l,t,f]
    this.quad(k,c,A,B,F,E)
    this.quad(k,c,B,C,G,F)
    this.quad(k,c,C,D,H,G)
    this.quad(k,c,D,A,E,H)
    this.quad(k,c,E,F,G,H)
    this.quad(k,c,B,A,D,C)
  }
  beam(k,c,a,b,w,d=w,up=null){
    const dir=unit(sub(b,a))
    up=up||(Math.abs(dir[1])>.94?[0,0,1]:UP)
    const u=mul(unit(cross(dir,up)),w/2),h=mul(unit(cross(dir,u)),d/2)
    const o=[add(u,h),sub(u,h),mul(add(u,h),-1),sub(h,u)]
    const n=o.map(x=>add(a,x)),m=o.map(x=>add(b,x))
    for(let j=0;j<4;j++)this.quad(k,c,n[j],m[j],m[(j+1)%4],n[(j+1)%4])
    this.quad(k,c,...n);this.quad(k,c,...m.reverse())
  }
  rod(k,c,a,b,r,n=7,top=r,cap=true){
    const w=unit(sub(b,a)),u=unit(cross(w,Math.abs(w[1])>.9?[1,0,0]:UP)),v=cross(w,u)
    let p0,p1
    for(let j=0;j<=n;j++){
      const t=j*TAU/n,rim=add(mul(u,Math.cos(t)),mul(v,Math.sin(t)))
      const p=add(a,mul(rim,r)),q=add(b,mul(rim,top))
      if(j){
        this.quad(k,c,p0,p,q,q1)
        if(cap){this.quad(k,c,a,p,p0,a);this.quad(k,c,b,q1,q,b)}
      }
      p0=p;q1=q
    }
    var q1
  }
  cable(k,c,pts,r,n=5){
    for(let j=1;j<pts.length;j++)this.rod(k,c,pts[j-1],pts[j],r,n,r,false)
  }
  // Revolve a height/radius profile. A per-ring tint gives silk and lacquer a painted falloff.
  lathe(k,c,x,y,v,profile,n=12,zScale=1,pleat=0){
    let last,prev
    for(let row of profile){
      let [h,r,tint]=row
      const ring=[],col=[]
      for(let j=0;j<n;j++){
        let t=j*TAU/n,rr=r+(j%2?0:r*pleat)
        ring.push([x+rr*Math.cos(t),y+h,v+rr*zScale*Math.sin(t)])
        col.push(pleat&&!(j%2)?shade(tint??c,.78):tint??c)
      }
      if(last)for(let j=0;j<n;j++){
        let m=(j+1)%n
        this.quad(k,[prev[j],prev[m],col[m],col[j]],last[j],last[m],ring[m],ring[j])
      }
      last=ring;prev=col
    }
  }
  ball(k,c,x,y,v,w,h=w,d=w,n=9,steps=6){
    const profile=[]
    for(let j=0;j<=steps;j++)profile.push([-h*Math.cos(PI*j/steps),.0001+w*Math.sin(PI*j/steps)])
    this.lathe(k,c,x,y,v,profile,n,d/w)
  }
  glow(x,y,v,r=1,c=0xff5920,strength=1){
    const p=this.to([x,y,v]);this.halos.push([p[0],p[1],-p[2],r*this.factor,...shade(c,strength)])
  }
  light(x,y,v,r=3,power=1){
    const p=this.to([x,y,v]);this.lights.push([p[0],p[1],-p[2],r*this.factor,power])
  }
  bake(a){
    const count=a.pos.length/3
    const baked=new Float32Array(count)
    if(!this.lights.length)return baked
    // Pre-bake local lantern spill. Keep a few moving lights for the courier and polished metal.
    const cells=new Map(), step=5
    for(let l of this.lights){
      for(let x=Math.floor((l[0]-l[3])/step);x<=Math.floor((l[0]+l[3])/step);x++)
        for(let z=Math.floor((l[2]-l[3])/step);z<=Math.floor((l[2]+l[3])/step);z++){
          const key=x*20000+z
          if(!cells.has(key))cells.set(key,[])
          cells.get(key).push(l)
        }
    }
    for(let i=0,j=0;i<count;i++,j+=3){
      const x=a.pos[j],y=a.pos[j+1],z=a.pos[j+2]
      const ls=cells.get(Math.floor(x/step)*20000+Math.floor(z/step))
      if(!ls)continue
      let value=0
      for(let l of ls){
        const d=((l[0]-x)**2+(l[1]-y)**2+(l[2]-z)**2)/(l[3]*l[3])
        if(d<1)value+=l[4]*(1-Math.sqrt(d))**2
      }
      baked[i]=Math.min(value,3.5)
    }
    return baked
  }
  finish(name=''){
    const group=new T.Group();group.name=name
    for(const [k,a] of this.groups){
      const geo=new T.BufferGeometry()
      ;[['position','pos',3],['normal','norm',3],['color','col',3],['uv','uv',2],['flex','bend',1]]
        .forEach(([key,source,n])=>geo.setAttribute(key,new T.Float32BufferAttribute(a[source],n)))
      geo.setAttribute('hearth',new T.BufferAttribute(this.bake(a),1))
      geo.setIndex(a.index)
      geo.computeBoundingSphere()
      let m=new T.Mesh(geo,this.mats[k])
      m.name=name+' · '+k
      m.receiveShadow=true
      group.add(m)
    }
    if(this.halos.length){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(this.halos.flatMap(p=>p.slice(0,3)),3))
      g.setAttribute('diameter',new T.Float32BufferAttribute(this.halos.map(p=>p[3]),1))
      g.setAttribute('color',new T.Float32BufferAttribute(this.halos.flatMap(p=>p.slice(4)),3))
      const points=new T.Points(g,this.mats.halo)
      points.name='Silk bloom'
      points.renderOrder=3
      group.add(points)
    }
    this.groups.clear()
    return group
  }
}
