import * as T from 'three'
import {seed,TAU,PI} from './route.js'
import {blueAir,horizon,peaks} from './valley-air.js'
import {alignCourt,courtAir} from './valley-court.js'
import {festival} from './valley-festival.js'

// Distances here are metres in world space, with -Z looking down the first roof.
// Detail stays below the playable rooftops. Warm windows need to resolve as fine
// points well after the surrounding eaves disappear into the blue air.
function surface(){
  const p=[],uv=[],kind=[],index=[]
  function quad(a,b,c,d,k,u=0,v=0,s=1,t=1){
    const n=p.length/3
    p.push(...a,...b,...c)
    const inset=k===2?(x,y)=>.5+(x-.5)*(1-y):(x,y)=>x
    uv.push(inset(u,v),v,inset(s,v),v,inset(s,t),t)
    kind.push(k,k,k)
    index.push(n,n+1,n+2)
    if(d){
      p.push(...d)
      uv.push(inset(u,t),t)
      kind.push(k)
      index.push(n,n+2,n+3)
    }
  }
  function finish(){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geo.setAttribute('part',new T.Float32BufferAttribute(kind,1))
    geo.setIndex(index)
    return geo
  }
  return {quad,finish}
}

function eaves(){
  const {quad,finish}=surface()
  for(let side=0;side<4;side++){
    const a=side*PI*.5,c=Math.cos(a),s=Math.sin(a)
    const point=(x,y,z)=>[c*x+s*z,y,c*z-s*x]
    const wall=(x,h)=>point(x*3.78,h,3.78)
    quad(wall(-1,-.12),wall(1,-.12),wall(1,3.03),wall(-1,3.03),0,side,0,side+1,1)
    // Hip rafters meet at the four turned tips. Two pitches give the roof
    // its hollow profile and a shallow lip cuts a narrow shadow at its rim.
    const roof=(x,t)=>{
      const r=5.09*(1.-t)
      return point(x*r,3.1+1.67*t**1.78+.813*x**6*(1.-t),r)
    }
    const lip=x=>{const q=roof(x,0);q[1]-=.28;return q}
    const cuts=[-1,-.82,-.49,.49,.82,1]
    for(let j=1;j<cuts.length;j++){
      const l=cuts[j-1],r=cuts[j],u=.5+.5*l,v=.5+.5*r
      quad(lip(l),lip(r),roof(r,0),roof(l,0),1,u,0,v,1)
      quad(roof(l,0),roof(r,0),roof(r,.57),roof(l,.57),2,u,0,v,.57)
      quad(roof(l,.57),roof(r,.57),roof(r,1),null,2,u,.57,v,1)
    }
  }
  return finish()
}

function karst(){
  const {quad,finish}=surface(),r=seed(4188)
  const n=11,spines=Array.from({length:n},()=>.84+.26*r())
  // The narrow tops break into fluted walls and merge below the inversion.
  let prev
  for(const [h,radius,cut] of [[-1,1.88,0],[-.37,1.37,.14],[-.136,1.18,.076],
    [-.052,1.08,.058],[-.014,.97,.021],[0,.76,0],[.0001,.001,0]]){
    const row=[]
    for(let i=0;i<n;i++){
      const a=TAU*i/n+.058*(r()-.5),w=radius*spines[i]*(.939+.165*r())
      row.push([Math.sin(a)*w+.186*h,h-r()*cut,Math.cos(a)*w+.113*h])
    }
    if(prev)for(let i=0;i<n;i++){
      const j=(i+1)%n
      quad(prev[i],prev[j],row[j],row[i],3)
    }
    prev=row
  }
  return finish()
}

function fir(){
  const {quad,finish}=surface()
  // Three crossing sprays plus a spreading, uneven crown for the camera
  // above. The shader cuts a different branch silhouette on each tree.
  for(let j=0;j<6;j++){
    const a=j*TAU/6,c=Math.cos(a),s=Math.sin(a)
    quad([-c,0,-s],[c,0,s],[c+.28,1,s],[-c+.28,1,-s],4)
  }
  for(const h of [.41,.69]){
    const w=1-h*.38
    quad([-w,h,w],[w,h,w],[w+.19,h+.07,-w],[-w+.19,h+.07,-w],5)
  }
  return finish()
}

function lanternCity(mats,reach){
  return new T.ShaderMaterial({
    uniforms:{...mats.frame,...courtAir(mats),noiseMap:{value:blueAir()},peaks:peaks(mats),reach,
      slate:mats.hill.uniforms.albedo,tile:mats.jade.uniforms.albedo},
    vertexShader:`
      attribute float part;
      varying vec3 W;
      flat varying vec3 motif;
      varying vec2 st;
      varying float kind;
      void main(){
        vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
        W=world.xyz;st=uv;kind=part;motif=instanceColor;
        gl_Position=projectionMatrix*(viewMatrix*world);
      }`,
    fragmentShader:`
      ${horizon}
      uniform sampler2D slate,tile;
      uniform vec3 moonDir;
      uniform float reach;
      varying vec3 W;
      flat varying vec3 motif;
      varying vec2 st;
      varying float kind;
      float occupancy(float bay){
        return fract(sin(dot(vec3(motif.xy,bay),vec3(41.58,77.13,17.381)))*4375.8);
      }
      // Integrate repeated strips across a pixel, including both sides of a
      // repeat boundary. A one-sample mullion can blink as the skyline moves.
      float coverage(float x,float span,float width){
        vec2 ends=x+width*vec2(-.5,.5);
        vec2 areas=floor(ends)*span+min(fract(ends),span);
        return clamp((areas.y-areas.x)/width,0.,1.);
      }
      float strip(float x,float span){
        return coverage(x,span,max(.0001,fwidth(x)));
      }
      float bars(float x,float freq){
        float f=x*freq,width=max(.0001,fwidth(f));
        float span=.145+.06*smoothstep(.08,.54,width);
        return 1.-coverage(f+.5*span-.5,span,width);
      }
      float above(float y,float edge){
        return clamp((y-edge)/max(.0001,fwidth(y))+.5,0.,1.);
      }
      vec3 wall(){
        float row=st.x*4.;
        float occ=occupancy(floor(row));
        vec2 offset=abs(vec2(fract(row),st.y)-.5);
        float opening=strip(row-.19,.62)*strip(st.y-.36,.28)*bars(st.x,20.)*bars(st.y,10.);
        vec3 light=mix(vec3(.81,.122,.034),vec3(1.1,.48,.074),motif.y);
        float lit=smoothstep(.29,.45,occ)*(.57+.68*motif.z);
        float glow=(1.-smoothstep(.24,.66,length(offset)))*lit;
        float rail=(1.-above(st.y,.33))*(1.-bars(st.x,31.)*bars(st.y,7.));
        float carved=strip(12.*st.x+.06,.06)*above(st.y,.28)+.73*strip(st.y*5.+.08,.08);
        vec3 wood=vec3(.016,.007,.007)*(1.-.49*carved);
        wood*=.16+.77*bars(st.x+.125,4.);
        wood+=vec3(.115,.019,.007)*(rail+.48*strip(row+.09,.09));
        wood+=vec3(.089,.019,.005)*glow;
        return wood+light*lit*opening*(.99+.061*cos(clock*3.4+W.x+W.z));
      }
      vec3 glazed(vec3 n,vec3 V,float sun){
        float edge=abs(st.x-.5)*2./max(.005,1.-st.y);
        vec2 scaled=vec2(st.x-.5,st.y);
        float ribs=bars(scaled.x,39.)*bars(st.y,13.);
        float hi=pow(max(0.,dot(n,normalize(V+moonDir))),28.);
        float ridge=smoothstep(.933,.995,edge)+smoothstep(.943,1.,st.y);
        vec3 hue=mix(vec3(.002,.064,.047),vec3(.002,.022,.033),motif.x);
        float grain=level>.5?.54+3.2*texture2D(tile,scaled*2.1).g:1.;
        vec3 col=hue*(.26+.78*sun)*(.23+.98*ribs)*grain;
        col+=vec3(.1,.18,.19)*(hi*.25+.21*ridge+.025);
        return col;
      }
      vec3 rock(vec3 n,float sun){
        vec2 uv=vec2(abs(n.z)>abs(n.x)?W.x:W.z,W.y*.48)*.077;
        if(n.y>.73)uv=W.xz*.063;
        vec3 veins=texture2D(noiseMap,uv*.26).rgb;
        float grit=level>.5?.21+4.18*texture2D(slate,uv+veins.rb*.047).r:1.;
        float folds=smoothstep(.04,.82,veins.g*.4+veins.b*.9);
        vec3 base=mix(vec3(.002,.005,.01),vec3(.015,.041,.078),folds);
        float moss=smoothstep(.14,.9,n.y+.51*veins.r);
        float crack=smoothstep(.11,.46,fract(W.y*.37+veins.r*.42+uv.x*.29));
        return mix(base,vec3(.0046,.023,.021),moss)*(.31+sun)*grit*(.58+.52*crack);
      }
      vec3 needles(float sun){
        vec3 fleck=texture2D(noiseMap,st*.45+motif.xy).rgb;
        float light=smoothstep(.11,.82,fleck.g+.32*fleck.r);
        if(kind<4.5){
          float u=abs(st.x-.5+.045*sin(5.27*st.y+motif.x*6.));
          float h=st.y-.145*u;
          float tier=fract(4.82*h+.48*motif.x+.24*fleck.r);
          float tuft=(.38+1.14*fleck.g)*(1.-smoothstep(.33,.92,tier));
          float w=(.46-.35*h*h)*tuft*smoothstep(.16,.35,h);
          if(u>max(.046-.041*h,w))discard;
          light*=.38+.81*h;
        }else if(length(st-.5)>.22+.29*fleck.g)discard;
        return mix(vec3(.001,.003,.009),vec3(.007,.042,.035),light)*(.49+.74*sun);
      }
      void main(){
        vec3 V=cameraPosition-W;
        float d=length(V); V=V/max(.01,d);
        if(d>reach)discard;
        vec3 n=normalize(cross(dFdx(W),dFdy(W)));
        float sun=max(dot(n,moonDir),0.);
        vec3 col;
        if(kind<.5)col=wall();
        else if(kind<1.5)col=mix(vec3(.038,.009,.005),vec3(.21,.068,.011),above(st.y,.73));
        else if(kind<2.5)col=glazed(n,V,sun);
        else if(kind<3.5)col=rock(n,sun);
        else col=needles(sun);
        col*=.64+.41*motif.x;
        // Integrate a broad layer at the height where the camera ray first
        // crosses the fog shelf, plus the eddies close to the cliffs.
        vec2 flow=vec2(clock*.00138,clock*.00049);
        vec2 shelf=cameraPosition.xz-V.xz*clamp((cameraPosition.y+23.)/max(.08,V.y),0.,d);
        vec3 a=texture2D(noiseMap,shelf*.0031+flow).rgb;
        vec3 b=texture2D(noiseMap,W.xz*.0039+W.y*.0014-flow).rgb;
        float cloud=smoothstep(.21,.86,a.r*.54+b.r*.44+b.g*.16);
        float depth=max(0.,d-13.)*.00648+smoothstep(17.,102.,-W.y)*.84;
        float air=exp(-depth*(.64+.82*cloud))*(1.-smoothstep(77.,113.,-W.y));
        vec3 haze=mist*vec3(.61,.96,.89)*(.52+.67*cloud+.09*a.b);
        float trail=travelAir();
        float street=1.-smoothstep(0.,2.3,kind);
        vec3 lantern=col*(1.-.43*street*smoothstep(25.,127.,d));
        vec3 moonHaze=valleySky()*(.65+.57*cloud+.18*a.b);
        haze=mix(haze,moonHaze,trail);
        vec3 painted=mix(haze,mix(col,lantern,trail),air);
        float fade=max(smoothstep(reach-53.,reach,d),smoothstep(73.,115.,-W.y));
        if(fade>0.){
          float h=asin(clamp(-V.y,-1.,1.));
          float cover=courtWeight(h);
          vec3 distant=vec3(0.);
          if(cover<.9999)distant=skyline(-V,h).rgb;
          painted=mix(painted,trailHorizon(distant,-V,h,cover),fade);
        }
        gl_FragColor=vec4(painted,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

// Compact intersecting instances into the leading part of each GPU buffer only
// after the courier travels several metres. No per-frame allocation or re-culling
// on turns, and no duplicate vertex data for repeated upper storeys.
function instances(group,geometry,material,name,pad){
  let mesh
  const transforms=[],paint=[],M=new T.Matrix4()
  function add(x,y,z,yaw,w,h,l,a,b,c){
    const cs=Math.cos(yaw),sn=Math.sin(yaw)
    M.set(cs*w,0,sn*l,x,0,h,0,y,-sn*w,0,cs*l,z,0,0,0,1)
    M.toArray(transforms,transforms.length)
    paint.push(a,b,c)
  }
  function commit(){
    const n=paint.length/3
    mesh=new T.InstancedMesh(geometry,material,n)
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(n*3),3)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.name=name;mesh.frustumCulled=false;mesh.renderOrder=42
    group.add(mesh)
  }
  function select(x,z,reach){
    const limit=(reach+pad)**2,mat=mesh.instanceMatrix.array,col=mesh.instanceColor.array
    let n=0
    for(let j=0,i=0;j<transforms.length;j+=16,i+=3){
      if((transforms[j+12]-x)**2+(transforms[j+14]-z)**2>limit)continue
      for(let k=0;k<16;k++)mat[n*16+k]=transforms[j+k]
      for(let k=0;k<3;k++)col[n*3+k]=paint[i+k]
      n++
    }
    mesh.count=n
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
      attr.clearUpdateRanges()
      if(n)attr.addUpdateRange(0,n*attr.itemSize)
      attr.needsUpdate=true
    }
  }
  return {add,commit,select}
}

export function settlements(group,mats,nearby,flank){
  const r=seed(302913),reach={value:245},mat=lanternCity(mats,reach)
  const buildings=instances(group,eaves(),mat,'Hillside dwellings',24)
  const bluffs=instances(group,karst(),mat,'Karst terraces',54)
  const pines=instances(group,fir(),mat,'Fir groves',18)
  const festivalLights=festival(group,mats.frame,reach)
  const layers=[buildings,bluffs,pines]
  const {bead}=festivalLights,rooftops=[]
  function tooth(x,y,z,w,l,angle=0,trees=4){
    bluffs.add(x,y,z,angle,w,128+y,l,r(),r(),r())
    const cs=Math.cos(angle),sn=Math.sin(angle)
    for(let i=0;i<trees;i++){
      const a=TAU*r(),radius=.46+.36*r()
      const ox=radius*w*Math.sin(a),oz=radius*l*Math.cos(a)
      const size=1.3+r()*2.7
      pines.add(x+ox*cs+oz*sn,y-.68,z+oz*cs-ox*sn,a,
        size*.59,size*(1.45+.72*r()),size*.66,r(),r(),r())
    }
  }
  function home(x,y,z,w,l,stories,angle){
    const h=.029*(w+l)+.39
    const ht=h*3.72
    const cs=Math.cos(angle),sn=Math.sin(angle),roof=r()
    rooftops.push([x,y+(stories-1)*ht+3.24*h,z])
    for(let i=0;i<stories;i++){
      const width=w*(1.-.086*i),length=l*(1.-.086*i),base=y+i*ht
      buildings.add(x,base,z,angle,width/7.56,h,length/7.56,roof,r(),r())
      for(const sx of [-1,1])for(const sz of [-1,1]){
        const u=sx*width*.598,v=sz*length*.598
        const px=x+cs*u+sn*v,pz=z+cs*v-sn*u
        bead(px,base+2.56*h,pz,1.46*h)
        if(i===stories-1&&r()>.64)bead(px,base+2.04*h,pz,1.26*h)
      }
    }
  }
  function shrine(x,y,z,w,l,stories,angle){
    const radius=.91*Math.max(w,l)
    tooth(x,y,z,radius,radius*1.03,angle,4)
    home(x,y,z,w,l,stories,angle)
  }
  function quarter(x,y,z,scale,levels,yaw){
    const radial=12*scale
    tooth(x,y,z,radial*1.21,radial,yaw,9)
    home(x,y,z,9.4*scale,11.9*scale,levels,yaw)
    // Subsidiary inns face the same street, but step down the cliff in tiers.
    const n=4+Math.floor(r()*3)
    for(let i=0;i<n;i++){
      const a=yaw+(i+r()*.31)*TAU/n,offset=(1.17+.55*r())*radial
      const px=x+Math.cos(a)*offset,pz=z+Math.sin(a)*offset
      const down=y-4-13*r(),w=scale*(5.12+3.04*r())
      const angle=yaw+(r()-.5)*.73
      tooth(px,down,pz,w*1.18,w*1.39,angle,3)
      if(r()<.82)home(px,down,pz,w,w*(.93+.48*r()),1+Math.floor(r()*3),angle)
    }
    for(let i=0;i<10;i++){
      bead(x+(r()-.5)*38,y-6+r()*5,z+(r()-.5)*38,1.2+1.7*r(),2)
    }
  }

  // Leave a diagonal river of empty air below the first grapple.
  for(const [x,y,z,w,l,,a] of nearby)tooth(x,y,z,w*.92,l*.89,-a,4)
  shrine(-28,-24,-30,10,11,2,.41)
  shrine(37,-23,-19,10,11,3,-.37)
  shrine(-14,-28,-43,9,12,3,.34)
  shrine(7,-29,-42,11,13,3,-.29)
  shrine(26,-29,-43,10,13,2,-.12)
  shrine(-47,-24,-9,13,11,2,-.06)
  shrine(-41,-39,-54,12,11,4,-.4)
  quarter(-53,-32,-73,.98,3,.32)
  quarter(53,-34,-42,1.08,3,.45)
  quarter(-72,-38,6,1.11,4,.12)
  quarter(57,-37,-127,.92,5,-.25)
  quarter(72,-43,-91,.93,3,.49)
  quarter(45,-51,-91,.74,3,.63)
  quarter(24,-50,-130,.69,3,-.18)
  quarter(-48,-39,-163,1.08,4,-.17)
  quarter(-14,-47,-173,.73,4,-.25)
  quarter(75,-26,-166,.763,5,-.18)
  quarter(100,-33,-152,.77,4,.26)
  quarter(49,-36,-153,.66,3,.64)
  quarter(5,-45,-68,.83,2,-.47)
  shrine(-22,-28,-60,9,12,3,-.08)
  shrine(21,-28,-60,8.3,10,3,.36)
  for(let x=-535;x<375;x+=46)for(let z=-667;z<315;z+=47){
    const px=x+(r()-.5)*17,pz=z+(r()-.5)*16
    if(px>-85&&px<99&&pz<32&&pz>-190)continue
    const river=Math.sin(px*.039+.73*Math.cos(pz*.025))+Math.sin(pz*.03+.24)
    if(Math.abs(river)<.39)continue
    const scale=.72+.42*r(),yaw=.83*(r()-.5)+PI*.5*Math.floor(3*r())
    if(r()>.18)quarter(px,-42-r()*27,pz,scale,2+Math.floor(3*r()),yaw)
    else{
      const h=-20-27*r()
      tooth(px,h,pz,18*scale,14*scale,yaw,17)
      tooth(px-9,h-9,pz-14,14*scale,11*scale,yaw,7)
      tooth(px+11,h-16,pz-8,14*scale,13*scale,yaw,9)
    }
  }
  festivalLights.finish(rooftops)
  for(const layer of layers)layer.commit()
  let prevX=Infinity,prevZ=Infinity,quality=-1
  const update=({p,section})=>{
    alignCourt(mats,section)
    const level=mats.frame.level.value
    if((p.x-prevX)**2+(p.z-prevZ)**2<64&&quality===level)return
    prevX=p.x;prevZ=p.z;quality=level
    reach.value=level===0?143:level===1?182:218
    // The two near houses share a batch centred between their crags.
    // Cull it before the far wall fades out and leaves two suspended roofs.
    flank.visible=p.x*p.x+(p.z+14)**2<(reach.value-39)**2
    for(const layer of layers)layer.select(p.x,p.z,reach.value)
    festivalLights.select(p.x,p.z,reach.value)
  }
  group.userData.update=update
  update({p:{x:0,z:0}})
}
