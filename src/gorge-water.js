import * as T from 'three'
import {seed,TAU} from './route.js'

// A single tiled random field supplies the roughness of the rock, broken water
// streaks, pine edges and spray. Its coordinates stay in metres, even as each
// fall widens and accelerates between shelves.
const atlases=new WeakMap()
const libraries=new WeakMap()
export function share(mats,factory){
  if(!libraries.has(mats.frame))libraries.set(mats.frame,new Map())
  const library=libraries.get(mats.frame)
  if(!library.has(factory))library.set(factory,factory(mats))
  return library.get(factory)
}
export function field(mats){
  if(atlases.has(mats.frame))return atlases.get(mats.frame)
  const rnd=seed(457131)
  const bytes=Uint8Array.from({length:128*128*4},()=>Math.floor(256*rnd()))
  const tex=new T.DataTexture(bytes,128,128,T.RGBAFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  atlases.set(mats.frame,tex)
  return tex
}
export const common=`
  uniform sampler2D field;
  uniform vec3 mist;
  uniform float clock, level, haze, duel;
  vec4 rand4(vec2 uv){return texture2D(field,uv/128.);}
  vec2 cloud(vec2 uv){
    vec2 a=rand4(uv).xy*.52+rand4(uv*2.27).zw*.28;
    if(level>.5)a+=rand4(uv*5.18).xy*.135+rand4(uv*12.34).zw*.065;
    else a+=.10;
    return a;
  }
  // The gorge sits under the roofs. At depth the exposed limestone,
  // water and pine crowns are all in the same shadow as the lower city.
  // Keep the lit water at the lip and the duel plate on their own exposure.
  float gorgeShadow(float d){
    return smoothstep(7.,27.,d)*(1.-smoothstep(0.,.98,duel));
  }
  vec3 gorgeMist(float shadow){
    return mix(mist,mist*vec3(.28,.309,.144),shadow);
  }
  float air(float d){
    return clamp(1.-exp(-max(0.,d-7.)*haze*1.5),0.,.96);
  }
`
export const finish=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
function shared(mats){
  return {...mats.frame,field:{value:field(mats)}}
}
function sheetMaterial(mats){
  return new T.ShaderMaterial({
    uniforms:shared(mats),side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
    vertexShader:`
      attribute vec4 flow;
      uniform float clock;
      varying vec4 stream;
      varying float dist;
      void main(){
        stream=flow;
        vec3 p=position;
        // Relative time since release is the advection coordinate. The tip
        // takes progressively less time to cover a given vertical distance.
        float phase=flow.y-clock;
        float off=flow.x*2.15;
        float amp=flow.w*(.26+.25*flow.w);
        p.x+=amp*(.41*sin(4.57*phase+off)+.21*sin(13.26*phase+off*2.1));
        p.z+=amp*(.32*sin(6.27*phase-off*.4)+.11*sin(17.6*phase+off*3.1));
        if(flow.w<0.)p.y+=.072*sin(7.*phase+4.82*off)+.047*sin(4.4*phase-off*2.6);
        vec4 m=modelViewMatrix*vec4(p,1.);
        dist=length(m.xyz);
        gl_Position=projectionMatrix*m;
      }`,
    fragmentShader:`
      varying vec4 stream;
      varying float dist;
      ${common}
      void main(){
        float t=stream.y-clock;
        float a=abs(stream.w);
        // Several scales in the direction of flow preserve both solid
        // tongues of water near the lip and fine, fast airborne filaments.
        vec2 drift=cloud(vec2(stream.x*1.55,t*2.5))-.5;
        float x=stream.x+drift.x*(.15+.27*a);
        vec2 ridges=cloud(vec2(x*3.76,t*4.61+drift.y*1.9));
        vec2 streak=rand4(vec2(x*12.7,t*9.3+1.4*drift.x)).xy;
        vec2 rip=rand4(vec2(x*23.4+5.*drift.y,t*23.+streak.x)).xz;
        float v=ridges.x*.56+streak.x*.24+rip.y*.2;
        float lace=smoothstep(.18,.86,v+drift.y*.52);
        float foam=smoothstep(.61,.88,streak.y*.38+rip.x*.29+ridges.y*.33);
        float edge=1.-smoothstep(.6,1.,abs(stream.z)+drift.y*(.24+a*.29));
        float broken=smoothstep(.145,.61,v+drift.x*.28+(.38-a)*.31);
        float density=clamp(edge*(.33+broken*.66+.14*foam),0.,1.);
        float froth=smoothstep(.76,1.,a);
        float bright=clamp(.7*lace+.35*foam+.1*drift.x+.12*froth,0.,1.);
        vec3 col=mix(vec3(.031,.094,.135),vec3(.6,.814,.947),bright*bright);
        col*=.85+.18*froth+.09*smoothstep(.0,.55,a);
        density*=1.-smoothstep(.942,1.,a);
        // Negative ages are the short, almost horizontal return over the
        // catchment. It churns at the impact and accelerates past the lip.
        if(stream.w<0.){
          float boil=smoothstep(.37,.69,v+drift.y*.66);
          float nose=1.-smoothstep(.02,.86,a);
          vec3 foamLight=mix(vec3(.04,.153,.193),vec3(.53,.77,.86),.14+.78*boil);
          col=foamLight*(.71+.48*nose);
          density=edge*(.64+.32*boil)*smoothstep(.0,.15,a);
        }
        float f=air(dist);
        col=mix(col,gorgeMist(gorgeShadow(dist)),f);
        gl_FragColor=vec4(col,density*(.94-.13*f));
        ${finish}
      }`
  })
}

function hazeMaterial(mats){
  return new T.ShaderMaterial({
    uniforms:shared(mats),transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float clock;
      attribute vec3 origin, velocity;
      attribute vec4 options;
      varying vec2 st;
      varying vec3 state;
      void main(){
        float cycle=options.y;
        float age=fract(clock/cycle+options.z);
        vec3 center=origin+velocity*age*(1.31-.31*age);
        float spin=options.z*73.+age*(sin(options.z*21.)+.3);
        center.x+=age*.85*sin(spin*2.2+age*.8);
        center.y+=sin(age*3.14159)*options.x*.205;
        vec4 mv=modelViewMatrix*vec4(center,1.);
        float life=smoothstep(.0,.17,age)*(1.-smoothstep(.44,1.,age));
        state=vec3(life*options.w,length(mv.xyz),options.z);
        vec2 p=position.xy*(.84+age)*options.x;
        mv.xy+=vec2(p.x*cos(spin)-p.y*sin(spin),p.y*cos(spin)+p.x*sin(spin));
        st=uv-.5;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      ${common}
      varying vec2 st;
      varying vec3 state;
      void main(){
        float d=dot(st,st)*4.;
        if(d>=1.)discard;
        vec2 p=st*4.+vec2(127.1,65.94)*state.z;
        p+=vec2(clock*.12,-clock*.22);
        vec2 m=rand4(p).xy*.63+rand4(p*3.47).zw*.37;
        float density=state.x*(1.-smoothstep(.01,1.,d))*clamp(m.x*1.92-.34,0.,1.);
        vec3 c=mix(vec3(.102,.238,.356),vec3(.423,.565,.685),m.y);
        gl_FragColor=vec4(mix(c,gorgeMist(gorgeShadow(state.y)),air(state.y)),density);
        ${finish}
      }`
  })
}
function sprayMaterial(mats){
  return new T.ShaderMaterial({
    uniforms:shared(mats),transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock, resolutionY;
      attribute vec4 impulse;
      attribute vec2 options;
      varying float opacity;
      void main(){
        float age=fract(clock/impulse.w+options.x);
        float t=age*impulse.w;
        vec3 p=position+impulse.xyz*t;
        p.y-=4.905*t*t;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float r=resolutionY*projectionMatrix[1][1]*options.y/max(3.,-mv.z);
        opacity=smoothstep(.0,.13,age)*(1.-smoothstep(.28,.95,age))*min(r,.43);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(r,.7,2.38);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.64,.85,.99,opacity*(1.-smoothstep(.025,.5,d)));
        ${finish}
      }`
  })
}
function floatAttr(v,count){
  return new T.Float32BufferAttribute(v,count)
}
// The water only needs the scene clock. All trajectory samples are baked once
// and hold the actual time of flight along with their position in the veil.
export function cascade(mats,rand,group){
  const points=[],faces=[],flows=[],cloudOrigin=[],cloudVelocity=[],cloudData=[]
  const spray=[],impulses=[],droplet=[]
  function plume(x,y,v,w,n,power=1){
    for(let j=0;j<n;j++){
      const t=rand()*TAU,rad=rand()*w*.42
      cloudOrigin.push(x+Math.cos(t)*rad*.51,y+rand()*.72,-v+Math.sin(t)*rad)
      cloudVelocity.push(-.68-rand()*3.95,1.1+(rand()**2)*6.6,(rand()-.5)*7.78)
      cloudData.push((2.81+rand()*4.6)*Math.min(1.23,.81+w*.09),2.3+rand()*3.16,rand(),(.067+rand()*.101)*power)
    }
  }
  function basin(x,y,v,width){
    const start=points.length/3,slices=Math.ceil(width*4.5),depth=5
    for(let i=0;i<=slices;i++){
      let u=i/slices-.5
      const lip=.72+.086*Math.sin(u*13.7)+Math.sin(u*44)*.088
      for(let j=0;j<=depth;j++){
        const k=j/depth,dx=2.29*(1-k)-lip*k
        const swell=Math.sin(3.14159*k)*.127+Math.cos(u*39.3)*.063
        points.push(x+dx,y+.339+swell,-v-u*width*(1.11+.13*Math.cos(u*7.13)))
        flows.push(u*width,k*.51,2*u,-(.01+k*.98))
        if(j&&i){
          let idx=start+i*(depth+1)+j
          faces.push(idx-depth-2,idx-depth-1,idx,idx-depth-2,idx,idx-1)
        }
      }
    }
  }
  function veil(x,y,v,width,drop,speed,drift=0,volume=1){
    const duration=Math.sqrt(drop/4.905)
    const origin=points.length/3, sx=Math.max(5,Math.ceil(width*4.3)),sy=Math.max(10,Math.ceil(duration*10))
    const variation=20*rand(),seed1=TAU*rand(),seed2=TAU*rand()
    for(let i=0;i<=sx;i++){
      const u=i/sx-.5,lateral=u*width
      const noise=.5*Math.sin(lateral*5.19+seed1)+.27*Math.cos(lateral*9.6+seed2)+.17*Math.sin(lateral*17.15)
      const arc=speed+noise*.16
      for(let j=0;j<=sy;j++){
        const a=j/sy,t=duration*a
        const reach=arc*t
        const spread=1-.176*Math.sin(a*2.45)+a*a*.33
        const xx=x-reach+noise*(.077+.21*a)+u*u*.19
        const yy=y-4.905*t*t-.045*noise
        const station=v+lateral*spread+drift*a+noise*a*a*.096
        points.push(xx,yy,-station)
        flows.push(lateral+variation,t+variation,u*2,a)
        if(j&&i){
          let idx=origin+i*(sy+1)+j
          faces.push(idx-sy-2,idx-sy-1,idx,idx-sy-2,idx,idx-1)
        }
      }
    }
    const endX=x-speed*duration,landing=y-drop,endV=v+drift
    const count=Math.ceil(212*volume)
    for(let k=0;k<count;k++){
      const up=1.4+rand()**1.3*5.18
      const t=rand()*TAU,rad=rand()*3.68
      let time=Math.min(up*2/9.81+.22,1.6)
      if(k%3===1){
        spray.push(x,y,-v+width*(rand()-.5))
        impulses.push(-speed+rand()-.5,-rand()*.6,(rand()-.5)*2.45,time*.51+duration*.6)
      }else{
        spray.push(endX+rand()-.5,landing+.62+rand()*.36,-endV+(rand()-.5)*width)
        impulses.push(Math.cos(t)*rad-.74,up,Math.sin(t)*rad,time)
      }
      droplet.push(rand(),.008+rand()*.018)
    }
    plume(endX-.25,landing+.63,endV,width,Math.max(6,Math.floor(23*volume)),.85)
    return [endX,landing,endV]
  }
  function finishWater(){
    const sheets=new T.BufferGeometry()
    sheets.setAttribute('position',floatAttr(points,3))
    sheets.setAttribute('flow',floatAttr(flows,4))
    sheets.setIndex(faces)
    const sheet=new T.Mesh(sheets,share(mats,sheetMaterial))
    sheet.name='Broken currents'
    sheet.renderOrder=1
    group.add(sheet)
    const sprites=new T.InstancedBufferGeometry()
    const plane=new T.PlaneGeometry(1,1)
    sprites.setAttribute('position',plane.getAttribute('position'))
    sprites.setAttribute('uv',plane.getAttribute('uv'))
    sprites.setIndex(plane.index)
    sprites.instanceCount=cloudOrigin.length/3
    // Interleave the plume sources so reducing quality thins every impact
    // instead of losing the spray at the lower tiers entirely.
    function shuffle(records,count){
      for(let n=count-1;n>0;n--){
        const i=Math.floor(rand()*(n+1))
        for(let [list,stride] of records)for(let j=0;j<stride;j++){
          const a=n*stride+j,b=i*stride+j
          const v=list[a]
          list[a]=list[b]
          list[b]=v
        }
      }
    }
    shuffle([[cloudOrigin,3],[cloudVelocity,3],[cloudData,4]],sprites.instanceCount)
    shuffle([[spray,3],[impulses,4],[droplet,2]],spray.length/3)
    for(const [attr,values,n] of [['origin',cloudOrigin,3],['velocity',cloudVelocity,3],['options',cloudData,4]]){
      sprites.setAttribute(attr,new T.InstancedBufferAttribute(new Float32Array(values),n))
    }
    sprites.boundingSphere=new T.Sphere().setFromPoints(Array.from({length:sprites.instanceCount},(_,i)=>new T.Vector3().fromArray(cloudOrigin,i*3)))
    sprites.boundingSphere.radius+=14
    const vapor=new T.Mesh(sprites,share(mats,hazeMaterial))
    vapor.name='Mist rising off the shelves'
    vapor.renderOrder=2
    group.add(vapor)
    const droplets=new T.BufferGeometry()
    droplets.setAttribute('position',floatAttr(spray,3))
    droplets.setAttribute('impulse',floatAttr(impulses,4))
    droplets.setAttribute('options',floatAttr(droplet,2))
    droplets.computeBoundingSphere()
    droplets.boundingSphere.radius+=18
    const drops=new T.Points(droplets,share(mats,sprayMaterial))
    drops.renderOrder=3
    drops.name='Splash'
    group.add(drops)
    const plumeCount=sprites.instanceCount,dropCount=droplets.attributes.position.count
    group.userData.update=()=>{
      const level=mats.frame.level.value
      const scale=level>1?1:level>0?.72:.37
      sprites.instanceCount=Math.ceil(plumeCount*scale)
      drops.visible=level>.5
      droplets.setDrawRange(0,Math.floor(scale*dropCount))
    }
  }
  return {veil,plume,basin,finishWater}
}
