import * as T from 'three'
import {curve} from './route.js'
import {headDrop} from './neck-fit.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

export async function loadJian(){
  const {scene}=await new GLTFLoader().loadAsync('models/jian.glb')
  return scene.getObjectByName('RiverJian')
}

// Blade, hilt, knot and fringe share one draw. A negative marker on the
// third finish value is the freely moving part of the lanyard.
function tempered(params){
  const mat=new T.MeshStandardMaterial({name:'River steel',vertexColors:true,
    metalness:1,roughness:1,side:T.DoubleSide})
  mat.userData.keeperMaterial='jian'
  mat.customProgramCacheKey=()=> 'riverSteel'
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,params)
    // At a thin MSAA silhouette the pixel center can lie outside a covered
    // triangle. Interpolate paint and alloy at a point on the surface.
    shader.vertexShader=shader.vertexShader.replace('#include <color_pars_vertex>',
      T.ShaderChunk.color_pars_vertex.replace('varying ','centroid varying '))
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_pars_fragment>',
      T.ShaderChunk.color_pars_fragment.replace('varying ','centroid varying '))
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`
      #include <common>
      attribute vec3 _finish;
      varying vec3 vForge;
      centroid varying vec3 vPolish;
      uniform vec3 cordPoint[8],cordSide[8],cordCross[8];
      uniform float swordTime;
    `).replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      bool suspended=_finish.z<0.;
      float at=7.*clamp((-.177-position.y)/.236,0.,.99999);
      int j=int(at);
      mat3 cordAxes=mat3(1.);
      if(suspended){
        vec3 across=mix(cordSide[j],cordSide[j+1],fract(at));
        vec3 depth=mix(cordCross[j],cordCross[j+1],fract(at));
        cordAxes=mat3(across,cross(depth,across),depth);
        objectNormal=cordAxes*objectNormal;
      }
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vForge=position;
      vPolish=_finish;
      if(suspended){
        vPolish.z+=1.;
        float t=swordTime*5.6-at;
        float split=smoothstep(2.45,7.,at);
        vec2 spread=position.xz*(1.+split*.16*sin(2.*t));
        spread+=split*vec2(sin(t+position.z*57.),cos(t*1.1+position.x*64.))*.0055;
        transformed=mix(cordPoint[j],cordPoint[j+1],fract(at))
            +cordAxes*vec3(spread.x,0.,spread.y);
      }
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      varying vec3 vForge;
      centroid varying vec3 vPolish;
      uniform vec2 forgeLimits;
      float grain(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      float brushed(vec2 p){
        vec2 f=fract(p),a=floor(p);
        f=f*f*(3.-2.*f);
        return mix(mix(grain(a),grain(a+vec2(1.,0.)),f.x),
                mix(grain(a+vec2(0.,1.)),grain(a+1.),f.x),f.y)-.5;
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float blade=smoothstep(.132,.158,vForge.y);
      vec2 xy=vForge.xy+vec2(.28,.56)*vForge.z;
      float patina=brushed(xy*211.);
      float hairline=brushed(xy*vec2(1427.,61.));
      // Embers move out from the cuff to the end of the blade and the
      // silk knot. The coordinate comes from the undeformed steel blank.
      float wave=patina*.025+hairline*.015+sin(xy.x*92.+xy.y*71.)*.006;
      float bank=min(forgeLimits.y-vForge.y,vForge.y-forgeLimits.x)+wave;
      float relief=(patina*.065+hairline*.085)*(1.-smoothstep(.001,.008,length(fwidth(xy))));
      float age=1.-blade*.52;
      float polish=brushed(xy*vec2(53.,7.));
      diffuseColor.rgb*=1.+age*(patina*.14+relief*.97)+polish*.17;
      roughnessFactor=clamp(vPolish.x+age*patina*.10+relief+polish*.103,.235,.9);
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      diffuseColor.rgb=clamp(diffuseColor.rgb,0.,1.);
      metalnessFactor=clamp(vPolish.y,0.,1.);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      normal=normalize(normal+vec3(dFdx(relief),dFdy(relief),0.)*(.3+.36*age));
    `).replace('#include <opaque_fragment>',`
      if(bank<0.)discard;
      // Only the moving front during the cuff reveal carries an ember.
      if(bank<.17)outgoingLight+=vec3(3.4,1.05,.145)*exp(-bank*41.);
      #include <opaque_fragment>
    `)
  }
  return mat
}

const links=7
const chain=()=>Array.from({length:links+1},()=>new T.Vector3())
const span=.236/links

// Deflect a link against a capsule without stretching its silk. The next
// point lies on a sphere around the previous one. Intersecting that sphere
// with the capsule gives the limiting angle at the nearest collider point.
class Contact {
  constructor(from,to,radius,upper=radius,wide=radius,cuff=upper){
    this.from=from
    this.to=to
    this.radius=radius
    this.upper=upper
    this.wide=wide
    this.cuff=cuff
    this.bottom=radius
    this.top=upper
    this.start=new T.Vector3()
    this.axis=new T.Vector3()
    this.last=new T.Vector3()
    this.span=new T.Vector3()
    this.end=new T.Vector3()
    this.goal=new T.Vector3()
    this.diff=new T.Vector3()
    this.normal=new T.Vector3()
  }
  update(actor,shaft,scale,snap){
    this.last.copy(this.start)
    this.span.copy(this.axis)
    this.bottom=actor.keeper?this.wide:this.radius
    this.top=actor.keeper?this.cuff:this.upper
    if(this.from==='Head'){
      // Follow the lowered jaw through rolls and oblique lunges.
      const head=actor.bone('Head').matrixWorld
      this.start.set(0,-headDrop(actor),0).applyMatrix4(head)
      this.axis.setFromMatrixColumn(head,1).multiplyScalar(.165)
    }else if(this.from){
      this.start.setFromMatrixPosition(actor.bone(this.from).matrixWorld)
      this.axis.setFromMatrixPosition(actor.bone(this.to).matrixWorld).sub(this.start)
    }else{
      this.start.set(0,-.122,0).applyMatrix4(shaft.matrixWorld)
      this.axis.set(0,.09,0).applyMatrix4(shaft.matrixWorld).sub(this.start)
    }
    if(snap){
      this.last.copy(this.start)
      this.span.copy(this.axis)
    }
    this.end.copy(this.start)
    this.goal.copy(this.axis)
    this.scale=scale
  }
  move(t,anchor){
    this.start.lerpVectors(this.last,this.end,t)
    this.axis.lerpVectors(this.span,this.goal,t)
    this.inv=1/Math.max(.000001,this.axis.lengthSq())
    this.active=this.nearest(anchor) < ((.28+Math.max(this.bottom,this.top))*this.scale)**2
  }
  nearest(point){
    const d=this.diff.subVectors(point,this.start)
    this.at=Math.max(0,Math.min(1,d.dot(this.axis)*this.inv))
    return d.addScaledVector(this.axis,-this.at).lengthSq()
  }
  deflect(point,base,length,allowance,scale){
    const square=this.nearest(point)
    const r=(this.bottom+this.at*(this.top-this.bottom)+allowance)*scale
    if(square>=r*r)return
    const u=this.normal.subVectors(base,this.start).addScaledVector(this.axis,-this.at)
    const d=Math.max(1e-7,u.length())
    u.multiplyScalar(1/d)
    const limit=(r*r-d*d-length*length)/(2*length*d)
    if(limit>=1){point.copy(base).addScaledVector(u,length);return}
    const axis=this.diff.subVectors(point,base)
    axis.addScaledVector(u,-axis.dot(u))
    if(axis.lengthSq()<1e-10){
      axis.set(0,1,0)
      if(Math.abs(u.y)>.95)axis.set(1,0,0)
      axis.addScaledVector(u,-axis.dot(u))
    }
    axis.setLength(length*Math.sqrt(Math.max(0,1-limit*limit)))
    point.copy(base).addScaledVector(u,length*limit).add(axis)
  }
}

// Reed’s hanging sleeve bunches above the brass eye during the low
// pivot. Its mesh is actor-local. These bind-space vertices sit above the
// simulated lower panel and can be restored exactly when leaving the turn.
function foldSleeve(jian,actor){
  if(!actor.keeper)return
  const f=actor.name==='SilkWhirl'?actor.phase*120:0
  const amount=curve((f-32)/3.7)*(1-curve((f-36.5)/4))
  if(!amount&&!jian.crease)return
  if(!jian.crease){
    const attr=actor.skins.find(m=>m.userData.assemblyLayer==='Tunic')?.geometry.attributes.position
    if(!attr)return
    const rows=[]
    for(let i=0;i<attr.count;i++){
      const x=attr.getX(i),y=attr.getY(i),z=attr.getZ(i)
      const r=Math.hypot((x-.207)/.112,(y-1.129)/.129,(z+.032)/.117)
      if(r<1)rows.push({i,x,y,z,w:1-T.MathUtils.smoothstep(r,.08,1)})
    }
    jian.crease={attr,rows}
  }
  const bend=jian.crease
  if(amount===bend.applied)return
  bend.applied=amount
  for(const {i,x,y,z,w}of bend.rows){
    const k=amount*w
    bend.attr.setXYZ(i,x-.014*k,y+.014*k,z+.033*k)
  }
  bend.attr.needsUpdate=true
}


export class Jian{
  constructor(model){
    this.root=model.clone()
    this.p=chain()
    this.old=chain()
    this.local=chain()
    this.side=chain()
    this.cross=chain()
    this.anchor=new T.Vector3()
    this.prev=new T.Vector3()
    this.delta=new T.Vector3()
    this.heading=new T.Vector3()
    this.prior=chain()
    this.sweep=new T.Vector3()
    this.transfer=new T.Vector3()
    this.step=1/120
    // Endpoint pairs use the courier's coat first, then the keeper's
    // hanging sleeves and longer robe when those radii differ.
    this.keepOut=[
      new Contact('Head','Head',.111,.124),
      new Contact('Hips','Chest',.185,.183,.214,.193),
      new Contact('LUpperArm','RUpperArm',.116),
      new Contact('LThigh','LShin',.145,.116,.207,.187),
      new Contact('RThigh','RShin',.145,.116,.207,.187),
      new Contact('LUpperArm','LForearm',.115,.082,.135,.144),
      new Contact('RUpperArm','RForearm',.115,.082,.135,.144),
      // The scan's loose silk hangs between the elbows and the sash.
      new Contact('LForearm','Hips',.073,.051,.113,.092),
      new Contact('RForearm','Hips',.073,.051,.113,.092),
      new Contact('LForearm','LHand',.072,.053,.118,.054),
      new Contact('RForearm','RHand',.072,.053,.118,.054),
      new Contact('LHand','LGrip',.048,.054),
      new Contact('RHand','RGrip',.048,.054),
      new Contact(null,null,.035,.024)
    ]
    this.inverse=new T.Matrix4()
    this.previousPose=new T.Matrix4()
    this.time={value:0}
    this.limits=new T.Vector2(-.9,1.7)
    this.ready=false
    this.root.material=tempered({cordPoint:{value:this.local},cordSide:{value:this.side},
      cordCross:{value:this.cross},swordTime:this.time,forgeLimits:{value:this.limits}})
    this.root.frustumCulled=false
    for(let i=0;i<=links;i++){
      this.local[i].set(0,-.177-i*span,0)
      this.side[i].set(1,0,0)
      this.cross[i].set(0,0,1)
    }
  }
  reveal(pose,t){
    if(pose!=='Draw'&&pose!=='Dismiss'){
      this.limits.set(-.9,1.7)
      return
    }
    const draw=pose==='Draw'
    const grip=draw?curve((t-.09)/.31):1-curve((t-.37)/.15)
    const blade=draw?curve((t-.32)/.41):1-curve((t-.14)/.28)
    this.limits.set(.052-.59*grip,-.042+.204*grip+1.215*blade)
  }
  update(dt,time,actor){
    foldSleeve(this,actor)
    const shaft=this.root
    const scale=actor.root.scale.x
    if(actor.sword!==shaft||!shaft.visible||!actor.root.visible||scale<.001){
      this.ready=false
      return
    }
    // These rolls are fixed in each wielder’s grip. They preserve the
    // weapon’s long axis for traces, blade contacts and the tip socket.
    shaft.rotation.y=actor.keeper?1.44:.89
    shaft.updateWorldMatrix(true,false)
    if(dt===0&&this.ready&&this.previousPose.equals(shaft.matrixWorld))return
    this.previousPose.copy(shaft.matrixWorld)
    this.time.value=time
    const {anchor,prev,p,old,delta,local,side,cross}=this
    const distance=span*scale
    this.inverse.copy(shaft.matrixWorld).invert()
    anchor.set(0,-.177,0).applyMatrix4(shaft.matrixWorld)
    const gap=anchor.distanceToSquared(prev)
    const snap=!this.ready||dt>.13||gap>1.69||(dt===0&&gap>.0001)
    for(const volume of this.keepOut)volume.update(actor,shaft,scale,snap)
    if(snap){
      prev.copy(anchor)
      for(let i=0;i<=links;i++){
        p[i].copy(anchor)
        p[i].y-=i*distance
        old[i].copy(p[i])
      }
      this.ready=true
    }
    // The wrist can move several link lengths between frames. Move the
    // collision surfaces and pommel through the same substeps.
    const travel=snap?0:Math.sqrt(gap)/scale
    const steps=Math.min(12,Math.max(1,Math.ceil(Math.min(.08,dt)*120),Math.ceil(travel/.046)))
    const h=Math.min(.08,dt)/steps,damping=Math.exp(-h*8.4)
    // Aerial moves pass through the rising petals above the court. Sample
    // the same elevation and wind for the silk so it lifts during the leap.
    const surface=actor.feet?.surface
    const court=surface?.s?.kind==='court'
    const floor=court?surface.y:-Infinity
    const rise=court?T.MathUtils.smoothstep(actor.root.position.y-floor,.14,.98):0
    const wind=actor.drape?.wind
    // The knot follows the moving pommel more closely than the tips.
    // Scale the inertial step when adaptive substep duration changes.
    this.transfer.subVectors(anchor,prev).multiplyScalar(1/steps)
    for(let j=1;j<=steps;j++){
      for(let i=1;i<=links;i++)this.prior[i].subVectors(p[i],p[i-1])
      p[0].lerpVectors(prev,anchor,j/steps)
      for(const volume of this.keepOut)volume.move(j/steps,p[0])
      const speed=damping*(j===1?h/this.step:1)
      if(h>0)for(let i=1;i<=links;i++){
        const q=p[i]
        delta.subVectors(q,old[i]).multiplyScalar(speed).clampLength(0,h*4.2*scale)
        q.addScaledVector(this.transfer,.72-.055*i)
        old[i].copy(q)
        q.add(delta)
        q.y+=h*h*(rise*24.5-9.81)
        q.x+=h*h*(.76*Math.sin(time*3.47-.28*i)+.47*(wind?.x||0))
        q.z+=h*h*(.89*Math.cos(time*4.12-.22*i)+.47*(wind?.z||0))
      }
      for(let pass=0;pass<4;pass++){
        for(let i=1;i<=links;i++){
          const q=p[i]
          // Soft bend across adjacent links stops the silk bunching into
          // a ball during a cut. The narrow braided neck is more flexible.
          if(pass<3&&i>1){
            delta.subVectors(q,p[i-2])
            const stretch=Math.max(0,distance*1.978/Math.max(.000001,delta.length())-1)
            q.addScaledVector(delta,stretch*(i<4?.137:.316))
          }
          delta.subVectors(q,p[i-1])
          const error=1-distance/Math.max(1e-6,delta.length())
          if(pass<3&&i>1){
            p[i-1].addScaledVector(delta,error*.37)
            q.addScaledVector(delta,-error*.63)
          }else q.addScaledVector(delta,-error)
          if(pass===3){
            // Limit curvature in the bound fringe. The first two segments
            // stay supple so the bundle can turn freely at the pommel.
            if(i>1){
              const heading=this.heading.subVectors(p[i-1],p[i-2]).normalize()
              delta.subVectors(q,p[i-1])
              const dot=delta.dot(heading),minCos=i===2?.33:i===3?.715:.885
              if(dot<minCos*distance){
                delta.addScaledVector(heading,-dot)
                delta.setLength(distance*Math.sqrt(1-minCos*minCos))
                q.copy(p[i-1]).addScaledVector(heading,minCos*distance).add(delta)
              }
            }
            const padding=i===1?.010:i===2?.019:.032
            for(let iter=0;iter<3;iter++)
              for(const c of this.keepOut)if(c.active)c.deflect(q,p[i-1],distance,padding,scale)
            if(!snap){
              // Limit flips when the chain is pinched between a rotating
              // wrist and the coat. The longer sleeve needs a wider turn.
              const last=this.prior[i].normalize(),dir=this.sweep.subVectors(q,p[i-1])
              const dot=dir.dot(last),c=actor.keeper?.48:.64
              if(dot<c*distance&&dot>-.999999*distance){
                dir.addScaledVector(last,-dot)
                dir.setLength(distance*Math.sqrt(1-c*c))
                q.copy(p[i-1]).addScaledVector(last,distance*c).add(dir)
              }
            }
            if(i<=4&&this.crease?.applied){
              // The weight of the brass bead draws the neck of the cord
              // down along the outer edge of the compressed silk.
              const release=this.crease.applied*(i<3?1:i===3?.76:.39)
              const out=this.sweep.set(.16,-1,-.21).transformDirection(actor.root.matrixWorld)
              delta.subVectors(q,p[i-1]).lerp(out.multiplyScalar(distance),release)
              q.copy(p[i-1]).add(delta.setLength(distance))
            }
            if(q.y<floor+padding){
              const prev=p[i-1]
              const dy=Math.min(distance,floor+padding-prev.y)
              delta.subVectors(q,prev).setY(0).setLength(Math.sqrt(Math.max(0,distance*distance-dy*dy)))
              q.copy(prev).add(delta)
              q.y+=dy
            }
          }
        }
      }
    }
    if(h>0)this.step=h
    // Build a continuous local guide. A transported perpendicular avoids
    // sudden twisting when the blade passes through vertical.
    for(let i=0;i<=links;i++){
      const v=local[i].copy(p[i]).applyMatrix4(this.inverse)
      if(i){
        delta.subVectors(v,local[i-1]).setLength(span)
        v.copy(local[i-1]).add(delta)
      }
    }
    for(let i=0;i<=links;i++){
      delta.subVectors(local[Math.max(0,i-1)],local[Math.min(links,i+1)]).normalize()
      const u=side[i]
      if(i)u.copy(side[i-1])
      else if(snap)u.set(1,0,0)
      if(Math.abs(u.dot(delta))>.996)u.set(0,0,1)
      if(Math.abs(u.dot(delta))>.996)u.set(0,1,0)
      u.addScaledVector(delta,-delta.dot(u)).normalize()
      cross[i].crossVectors(u,delta).normalize()
    }
    prev.copy(anchor)
  }
}
