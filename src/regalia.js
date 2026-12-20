import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const houses=['Reed','Moth','Iron','Heron']
const sockets=['RiverJian','Moth_Right','Iron_Maul','Heron_Lance']
const edgeStarts=[0,.145,.888,1.56],tips=[1.19,.78,1.30,2.1358]
const keepBase=new Set(['Hands','Skull'])

// Clothes, weapons and inlays share a standard PBR material. Each section
// carries its own roughness and metal coverage on the stitched mesh.
function enamel(params,lightweight){
  const mat=new T.MeshStandardMaterial({
    name:'Silk, lacquer and chased brass',vertexColors:true,side:T.DoubleSide,
    metalness:1,roughness:1
  })
  mat.userData.keeperMaterial='regalia'
  if(lightweight)mat.defines.KEEPER_LIGHT=1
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
      attribute vec3 _flutter;
      centroid varying vec3 vFinish;
      varying vec3 vPattern;
      varying vec2 vInlay;
      uniform float clothTime;
      uniform vec3 clothGust;
      uniform vec2 hemTurn;
      uniform vec3 fabricJoints[10];
      uniform vec3 horsehair[7];
      uniform vec3 horseSide[7];
      uniform vec3 horseCross[7];
      uniform bool packedTail;
      uniform bool heron;
      // Local-space, tapered capsules hold the open skirt outside the silk
      // trousers even during planted turns with opposing hip and knee angles.
      vec3 projectCloth(vec3 p,vec3 a,vec3 b,float r,float r2){
        vec3 shank=b-a;
        float f=clamp(dot(p-a,shank)/max(.0001,dot(shank,shank)),0.,1.);
        vec3 v=p-mix(a,b,f);
        float d=max(length(v),.001),gap=mix(r,r2,f)-d;
        return p+(v/d)*max(.0,gap);
      }
      // Lift a whole patch over a raised foot. A radial nearest-point
      // correction alone lets neighbouring vertices pass behind the toe.
      vec3 liftOverBoot(vec3 p,vec3 a,vec3 b,vec3 outwards){
        vec3 foot=b-a;
        float s=clamp(dot(p-a,foot)/max(.0001,dot(foot,foot)),0.,1.);
        vec3 gap=p-mix(a,b,s);
        float h=dot(gap,outwards);
        float offset2=max(0.,dot(gap,gap)-h*h);
        float blend=(1.-smoothstep(.0064,.0169,offset2))*smoothstep(-.123,-.031,h);
        float lift=sqrt(max(.0001,.0119-offset2))-h;
        return p+outwards*(blend*clamp(lift,0.,.162));
      }
    `).replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float trimKind=packedTail?4.*_flutter.z-1.5:_flutter.z;
      float pleat=0.;
      if(heron&&trimKind>2.28){
        float fold=67.*position.x+15.*position.z+6.*position.y;
        float pinch=smoothstep(.43,.81,position.y);
        objectNormal.x+=objectNormal.z*.42*pinch*cos(fold);
        pleat=.017*pinch*sin(fold);
      }
      float along=clamp((1.46-position.y)/.363,.0,.99999)*6.;
      int j=int(along);
      bool freeTail=trimKind>1.96&&trimKind<2.04;
      mat3 tailAxes=mat3(1.);
      if(freeTail){
        vec3 across=mix(horseSide[j],horseSide[j+1],fract(along));
        vec3 depth=mix(horseCross[j],horseCross[j+1],fract(along));
        tailAxes=mat3(across,cross(depth,across),depth);
        objectNormal=tailAxes*objectNormal;
      }
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vFinish=_finish;
      if(packedTail)vFinish.z*=3.;
      vPattern=position;
      vInlay=uv;
      float t=clothTime*4.73+trimKind*2.19-4.6*_flutter.x+position.x*1.95;
      float side=sign(position.x+.0001);
      float secondary=sin(1.43*t+.7*side)*.016;
      transformed.x+=_flutter.x*(clothGust.x+.04*sin(t)+secondary);
      transformed.z+=_flutter.x*(clothGust.z+.021*cos(t)+.013*side);
      transformed.y+=_flutter.x*(clothGust.y+.017*sin(t-.58))+.018*_flutter.y*cos(.71*t);
      transformed.x+=side*_flutter.y*(.018+.026*sin(t*.49));
      transformed.z-=pleat;
      if(freeTail){
        transformed=mix(horsehair[j],horsehair[j+1],fract(along))
          +tailAxes*vec3(position.x+.013*sin(t)*_flutter.x,0.,position.z+.013*cos(t)*_flutter.x);
      }
    `).replace('#include <skinning_vertex>',`
      #include <skinning_vertex>
      #ifdef USE_SKINNING
        if(trimKind>2.04){
          float extra=(trimKind>2.15&&trimKind<2.28?.031:.0);
          vec3 p=transformed;
          if(trimKind>=2.28){
            // The front tabard hangs from the waistband. Each open side of the
            // coat slides outwards in a lunge, instead of clinging to the knee.
            vec3 hip=.5*(fabricJoints[3]+fabricJoints[0]);
            vec3 lateral=fabricJoints[3]-fabricJoints[0];
            lateral=normalize(vec3(lateral.x,0.,lateral.z)+vec3(.0001,0.,0.));
            vec3 front=vec3(lateral.z,0.,-lateral.x);
            float letOut=1.-smoothstep(.69,.957,position.y);
            float fall=max(0.,.908-position.y);
            vec3 q=hip+lateral*position.x-front*(position.z-pleat);
            q.y-=fall*(1.-.88*max(0.,.775-hip.y));
            if(trimKind>2.4){
              vec3 knee=side>0.?fabricJoints[4]:fabricJoints[1];
              float spread=max(0.,dot(knee-hip,lateral)*side-.18);
              float fullness=smoothstep(.12,.30,abs(position.x));
              q+=fullness*(lateral*(side*spread*.81)+front*dot(knee-hip,front)*.23);
              q.y+=fullness*spread*.16;
              if(heron){
                // Draw each split back behind a trailing boot. The outer
                // panel follows the spread of the ankle below the knee.
                vec3 ankle=side>0.?fabricJoints[5]:fabricJoints[2];
                float stride=max(0.,dot(ankle-knee,lateral)*side);
                float gap=smoothstep(.085,.39,abs(position.x))*stride*smoothstep(.17,.56,fall);
                float trail=max(0.,-dot(ankle-hip,front)-.204)
                  *smoothstep(.04,.69,fall)*smoothstep(.035,.265,abs(position.x));
                q+=lateral*side*(.38*gap-.06*trail)-front*(gap+1.35*trail);
                q.y+=.24*(gap+trail);
              }
            }else{
              q-=front*.04*sin(3.8*fall);
              q+=lateral*.041*fall*sin(t*.48);
            }
            q+=_flutter.x*(clothGust+vec3(.047*sin(t)+secondary,.021*sin(.67*t),.032*cos(t)));
            // Rotation and flare build along the grain from the sash down.
            // Use the same motion on a shell and its matching silk decoration.
            if(abs(hemTurn.x)+hemTurn.y>.0005){
              float freeLength=smoothstep(.07,.75,fall);
              float spin=freeLength*hemTurn.x*(trimKind>2.4?1.:.72);
              float flare=freeLength*hemTurn.y;
              float cs=cos(spin),sn=sin(spin);
              vec2 v=q.xz-hip.xz;
              q.xz=hip.xz+mat2(cs,sn,-sn,cs)*v*(1.+flare);
              q.y+=flare*(.19+.13*length(v))+.091*spin*spin;
            }
            q.y=max(.071,q.y);
            p=mix(transformed,q,letOut);
          }
          p=projectCloth(p,fabricJoints[0],fabricJoints[1],.134+extra,.124+extra);
          p=projectCloth(p,fabricJoints[1],fabricJoints[2],.118+extra,.081+extra);
          p=projectCloth(p,fabricJoints[3],fabricJoints[4],.134+extra,.124+extra);
          p=projectCloth(p,fabricJoints[4],fabricJoints[5],.118+extra,.081+extra);
          // A folded leg can bring the heel above the trailing edge.
          if(trimKind>=2.28&&position.y<.5){
            vec3 outwards=p-.5*(fabricJoints[0]+fabricJoints[3]);
            outwards=normalize(vec3(outwards.x,.0001,outwards.z));
            p=liftOverBoot(p,fabricJoints[6],fabricJoints[7],outwards);
            p=liftOverBoot(p,fabricJoints[8],fabricJoints[9],outwards);
          }
          transformed=mix(p,transformed,smoothstep(.815,.959,position.y));
        }
      #endif
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`
      #include <common>
      centroid varying vec3 vFinish;
      varying vec3 vPattern;
      varying vec2 vInlay;
      uniform sampler2D weaveMap;
      uniform bool regaliaMoth;
      uniform sampler2D castMap;
      uniform sampler2D castRelief;
      uniform sampler2D corrosion;
      // Cotangent frame from the deformed casting. Preserves the handedness
      // of the relief when a shoulder ornament is mirrored to the other side.
      vec3 chasing(vec3 n,vec3 p,vec2 tex,vec2 xy){
        vec3 dx=dFdx(p),dy=dFdy(p);
        vec2 a=dFdx(tex),b=dFdy(tex);
        vec3 s=cross(dy,n),t=cross(n,dx);
        vec3 u=s*a.x+t*b.x;
        vec3 v=s*a.y+t*b.y;
        float span=max(dot(u,u),dot(v,v));
        if(!(span>1e-16&&span<1e13))return n;
        float m=inversesqrt(span);
        return normalize((u*xy.x+v*xy.y)*m+n*sqrt(max(.15,1.-dot(xy,xy))));
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=vFinish.x;
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      // Fit each sample to the undeformed garment so wear travels with it.
      vec2 uv=vec2(vPattern.x+.705*vPattern.z,vPattern.y-.43*vPattern.z);
      vec3 cloth=texture2D(weaveMap,uv*1.623).rgb-vec3(.574,.167,.147);
      #ifdef KEEPER_LIGHT
        // At phone scale the fine thread pattern is below a pixel. Keep
        // form, patina and the shoulder relief with two fewer lookups.
        float fiber=0.,marbling=.35*cloth.g,grain=.32*cloth.r;
      #else
        float footprint=length(fwidth(uv));
        float fiber=sin(1565.*uv.y)*sin(1644.*uv.x)*(1.-smoothstep(.001,.004,footprint));
        float marbling=texture2D(weaveMap,uv*5.42).g-.167;
        float grain=texture2D(weaveMap,uv*vec2(2.31,12.54)).r-.574;
      #endif
      float metal=smoothstep(.21,.65,vFinish.y);
      float tarnish=smoothstep(.016,.153,-cloth.g-.61*marbling)*metal;
      float weave=(1.-metal)*(.048*fiber+.97*cloth.g+.62*marbling);
      float litPatina=metal*(1.1*cloth.r+.51*marbling+.28*grain);
      diffuseColor.rgb*=clamp(1.+weave+litPatina,.59,1.28);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.66,.78,.82),tarnish);
      metalnessFactor=clamp(vFinish.y*(1.-.29*tarnish),0.,1.);
      roughnessFactor=clamp(vFinish.x+.28*cloth.b+.39*marbling+.57*grain+.13*tarnish,.245,.95);
      vec2 reliefSlope=vec2(0.);
      vec2 weatherUV=uv*1.723;
      bool chased=abs(vFinish.z-1.)<.08;
      vec3 ox=texture2D(corrosion,weatherUV).rgb;
      float wear=ox.b-.505;
      diffuseColor.rgb*=mix(vec3(1.),clamp(1.+vec3(1.42,1.19,.86)*wear,.45,1.46),metal);
      if(!gl_FrontFacing&&abs(vFinish.z-1.54)<.05){
        // Folded ivory coat backed with blue-grey silk.
        diffuseColor.rgb*=vec3(.094,.144,.173);
      }
      roughnessFactor=clamp(roughnessFactor-wear*.46*metal,.258,.939);
      reliefSlope=(ox.rg*2.-1.)*.633*metal;
      if(chased){
        vec4 foil=texture2D(castRelief,vInlay);
        diffuseColor.rgb=texture2D(castMap,vInlay).rgb*vColor.rgb;
        metalnessFactor=clamp(2.*foil.a-1.,0.,.91);
        roughnessFactor=clamp(foil.b+.26*marbling,.305,.86);
        reliefSlope=(foil.rg*2.-1.)*1.175;
      }
      diffuseColor.rgb=clamp(diffuseColor.rgb,0.,1.);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      #ifndef KEEPER_LIGHT
        float relief=(.67*marbling+.48*grain)*(1.-smoothstep(.002,.018,footprint));
        normal=normalize(normal+vec3(dFdx(relief),dFdy(relief),0.)*(.38+metalnessFactor*.3));
      #endif
      normal=chasing(normal,-vViewPosition,chased?vInlay:weatherUV,reliefSlope);
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // A recessed coal is visible only through the Iron helmet slit.
      totalEmissiveRadiance+=vec3(.58,.152,.024)*smoothstep(2.1,2.38,vFinish.z);
    `)
  }
  mat.customProgramCacheKey=()=> 'keeperEnamel'
  return mat
}

export async function loadRegalia(lightweight=false){
  const mesh=new GLTFLoader(),map=new T.TextureLoader()
  const sized=(loader,path,ext)=>lightweight
    ?loader.loadAsync(path+'-light'+ext).catch(()=>loader.loadAsync(path+ext))
    :loader.loadAsync(path+ext)
  const [{scene},damask,alloy,relief,oxide]=await Promise.all([
    sized(mesh,'models/regalia','.glb'),
    map.loadAsync('textures/damask.webp'),
    sized(map,'textures/atelier','.webp'),
    sized(map,'textures/atelier-relief','.webp'),
    map.loadAsync('textures/alloy-wear.webp')
  ])
  alloy.colorSpace=T.SRGBColorSpace
  alloy.flipY=relief.flipY=false
  alloy.anisotropy=relief.anisotropy=lightweight?2:4
  scene.userData.lightweight=lightweight
  damask.wrapS=damask.wrapT=T.RepeatWrapping
  scene.userData.weaveMap=damask
  scene.userData.castMap=alloy
  scene.userData.castRelief=relief
  oxide.wrapS=oxide.wrapT=T.RepeatWrapping
  scene.userData.corrosion=oxide
  fitPlumes(scene.getObjectByName('Heron_Pinion'))
  return scene
}

// Seven guide knots carry the separate horsehair strands under the silver
// spearhead. Integration is in world space so the fall direction stays down
// as the player circles the gate and as the shaft crosses the body.
class Horsehair {
  constructor(){
    this.position=Array.from({length:7},()=>new T.Vector3())
    this.previous=this.position.map(()=>new T.Vector3())
    this.guide=this.position.map(()=>new T.Vector3())
    this.side=this.position.map(()=>new T.Vector3(1,0,0))
    this.cross=this.position.map(()=>new T.Vector3(0,0,1))
    this.delta=new T.Vector3()
    this.old=new T.Vector3()
    this.anchor=new T.Vector3()
    this.previousAnchor=new T.Vector3()
    this.inverse=new T.Matrix4()
    this.ready=false
  }
  solve(shaft,scale,dt,t){
    if(scale<.001){this.ready=false;return}
    const p=this.position,prev=this.previous,anchor=this.anchor
    const length=.0605*scale
    shaft.updateWorldMatrix(true,false)
    this.inverse.copy(shaft.matrixWorld).invert()
    anchor.set(.031,1.46,0).applyMatrix4(shaft.matrixWorld)
    const snap=!this.ready||dt>.13||anchor.distanceToSquared(this.previousAnchor)>1.7
    if(snap){
      for(let i=0;i<7;i++){
        p[i].copy(anchor)
        p[i].y-=i*length
        prev[i].copy(p[i])
      }
      this.previousAnchor.copy(anchor)
      this.ready=true
    }
    const steps=Math.max(1,Math.ceil(Math.min(.08,dt)*120)),h=Math.min(.08,dt)/steps
    if(dt>0)for(let step=0;step<steps;step++){
      p[0].lerpVectors(this.previousAnchor,anchor,(step+1)/steps)
      this.old.subVectors(anchor,this.previousAnchor).multiplyScalar(.531/steps)
      for(let i=1;i<7;i++){
        const q=p[i]
        this.delta.subVectors(q,prev[i]).multiplyScalar(Math.exp(-h*9.68))
        q.add(this.old)
        prev[i].copy(q)
        q.add(this.delta)
        q.y-=h*h*14.4
        q.x+=h*h*Math.sin(t*5.3-i*.29)*1.24
        q.z+=h*h*Math.cos(t*4.8-i*.16)*1.5
      }
      for(let pass=0;pass<5;pass++){
        for(let i=1;i<7;i++){
          const gap=this.delta.subVectors(p[i],p[i-1])
          const f=1-length/Math.max(.00001,gap.length())
          if(i>1)p[i-1].addScaledVector(gap,f*.37)
          p[i].addScaledVector(gap,i>1?-f*.63:-f)
        }
      }
    }
    // Clamp the bundle outside the haft. Individual fine ends retain their
    // modeled offsets as the curve relaxes behind a directional change.
    for(let i=0;i<7;i++){
      const q=this.guide[i].copy(p[i]).applyMatrix4(this.inverse)
      const r=Math.hypot(q.x,q.z),safe=.031+.017*Math.min(i*.36,1)
      if(r<safe){
        if(r<.0001)q.x=safe
        else{q.x*=safe/r;q.z*=safe/r}
      }
      if(i){
        const parent=this.guide[i-1]
        this.delta.subVectors(q,parent).setLength(.0605)
        q.copy(parent).add(this.delta)
      }
    }
    // A transported normal plane keeps the tuft full when gravity turns
    // across the shaft. A fixed weapon-local plane would flatten on turns.
    for(let i=0;i<7;i++){
      const d=this.delta.subVectors(this.guide[Math.max(0,i-1)],this.guide[Math.min(6,i+1)]).normalize()
      const side=this.side[i]
      if(i)side.copy(this.side[i-1])
      else if(snap)side.set(1,0,0)
      if(Math.abs(side.dot(d))>.995)side.set(0,0,1)
      if(Math.abs(side.dot(d))>.995)side.set(0,1,0)
      side.addScaledVector(d,-d.dot(side)).normalize()
      this.cross[i].crossVectors(side,d).normalize()
    }
    this.previousAnchor.copy(anchor)
  }
}

// The taller guardians wear different boots from the original keeper. The
// same foot solver can follow these soles by swapping its local-space probes.
function soleSamples(leg,stride){
  const at=stride.geometry.attributes.position
  const s=stride.skeleton
  const inv=s.boneInverses[s.bones.indexOf(leg.c)]
  const samples=[]
  for(let i=0;i<at.count;i++){
    if(at.getY(i)>.089||at.getX(i)*leg.s<=0)continue
    const p=new T.Vector3().fromBufferAttribute(at,i)
    samples.push(p.applyMatrix4(stride.bindMatrix).applyMatrix4(inv).applyQuaternion(leg.bindRot))
  }
  return {probes:samples,detail:samples}
}

// Pin the plume to its collar. The upper arm only carries a fraction of
// the feather tips, so rolling the elbow cannot fold them into the sleeve.
function fitPlumes(mesh){
  const {skinIndex,skinWeight,position}=mesh.geometry.attributes
  const chest=mesh.skeleton.bones.findIndex(b=>b.name==='Chest')
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const wing=T.MathUtils.smoothstep(Math.abs(x),.14,.3)
    const edge=1-T.MathUtils.smoothstep(z,-.068,.042)
    const follow=.08+.247*T.MathUtils.smoothstep(Math.abs(x),.148,.35)
    const w=skinIndex.getX(i)===chest?1-follow:follow
    skinWeight.setXY(i,w,1-w)
    position.setXYZ(i,x+Math.sign(x)*.023*wing,y+(.025+.022*edge)*wing,z-(.064+.053*edge)*wing)
  }
}

export class Regalia{
  constructor(actor,source){
    this.actor=actor
    this.id=0
    this.tipLength=tips[0]
    this.offhand=null
    this.legs=['LThigh','LShin','LFoot','RThigh','RShin','RFoot'].map(name=>actor.bone(name))
    this.inverse=new T.Matrix4()
    this.tassel=new Horsehair()
    this.params={clothTime:{value:0},clothGust:{value:new T.Vector3()},hemTurn:{value:new T.Vector2()},
      heron:{value:false},regaliaMoth:{value:false},
      castMap:{value:source.userData.castMap},castRelief:{value:source.userData.castRelief},
      corrosion:{value:source.userData.corrosion},
      weaveMap:{value:source.userData.weaveMap},fabricJoints:{value:Array.from({length:10},()=>new T.Vector3())},
      packedTail:{value:source.getObjectByName('Moth_Right').geometry.attributes._flutter.normalized},
      horsehair:{value:this.tassel.guide},horseSide:{value:this.tassel.side},horseCross:{value:this.tassel.cross}}
    this.velocity=new T.Vector3()
    this.turnVelocity=new T.Vector2()
    this.lastTurn=null
    this.mat=enamel(this.params,source.userData.lightweight)
    this.glove=new T.MeshStandardMaterial({
      name:'Oxhide gauntlets',color:0x312b2b,roughness:.602,metalness:.037,side:T.DoubleSide
    })
    this.glove.userData.keeperMaterial='oxhide'
    this.handColor=new T.Color(.61,.49,.43)
    this.hands=actor.skins.filter(m=>m.userData.assemblyLayer==='Hands').map(mesh=>
      [mesh,mesh.material,mesh.material.userData.day.clone()])
    this.right=[actor.sword]
    this.outfits=[null]
    this.soles=[actor.feet.legs.map(leg=>({probes:leg.probes,detail:leg.detail}))]
    this.ribbons=actor.root.children.filter(o=>o.userData.ribbon)
    // Preserve the exported bind matrices. The active rig can already be posed
    // when the studio asks to change keepers.
    let skin
    for(let i=1;i<=3;i++){
      const group=new T.Group()
      group.name=houses[i]+' regalia'
      group.visible=false
      this.outfits.push(group)
      actor.body.add(group)
      source.traverse(o=>{
        if(!o.isMesh||!o.name.startsWith(houses[i]+'_'))return
        const mesh=o.clone()
        mesh.frustumCulled=false
        mesh.material=this.mat
        if(o.isSkinnedMesh){
          if(!skin)skin=new T.Skeleton(
            o.skeleton.bones.map(b=>{
              const joint=actor.bone(b.name)
              if(!joint)throw new Error('Missing KeeperRig joint '+b.name)
              return joint
            }),o.skeleton.boneInverses
          )
          mesh.bind(skin,o.bindMatrix)
          group.add(mesh)
        }else{
          const left=o.name==='Moth_Left'
          if(left)this.left=mesh
          else if(o.name===sockets[i])this.right[i]=mesh
          else return
          mesh.visible=false
          if(i===1)mesh.rotation.y=left?-1.32:-.72
          actor.bone(left?'LGrip':'Sword').add(mesh)
        }
      })
      const stride=group.getObjectByName(houses[i]+'_Stride')
      this.soles[i]=actor.feet.legs.map(leg=>soleSamples(leg,stride))
    }
    this.bootCenters=[]
    for(let j=0;j<2;j++){
      const foot=this.legs[2+3*j],inv=skin.boneInverses[skin.bones.indexOf(foot)]
      const x=j ? .151 : -.151
      this.bootCenters.push(new T.Vector3(x,.064,.049).applyMatrix4(inv),
        new T.Vector3(x,.049,-.143).applyMatrix4(inv))
    }
  }
  equip(id){
    id=this.right[id]?id:0
    if(this.id===id)return
    this.right[this.id].visible=false
    if(this.id)this.outfits[this.id].visible=false
    this.id=id
    this.params.heron.value=id===3
    this.params.regaliaMoth.value=id===1
    for(const [mesh,skin,dye] of this.hands){
      // Keep the portrait and the bare grip at the same warmth. Restore the
      // undyed material whenever the underlying Reed wardrobe is selected.
      skin.userData.day.copy(dye)
      if(id===1||id===3)skin.userData.day.multiply(this.handColor)
      skin.color.copy(skin.userData.day)
      mesh.material=id===2?this.glove:skin
    }
    for(let i=0;i<2;i++)Object.assign(this.actor.feet.legs[i],this.soles[id][i])
    this.tipLength=tips[id]
    this.offhand=id===1?this.left:null
    this.actor.sword=this.right[id]
    this.actor.sword.visible=true
    this.params.clothGust.value.setScalar(0)
    this.params.hemTurn.value.setScalar(0)
    this.turnVelocity.setScalar(0)
    this.lastTurn=null
    this.tassel.ready=false
    this.velocity.setScalar(0)
    if(id===0){
      this.left.visible=false
      this.actor.fit(this.actor.base,this.actor.hair,true)
    }else this.dress()
  }
  dress(){
    const actor=this.actor
    const selected=this.outfits[this.id]
    selected.visible=!actor.base
    this.left.visible=this.id===1&&actor.sword.visible&&!actor.base
    if(!selected.children.length)return
    for(const r of this.ribbons)r.visible=false
    for(const m of actor.skins){
      const d=m.userData
      if(actor.base)m.visible=d.assemblyLayer==='Skull'||!!d.defaultHidden
      else m.visible=keepBase.has(d.assemblyLayer)&&(this.id!==2||d.assemblyLayer!=='Skull')
    }
    for(const o of selected.children){
      o.visible=!o.name.endsWith('_Hair')||actor.hair
    }
  }
  edge(outStart,outEnd,offhand=false){
    const obj=offhand?this.offhand:this.actor.sword
    if(!obj)return false
    obj.localToWorld(outStart.set(0,edgeStarts[this.id],0))
    obj.localToWorld(outEnd.set(0,this.tipLength,0))
    return true
  }
  update(dt,time,blink=0){
    if(!this.id)return
    this.dress()
    const {clothTime,clothGust}=this.params
    clothTime.value=time
    if(this.id===3)this.tassel.solve(this.actor.sword,this.actor.root.scale.x,dt,time)
    this.inverse.copy(this.actor.root.matrixWorld).invert()
    for(let i=0;i<this.legs.length;i++)
      this.params.fabricJoints.value[i].setFromMatrixPosition(this.legs[i].matrixWorld).applyMatrix4(this.inverse)
    for(let i=0;i<this.bootCenters.length;i++)
      this.params.fabricJoints.value[i+6].copy(this.bootCenters[i])
        .applyMatrix4(this.legs[i<2?2:5].matrixWorld).applyMatrix4(this.inverse)
    const force=this.actor.drape.v
    const pos=clothGust.value,vel=this.velocity
    // Hip rotation in world space captures both a planted spear sweep and
    // a turn on the spot. A discontinuous seek starts from a settled hem.
    const l=this.legs[0].matrixWorld.elements,r=this.legs[3].matrixWorld.elements
    const angle=Math.atan2(r[14]-l[14],r[12]-l[12])
    const turn=angle-this.lastTurn
    const hem=this.params.hemTurn.value,drift=this.turnVelocity
    const elapsed=time-this.turnTime
    const reset=this.lastTurn===null||dt>.128||elapsed<-.001||elapsed>Math.max(.14,2*dt)
    if(reset){
      hem.set(0,0)
      drift.set(0,0)
      vel.setScalar(0)
      pos.setScalar(0)
    }
    const spin=this.id===3&&dt>0&&!reset
      ?T.MathUtils.clamp(Math.atan2(Math.sin(turn),Math.cos(turn))/dt,-13,13):0
    this.lastTurn=angle
    this.turnTime=time
    // Fixed-size substeps retain a little motion in the free edges when the
    // keeper comes out of a dash and keep the pinned seams still.
    for(let left=Math.min(.08,dt);left>0;left-=1/90){
      const d=Math.min(left,1/90)
      vel.x+=(force.x*.67-pos.x*91-vel.x*12)*d
      vel.y+=(Math.abs(force.z)*.29-pos.y*91-vel.y*11)*d
      vel.z+=(force.z*.53-pos.z*89-vel.z*12)*d
      pos.addScaledVector(vel,d).clampLength(0,.155)
      if(this.id===3){
        drift.x+=(-4.6*spin-hem.x*96-drift.x*13)*d
        drift.y+=(.152*spin*spin-hem.y*94-drift.y*14)*d
        hem.addScaledVector(drift,d)
        hem.x=T.MathUtils.clamp(hem.x,-.582,.582)
        hem.y=T.MathUtils.clamp(hem.y,0,.236)
      }
    }
    this.mat.emissive.setRGB(blink*.31,blink*.069,blink*.04)
    this.glove.emissive.setRGB(blink*.024,blink*.007,blink*.003)
    if(this.offhand)this.offhand.updateWorldMatrix(true,true)
  }
}
