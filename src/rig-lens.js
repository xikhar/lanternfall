import * as T from 'three'
import {zones,segment} from './contact.js'
import {track} from './choreography.js'
import {PI} from './route.js'

const V=T.Vector3,amber=new T.Color(0xffbf55),ice=new T.Color(0x68f9ed),cool=new T.Color(0x74baff)
const bone=new T.Color(0xfff3de),red=new T.Color(0xff6854),lime=new T.Color(0x7dff81)
const p=new V(),q=new V(),r=new V(),s=new V(),a=new V(),b=new V(),c=new V(),d=new V()
const axisY=new V(0,1,0),axisX=new V(1,0,0),axisZ=new V(0,0,1)
const left=new V(),up=new V(),normal=new V(),flat=new V()
// One dynamic line buffer for studio and live debugging. The rig stays in
// the real scene, so contacts, wrist orientation and physics are inspectable
// from the exact camera being tested.
export class RigLens{
  constructor(scene,actor){
    this.actor=actor
    const count=4096
    this.positions=new T.BufferAttribute(new Float32Array(3*count),3).setUsage(T.DynamicDrawUsage)
    this.colors=new T.BufferAttribute(new Float32Array(3*count),3).setUsage(T.DynamicDrawUsage)
    this.geo=new T.BufferGeometry()
    this.geo.setAttribute('position',this.positions)
    this.geo.setAttribute('color',this.colors)
    const mat=new T.LineBasicMaterial({vertexColors:true,depthWrite:false,depthTest:false,transparent:true,opacity:.83,toneMapped:false})
    this.lines=new T.LineSegments(this.geo,mat)
    this.lines.name='Contact overlay'
    this.lines.renderOrder=720
    this.lines.frustumCulled=false
    this.lines.visible=false
    scene.add(this.lines)
  }
  line(start,end,color){
    this.positions.setXYZ(this.n,start.x,start.y,start.z)
    this.positions.setXYZ(this.n+1,end.x,end.y,end.z)
    this.colors.setXYZ(this.n,color.r,color.g,color.b)
    this.colors.setXYZ(this.n+1,color.r,color.g,color.b)
    this.n+=2
  }
  circle(center,size,x,y,color,N=22){
    for(let j=0;j<=N;j++){
      const t=2*PI*j/N
      b.copy(center).addScaledVector(x,size*Math.sin(t)).addScaledVector(y,size*Math.cos(t))
      if(j)this.line(a,b,color)
      a.copy(b)
    }
  }
  capsule(lo,hi,size,color){
    normal.subVectors(hi,lo).normalize()
    left.crossVectors(normal,Math.abs(normal.y)>.9?axisZ:axisY).normalize()
    up.crossVectors(normal,left)
    for(const offset of [left,up]){
      for(let sign of [1,-1]){
        this.line(c.copy(lo).addScaledVector(offset,size*sign),d.copy(hi).addScaledVector(offset,size*sign),color)
      }
    }
    for(let side of [-1,1]){
      const center=side===1?hi:lo
      this.circle(center,size,left,up,color)
      for(let axis of [left,up]){
        for(let j=0;j<=8;j++){
          b.copy(center).addScaledVector(normal,side*size*Math.sin(j*PI/8)).addScaledVector(axis,size*Math.cos(j*PI/8))
          if(j)this.line(a,b,color)
          a.copy(b)
        }
      }
    }
  }
  update(joints,volumes){
    const h=this.actor
    this.lines.visible=h.root.visible&&(joints||volumes)
    if(!this.lines.visible)return
    this.n=0
    const pose=h.name,t=h.phase
    const cfg=track[pose],attack=cfg?.hit&&t>=cfg.hit[0]&&t<=cfg.hit[1]
    if(joints){
      for(let [name,o] of h.bones){
        if(!o.parent.isBone||/Tips|Fingers|Satchel|Hair|Sword|Grip/.test(name))continue
        o.getWorldPosition(p);o.parent.getWorldPosition(q)
        const finger=/[1-3]$/.test(name)
        this.line(p,q,finger?amber:bone)
        if(!finger)this.circle(p,.016,axisX,axisY,ice,8)
      }
      for(const o of h.hands.chains){
        if(!o.palm)continue
        o.palm.getWorldPosition(p)
        this.circle(p,.04,axisX,axisY,amber,12)
        if(o.weight>.01){
          this.line(p,o.target,red)
          this.circle(o.target,.066,axisX,axisZ,o.error>.016?red:lime)
        }
      }
      if(h.support)for(const side of ['L','R']){
        const foot=h.support.contacts[side]
        if(foot.weight>0)this.circle(foot.point,.091,axisX,axisZ,foot.locking?lime:amber)
      }
    }
    if(volumes){
      const k=h.keeper?1.042:1
      for(const z of zones){
        p.copy(h.root.position);q.copy(p)
        p.y+=z.lo*k;q.y+=z.hi*k
        this.capsule(p,q,z.r*k,cool)
      }
      if(h.sword.visible){
        h.grip(p);h.tip(q)
        this.capsule(p,q,.072,attack?red:amber)
        if(cfg?.arc){
          const actor={...h.root.position,face:-h.root.rotation.y}
          for(let j=0;j<=30;j++){
            const phase=.25+j*.015
            segment(h.keeper?'keeper':'courier',pose,phase,actor,r,s)
            if(j)this.line(flat,s,phase>=cfg.hit[0]&&phase<=cfg.hit[1]?red:amber)
            flat.copy(s)
          }
        }
      }
    }
    this.geo.setDrawRange(0,this.n)
    this.positions.needsUpdate=true
    this.colors.needsUpdate=true
  }
}
