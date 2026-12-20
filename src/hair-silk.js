import * as T from 'three'

// The courier's four removable parts keep the original head joint and
// materials. Dimensions below are thousandths of rest height, about .900,
// in the same space as the Blender portrait before the fit about the ears.
const V=T.Vector3,{sin,cos,PI}=Math
const curve=points=>new T.CatmullRomCurve3(points,false,'catmullrom',.5)
const sat=t=>Math.max(0,Math.min(1,t))
const ink=[.011,.0086,.0139]
const comb=[.016,.012,.018]

class Locks{
  constructor(low){
    this.low=low
    this.xyz=[];this.rgb=[];this.normals=[];this.comb=[];this.indices=[]
    this.bands=[];this.uv=[]
  }
  vertex(p,n,t,c,dye,gloss,u=0,v=0){
    this.xyz.push(p.x,p.y,p.z)
    this.rgb.push(c[0]*dye,c[1]*dye,c[2]*dye)
    this.normals.push(n.x,n.y,n.z)
    this.comb.push(t.x,t.y,t.z,gloss)
    this.uv.push(u,v)
  }
  row(sides){
    const offset=this.xyz.length/3
    for(let j=0;j<sides;j++){
      const a=offset+j,b=offset+(j+1)%sides
      this.indices.push(a,b,a+sides,b,b+sides,a+sides)
    }
  }
  finish(mesh){
    const g=new T.BufferGeometry(),fit=mesh.userData.portraitScale??1
    const n=this.xyz.length/3,joint=mesh.geometry.attributes.skinIndex.getX(0)
    const bones=new Uint16Array(n*4),weights=new Float32Array(n*4)
    for(let i=0;i<n;i++){
      const j=i*3
      this.xyz[j]*=.00173*fit
      this.xyz[j+1]=.00173*(896+(this.xyz[j+1]+4)*fit)
      this.xyz[j+2]=.00173*(-3+(this.xyz[j+2]+3)*fit)
      bones[4*i]=joint
      weights[4*i]=1
    }
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3))
    g.setAttribute('skinIndex',new T.BufferAttribute(bones,4))
    g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
    if(mesh.material.defines.SWEPT){
      g.setAttribute('comb',new T.Float32BufferAttribute(this.comb,4))
      g.setAttribute('lockUV',new T.Float32BufferAttribute(this.uv,2))
    }
    if(this.bands.length)g.userData.bands=this.bands
    g.setIndex(this.indices)
    mesh.geometry=g
  }
  crown(){
    // Flow converges on the tie. Form shallow continuous folds around that
    // axis with a lower frequency sweep over the temple, leaving the ears free.
    const sides=this.low?96:144,rows=this.low?26:38
    const axis=new V(0,.446,.895).normalize()
    for(let i=0;i<=rows;i++){
      if(i<rows)this.row(sides)
      const t=i/rows
      for(let j=0;j<sides;j++){
        const a=j*2*PI/sides,front=cos(a)
        const ear=Math.exp(-((front+.126)**2)/.072)
        const hem=1.86-.689*front-.27*front*front-.396*ear+.018*sin(a*7)+.013*sin(a*16)
        const b=t*hem
        const u=new V(sin(b)*sin(a),cos(b),-sin(b)*front)
        const sweep=Math.atan2(u.x,axis.z*u.y-axis.y*u.z),v=axis.dot(u)
        const k=sweep*17+.74*sin(4*sweep)+sin(sweep)*(.6*v+1.1*sin(v*2.95))
        const fold=.5+.5*cos(k)
        const shade=.75+.31*fold+.11*sin(6*sweep)+.074*cos(33*sweep)
        const relief=(1.62*fold+.68*sin(sweep*7))*sat((1-v)*4)
        const hemIn=sat((t-.81)*5.25)
        const back=sat((-front-.3)*1.63)
        const p=new V(u.x*(58.5+relief-hemIn*5),10+u.y*(72.5+relief),
          -3+u.z*(71+relief-hemIn*(9*back+7*sat(front))))
        const n=new V(u.x*1.23,u.y,u.z).normalize()
        const flow=axis.clone().addScaledVector(n,-axis.dot(n)).normalize()
        const cross=new V().crossVectors(flow,n)
        n.addScaledVector(cross,.152*sin(k)*sat((1-v)*4)).normalize()
        this.vertex(p,n,flow,ink,shade*(1-.21*hemIn),shade,k,v)
      }
    }
  }
  lock(points,wide,flat,seed,dye,reach=0){
    // Transport each local frame along the curve. The shine follows the
    // centreline, with darker edges where neighbouring locks overlap.
    const spine=curve(points.map(p=>new V(...p)))
    const widths=curve(wide.map(w=>new V(w,0,0)))
    const sides=this.low?8:12,steps=(points.length-1)*(this.low?2:3)
    const u=new V(...seed),v=new V(),dir=new V(),p=new V(),n=new V()
    for(let i=0;i<=steps;i++){
      const t=i/steps
      if(reach)this.bands.push([this.xyz.length/3,sides,Math.min(t,.33)+Math.max(t-.33,0)*(reach-.33)/.67])
      if(i<steps)this.row(sides)
      const at=spine.getPoint(t),radius=Math.max(.044,widths.getPoint(t).x)
      spine.getTangent(t,dir)
      v.crossVectors(dir,u).normalize()
      u.crossVectors(v,dir).normalize()
      for(let j=0;j<sides;j++){
        const a=2*PI*j/sides,x=cos(a),y=sin(a)
        p.copy(at).addScaledVector(u,radius*x).addScaledVector(v,radius*y*flat)
        n.copy(u).multiplyScalar(x*flat).addScaledVector(v,y).normalize()
        const silk=.91+.087*cos(3*a+.49*t)+.077*sin(5*a+1.97*t)
        this.vertex(p,n,dir,comb,silk*dye,silk*dye*(.64+.36*Math.abs(y)),x*6,t)
      }
    }
  }
  fringe(){
    for(const s of [1,-1]){
      const mirror=points=>points.map(([x,y,z])=>[x*s,y,z])
      // A long cheek wisp and two shorter layers tuck in front of the ear.
      this.lock(mirror([[24,60,-27],[45,43,-39],[53,19,-35],[53,4,-31],[49,-14,-29],[45,-31,-33]]),
        [6,12,10,6,2.8,.05],.47,[0,0,1],.79)
      this.lock(mirror([[35,43,-31],[50,26,-30],[54,9,-22],[49,-9,-20],[43,-26,-24]]),
        [5,7,5,2,.08],.51,[0,0,1],.71)
      this.lock(mirror([[34,55,-40],[47,36,-48],[51,17,-43],[48,0,-39],[45,-23,-41]]),
        [3,6,3,1.4,.06],.52,[0,0,1],.81)
      this.lock(mirror([[40,38,-34],[54,17,-31],[54,-5,-31],[52,-19,-33],[46,-37,-40]]),
        [1.8,2.1,1.4,.6,.05],.51,[0,0,1],.92)
      // Overlapping temple and nape sweeps soften the contour above the ear.
      this.lock(mirror([[49,18,-30],[55,10,-15],[57,16,3],[54,19,21],[43,28,39],[29,39,55]]),
        [6,9,5,9,8,2],.32,[0,1,0],.85)
      this.lock(mirror([[45,-16,-17],[50,-5,-16],[54,3,-16],[56,12,-4],[55,18,9]]),
        [.03,2,3,3,1],.41,[0,0,1],.74)
      this.lock(mirror([[43,-27,-24],[48,-16,-22],[51,-5,-21],[55,2,-19],[56,9,-15]]),
        [.05,1.3,1.9,2.2,1],.37,[0,0,1],.86)
      this.lock(mirror([[41,-19,19],[48,-6,19],[53,9,17],[53,21,24],[42,35,38]]),
        [.05,2.8,4,5,2],.41,[0,0,1],.8)
      this.lock(mirror([[36,15,37],[41,-4,38],[39,-25,34],[32,-43,28],[26,-59,33]]),
        [7,8,6,2,.05],.48,[0,0,1],.68)
      this.lock(mirror([[29,7,44],[34,-18,47],[28,-38,39],[25,-56,37],[26,-66,39]]),
        [5,5,3,1,.06],.48,[0,0,1],.73)
    }
    // Slightly off-centre part. Large arcs frame the brows, with just two
    // tapered tips over the forehead so the eyes stay visible at play scale.
    const bang=(path,widths,dye)=>this.lock(path,widths,.45,[1,0,0],dye)
    bang([[-11,66,-33],[4,62,-55],[18,47,-68],[34,30,-61],[44,15,-50],[48,3,-40]],
      [9,18,17,10,3,.1],1.09)
    bang([[-7,67,-36],[13,62,-50],[37,48,-53],[49,26,-43],[52,9,-33],[45,-18,-33]],
      [8,17,13,8,3,.1],.93)
    bang([[16,58,-43],[33,43,-58],[41,28,-54],[48,12,-45],[49,-4,-39]],
      [3,9,8,4,.04],.87)
    bang([[-12,63,-40],[-4,56,-62],[4,43,-74],[14,32,-74],[26,20,-68]],
      [5,10,8,4,.08],.92)
    bang([[-10,62,-40],[4,52,-64],[15,41,-74],[28,31,-70],[38,18,-59]],
      [4,5,5,3,.04],1.03)
    bang([[7,62,-45],[29,49,-63],[43,33,-55],[49,19,-43],[49,-2,-39]],
      [3,4,4,1.5,.05],.97)
    bang([[-10,59,-47],[-3,48,-69],[1,40,-74],[10,31,-76],[18,26,-75]],
      [2,2.5,2,1.2,.04],1.03)
    bang([[-10,69,-29],[-24,59,-52],[-36,39,-59],[-43,20,-55],[-47,3,-44],[-49,-13,-39]],
      [8,19,17,11,5,.1],.96)
    bang([[-9,64,-35],[-12,55,-61],[-22,42,-71],[-31,28,-65],[-39,15,-55]],
      [5,13,11,6,.1],.89)
    bang([[-11,55,-58],[-12,44,-71],[-15,34,-74],[-23,25,-71]],
      [2,4,1.5,.07],.98)
    bang([[-9,61,-47],[-19,53,-64],[-31,38,-69],[-39,24,-62],[-43,10,-53]],
      [2,4,3,1,.06],.92)
  }
  ponytail(){
    // The ten stations correspond to the simulated guide in Drapery.
    // Keep a coherent curved body and let only the last third fan apart.
    const tail=(points,w,dye,reach=.89)=>this.lock(points,w,.77,[1,0,0],dye,reach)
    tail([[0,59,58],[0,67,78],[0,61,97],[0,43,110],[0,16,118],[0,-12,122],[-2,-41,124],[-7,-67,122],[-13,-85,113],[-18,-97,99]],
      [14,20,24,25,23,19,15,9,3,.1],.76)
    for(const s of [1,-1]){
      const side=points=>points.map(([x,y,z])=>[x*s,y,z])
      tail(side([[6,60,59],[9,69,78],[13,64,96],[16,46,108],[14,20,115],[13,-6,121],[9,-37,127],[4,-61,122],[4,-79,111],[8,-91+s*4,100+s*3]]),
        [8,12,14,13,14,11,8,5,2,.1],.94)
      tail(side([[6,59,60],[10,65,78],[11,55,91],[12,36,96],[13,13,99],[10,-10,105],[5,-37,111],[-3,-60,108],[-6,-74,101],[-4,-84+s*4,89]]),
        [5,10,11,11,10,9,7,4,1.5,.1],.81)
      tail(side([[3,61,61],[6,76,83],[9,70,106],[9,50,121],[12,25,132],[14,0,140],[13,-25,143],[10,-47,142],[7,-63,133],[8,-75+s*5,118]]),
        [4,8,8,9,8,6,4,2,1,.08],.87,.82)
    }
    tail([[9,60,58],[10,56,77],[12,44,86],[13,28,86],[13,10,85],[12,-6,86],[11,-21,86],[10,-33,84],[9,-42,81],[10,-49,76]],
      [5,4.5,4,3.5,3,2.6,2.2,1.4,.7,.1],.72,.67)
    tail([[-5,61,59],[-6,78,83],[-9,73,105],[-12,53,124],[-16,28,136],[-21,7,141],[-22,-15,144],[-18,-29,148],[-11,-43,151],[-7,-54,151]],
      [2,3,3,3,2.5,1.8,1.5,1,.5,.06],.79,.67)
  }
  tie(trim){
    const rows=trim?6:14,sides=this.low?24:40,axis=new V(0,.425,.905).normalize()
    for(const band of trim?[.19,.82]:[0]){
      for(let i=0;i<=rows;i++){
        if(i<rows)this.row(sides)
        const t=i/rows,a=t*PI*2
        for(let j=0;j<sides;j++){
          const phi=2*PI*j/sides
          const u=trim?band+.028*sin(a):t
          const r=20.6+.52*sin(14*u+.47*sin(phi))-.76*cos(2*PI*u)+(trim?.52*cos(a):0)
          const n=new V(cos(phi),axis.z*sin(phi),-axis.y*sin(phi))
          const p=new V(0,51,42).addScaledVector(axis,30.5*u+.47*cos(3*phi-u)).addScaledVector(n,r)
          if(trim)n.multiplyScalar(cos(a)).addScaledVector(axis,sin(a))
          this.vertex(p,n,axis,trim?[.42,.042,.021]:[.61,.026,.031],.82+.16*sin(u*14+.43*cos(phi)),1)
        }
      }
    }
  }
}

export function styleHair(mesh,lightweight){
  const m=mesh.material
  if(!['Swept locks','Tail','HairTie','Clasp'].includes(m.name))return
  const locks=new Locks(lightweight)
  if(m.name==='Swept locks'||m.name==='Tail'){
    if(m.name==='Tail')locks.ponytail()
    else{locks.crown();locks.fringe()}
    m.defines={...m.defines,SWEPT:1}
    m.roughness=.75
    m.onBeforeCompile=shader=>{
      const vary='varying vec4 vComb;\nvarying vec2 vLock;\n'
      shader.vertexShader='attribute vec4 comb;\nattribute vec2 lockUV;\n'+vary+shader.vertexShader
        .replace('#include <skinnormal_vertex>','#include <skinnormal_vertex>\nvLock=lockUV;\nvComb=vec4(mat3(modelMatrix)*mat3(skinMatrix)*comb.xyz,comb.w);')
      shader.fragmentShader=vary+shader.fragmentShader
    }
  }else{
    locks.tie(m.name==='Clasp')
    m.roughness=.71
    m.metalness=.018
  }
  locks.finish(mesh)
}

// One rotation per station, shared by neighbouring locks. The simulation
// stays in world space. The smooth pose below runs in unskinned head space,
// so the normal and fibre tangent travel with each bend before skinning.
export function bindComb(g,chain){
  const {position,normal,comb}=g.attributes
  normal.setUsage(T.DynamicDrawUsage)
  comb.setUsage(T.DynamicDrawUsage)
  const points=position.array.slice(),normals=normal.array.slice(),fibres=comb.array.slice()
  const rest=curve(chain.rest),pose=curve(chain.rest.map(p=>p.clone()))
  const a=new V(),b=new V(),p=new V(),r=new T.Quaternion()
  const tangent=(s,t,out)=>s.getPoint(Math.min(1,t+.044),out).sub(s.getPoint(Math.max(0,t-.044),a)).normalize()
  const groups=new Map()
  for(const [start,count,t] of g.userData.bands){
    // The tie and the first point beyond it stay fixed to the skull.
    if(t<=1/9)continue
    if(!groups.has(t))groups.set(t,{t,pivot:rest.getPoint(t),axis:tangent(rest,t,new V()),rows:[]})
    groups.get(t).rows.push([start,start+count])
  }
  const stations=[...groups.values()]
  return (dt,reset)=>{
    // A sharp recoil can translate the head by a whole face in a single
    // draw. Filter the visual curve in head space for one short time
    // constant. The guide's pins, floor constraints and forces are unchanged.
    const blend=reset?1:1-Math.exp(-dt/.023)
    for(let i=0;i<pose.points.length;i++){
      a.addVectors(chain.rest[i],chain.nodes[i].delta)
      pose.points[i].lerp(a,i<chain.pin?1:blend)
    }
    for(const {t,pivot,axis,rows} of stations){
      r.setFromUnitVectors(axis,tangent(pose,t,b))
      pose.getPoint(t,b)
      for(const [start,end] of rows)for(let j=start;j<end;j++){
        p.fromArray(points,3*j).sub(pivot).applyQuaternion(r).add(b)
        position.setXYZ(j,p.x,p.y,p.z)
        p.fromArray(normals,3*j).applyQuaternion(r)
        normal.setXYZ(j,p.x,p.y,p.z)
        p.fromArray(fibres,4*j).applyQuaternion(r)
        comb.setXYZ(j,p.x,p.y,p.z)
      }
    }
    normal.needsUpdate=comb.needsUpdate=true
  }
}
