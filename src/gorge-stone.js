import * as T from 'three'
import {field,share,common,finish} from './gorge-water.js'
import {mix,clamp,TAU} from './route.js'
import {add,shade,colMix,rgb} from './batch.js'

function exposedRock(mats){
  return new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,
    uniforms:{...mats.frame,field:{value:field(mats)},stone:mats.stone.uniforms.albedo,slope:mats.stone.uniforms.atlas},
    vertexShader:`
      attribute float hearth, wet;
      varying vec3 p,N,swatch;
      varying float spill, damp;
      void main(){
        p=position;
        N=normal;
        swatch=color;
        spill=hearth;
        damp=wet;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${common}
      uniform sampler2D stone,slope;
      uniform vec3 moonDir;
      uniform mat4 modelMatrix;
      varying vec3 p,N,swatch;
      varying float spill, damp;
      void main(){
        vec3 n=normalize(N);
        vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
        n=normalize(n*.4+facet*sign(dot(facet,n))*.6);
        vec3 k=abs(n);k=k*k*k*k;k/=max(.001,dot(k,vec3(1.)));
        vec2 vert=p.zy*vec2(.143,.071),zv=p.xy*vec2(.141,.072),top=p.xz*.134;
        vec3 tint=texture2D(stone,vert).rgb*k.x+texture2D(stone,zv).rgb*k.z+texture2D(stone,top).rgb*k.y;
        vec3 textureNormal=texture2D(slope,vert*2.04).bgg*k.x+texture2D(slope,zv*2.04).grb*k.z+
                           texture2D(slope,top*2.04).grb*k.y;
        n=normalize(n+(textureNormal-.5)*1.58);
        vec2 fissure=cloud(vec2(p.z*1.6+p.x*1.28,p.y*.71));
        vec2 channels=vec2(p.x*3.28+p.z*4.174,p.y*.31);
        vec2 fault=rand4(channels).xy*.65+rand4(channels*2.87).zw*.35;
        float streak=fault.x;
        float fracture=fract(p.y*.37+p.z*.066+p.x*.116+fissure.y*.39+streak*.15);
        float crack=smoothstep(.0,.028,fracture)*(1.-smoothstep(.894,1.,fracture));
        float joint=smoothstep(.14,.63,streak*.84+fissure.y*.16);
        vec3 w=(modelMatrix*vec4(p,1.)).xyz;
        vec3 viewDir=cameraPosition-w;
        float d=length(viewDir);
        vec3 wn=normalize(mat3(modelMatrix)*n);
        float l=max(0.,dot(wn,moonDir));
        float shine=pow(max(0.,dot(wn,normalize(moonDir+viewDir/d))),39.);
        float moss=smoothstep(.51,.8,n.y*.38+fissure.x*.87+streak*.24);
        vec3 col=swatch*mix(vec3(1.),vec3(.47,.75,.37),moss);
        col*=tint*3.8+.17;
        col*=.15+.96*fissure.y+.74*streak;
        col*=mix(.63,1.,joint)*mix(.72,1.,max(crack,fissure.x));
        col*=vec3(.092,.157,.215)+max(.02,.31+.68*l+.41*wn.y)*vec3(.38,.58,.84);
        col+=shine*vec3(.023,.064,.089)*(1.-moss);
        float ripples=.8+.2*cos(clock*2.91+p.z*4.1+fissure.y*4.8+sin(p.y*2.2+clock*2.49));
        col=mix(col,col*vec3(.69,.73,.84)+vec3(.007,.021,.032)*ripples,damp*fault.y*1.42);
        col+=vec3(.11,.036,.009)*spill;
        // Modulate the mist on a broad world-space layer. Preserve fissures
        // under the veil even low on the wall where the old air term clipped.
        float shadow=gorgeShadow(d);
        float fall=1.-smoothstep(-33.,-6.,p.y);
        float depth=air(d);
        float fog=clamp(depth+.54*fall,.0,.94);
        vec2 airUV=w.xz*vec2(1.79,1.43)+w.y*vec2(1.17,3.6);
        vec2 eddy=rand4(airUV+clock*vec2(.18,.041)).xy;
        float cloudLight=.54+.29*fall+.36*eddy.x+.19*eddy.y;
        vec3 hazeTint=gorgeMist(shadow)*mix(1.,cloudLight,shadow);
        fog=mix(fog,min(.91,depth*.87+.34*fall),shadow);
        col=mix(col,hazeTint,fog);
        gl_FragColor=vec4(col,1.);
        ${finish}
      }`
  })
}
function canopyMaterial(mats){
  return new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,
    uniforms:{...mats.frame,field:{value:field(mats)}},
    vertexShader:`
      uniform float clock;
      attribute vec4 detail;
      attribute float hearth;
      varying vec3 tone;
      varying vec2 st;
      varying float dist,phase,spill;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float sinA=sin(detail.w),cosA=cos(detail.w);
        vec2 b=(uv-.5)*detail.xy;
        b.x+=uv.y*.044*sin(clock*1.7+position.z*1.04+position.x*.42);
        mv.xy+=vec2(cosA*b.x-sinA*b.y,sinA*b.x+cosA*b.y);
        gl_Position=projectionMatrix*mv;
        tone=color;
        st=uv-.5;
        phase=detail.z;
        spill=hearth;
        dist=length(mv.xyz);
      }`,
    fragmentShader:`
      ${common}
      varying vec3 tone;
      varying vec2 st;
      varying float dist, phase, spill;
      void main(){
        vec2 h=vec2(st.x,st.y-.08*cos(st.x*6.28318));
        float d=length(h)*2.;
        if(d>1.12)discard;
        vec2 coarse=cloud(vec2(phase)*vec2(39.43,12.15)+st*vec2(11.,5.2));
        vec2 fine=rand4(st*vec2(42.,13.)+phase).xz;
        if(d>.67+(coarse.x-.35)*.98+(fine.x-.5)*.35)discard;
        float l=.22+smoothstep(-.44,.46,h.y)*.82+1.23*(fine.y-.42)+1.11*(coarse.y-.5);
        vec3 light=mix(vec3(.043,.096,.187),vec3(.39,.65,.778),l*.94);
        vec3 lit=tone*max(light,vec3(.017));
        lit+=vec3(.197,.048,.008)*spill*mix(.36,1.,coarse.y);
        if(tone.r>.29){
          float petal=smoothstep(.49,.87,fine.x*.7+coarse.x*.3);
          lit=mix(lit*vec3(.73,.49,.64),lit*vec3(1.51,1.14,1.25),petal);
        }
        gl_FragColor=vec4(mix(lit,gorgeMist(gorgeShadow(dist)),air(dist)),1.);
        ${finish}
      }`
  })
}
function shaped(x){
  return Math.sign(x)*Math.pow(Math.abs(x),.777)
}
export function mountains(mats,b,rand,s,group){
  const pos=[],colors=[],indices=[],seams=[],terraces=[]
  const patches=[],extra=[],patchColor=[],tex=[],faces=[]
  // The finest twigs subtend little more than a pixel across the ravine.
  // Two tapered planes retain their silhouette as the chase camera turns.
  function twig(a,d,r,t,color){
    const x=[r,0,0],X=[t,0,0],horizontal=Math.abs(d[2]-a[2])>Math.abs(d[1]-a[1])
    const v=horizontal?[0,r,0]:[0,0,r],V=horizontal?[0,t,0]:[0,0,t]
    const minus=(a,p)=>[a[0]-p[0],a[1]-p[1],a[2]-p[2]]
    b.quad('dark',color,add(a,x),add(d,X),minus(d,X),minus(a,x))
    b.quad('dark',color,add(a,v),add(d,V),minus(d,V),minus(a,v))
  }
  function bush(x,y,v,w,h,angle=.0,tint=0x354933){
    if(v<-.92||v>s.l+.92||x<14.8)return
    const base=patches.length/3
    const value=rgb(tint),phase=rand()*15
    for(let k=0;k<4;k++){
      patches.push(x,y,-v)
      extra.push(w,h,phase,angle)
      patchColor.push(...value)
    }
    tex.push(0,0,1,0,1,1,0,1)
    faces.push(base,base+1,base+2,base,base+2,base+3)
  }
  function pine(x,y,v,h=3,lean=.66,blossom=false){
    if(v<.78||v>s.l-.78||x<15.58+h*.47)return
    const left=rand()<.5?-1:1
    const bark=0x332925,leaves=blossom?colMix(0xb13f58,0xffcbbf,rand()*.44+.37):colMix(0x163735,0x4d6334,rand()*.66)
    let base=[x+.22,y-.58,v],prev=base
    for(let sign of [-1,1]){
      twig([x+.42,y-.49,v+sign*.53],[x-.1,y+.36,v],h*.058,h*.03,bark)
    }
    for(let k=1;k<=5;k++){
      const f=k/5
      const end=[Math.max(14.8,x-h*(lean*f*.48+.096*Math.sin(f*5))),y+h*f,v+left*h*.07*Math.sin(f*6)]
      b.rod('dark',bark,prev,end,h*(.046-.037*f),5,h*(.039-.035*f),false)
      if(k>=2){
        let sign=k%2===1?-left:left,width=h*(.73-.32*f)
        let bend=add(end,[-width*.11,.08*h,sign*.22*width])
        let tip=add(bend,[-width*.19,.116*h,.54*sign*width])
        if(tip[2]>s.l+1||tip[2]<-1)tip[2]=bend[2]
        twig(end,bend,.022*h,.016*h,bark)
        twig(bend,tip,.016*h,.006*h,bark)
        for(let j=0;j<4;j++){
          const a=rand()*TAU
          bush(tip[0]+Math.cos(a)*h*.119,tip[1]+h*.066*rand(),tip[2]+Math.sin(a)*h*.142,width*(.6+.46*rand()),h*((blossom?.22:.13)+.078*rand()),(rand()-.5)*.46,shade(leaves,.63+.78*rand()))
        }
      }
      prev=end
    }
    for(let i=0;i<5;i++)bush(prev[0]+rand()*.44,prev[1]+rand()*.25,prev[2]+(rand()-.5)*h*.32,.52*h,.18*h,(rand()-.5)*.53,leaves)
  }
  function vine(x,y,v,len){
    if(x<14.98||v<0||v>s.l)return
    let prev=[x,y+.1,v]
    const length=5+Math.floor(len)
    for(let i=0;i<length;i++){
      const t=i/length
      let q=[x-.21*Math.sin(1+t*4),y-len*t,v+.1*Math.sin(t*7.88)]
      twig(prev,q,.014,.008,0x393d1d)
      prev=q
      bush(q[0],q[1],q[2],.67-.38*t,.51-t*.32,.12,0x455f2b)
    }
  }
  function crown(x,y,v,r,color=0x536430,n=9){
    for(let i=0;i<n;i++){
      const a=rand()*TAU,rad=r*Math.sqrt(rand())
      bush(x+Math.cos(a)*rad,y+.19*rand(),v+Math.sin(a)*rad,.94+r*rand(),.41+r*.47*rand(),(rand()-.5)*.78,shade(color,.45+.75*rand()))
    }
  }
  // Each buttress keeps correlated flutes all the way down its face. Broken
  // limestone follows a few horizontal bedding seams across adjacent columns.
  function spire(x,v,r,w,foot,top,taper=.64,brush=1,planted=true){
    const i0=pos.length/3
    const sides=Math.max(7,Math.ceil(Math.min(18,6+Math.max(r,w)*1.33)))
    const rows=Math.max(3,Math.ceil(Math.min(16,(top-foot)/3.85)))
    const rot=.13+rand()*.7
    const flute=Array.from({length:sides},()=>rand()*.223-.112)
    const lx=(rand()-.5)*r*.25,lz=(rand()-.5)*w*.28
    const col=colMix(0x626164,0x383f4a,.33+.63*rand())
    const cap=shade(col,1.26)
    let rim=[]
    for(let i=0;i<=rows+1;i++){
      let mixH=i===rows+1?1:i===rows?.974:(i?clamp((i+rand()*.41-.18)/rows):0)
      if(mixH<.95&&top-foot>24)mixH=1-(1-mixH)**1.33
      let y=mix(foot,top,mixH)
      let rad=(1+Math.cos(y*1.17)*.046)*mix(1,taper,mixH)
      const cornice=i===rows+1
      if(cornice)rad*=.65
      const color=shade(cornice?cap:col,.67+.39*rand())
      for(let j=0;j<sides;j++){
        let k=j/sides*TAU+rot
        let a=rad*(1+flute[j]+(rand()-.5)*.196)
        let px=x+lx*mixH+r*a*shaped(Math.cos(k))
        let pz=v+lz*mixH+w*a*shaped(Math.sin(k))
        let py=y+(rand()-.47)*(cornice?.27:Math.min((top-foot)/rows,.86))+.135*Math.cos(1.15*pz)
        px=Math.max(14.73+.14*Math.cos(k*4),px)
        pz=clamp(pz,-2.8,s.l+2.82)
        pos.push(px,py,-pz)
        colors.push(...shade(color,.811+.19*rand()+flute[j]*1.14))
        if(i){
          const a0=i0+(i-1)*sides+j,b0=i0+(i-1)*sides+(j+1)%sides
          indices.push(a0,b0,a0+sides,b0,b0+sides,a0+sides)
        }
        if(i===rows)rim.push([px,py,pz])
        if(!cornice&&i<rows&&brush&&top-foot>25&&Math.cos(k)<-.78&&py>-17&&py<15&&
           px>17.03&&px<25.37&&pz>1.4&&pz<s.l-1.4)seams.push([px,py,pz])
        if(cornice&&j>1)indices.push(i0+i*sides,i0+i*sides+j-1,i0+i*sides+j)
      }
    }
    if(brush){
      for(let pt of rim){
        if(rand()>.42*brush||pt[0]>x+.4)continue
        crown(pt[0],pt[1]+.12,pt[2],.49+.32*rand(),0x42572d,5)
        if(rand()<.133*brush)vine(...pt,1.6+rand()*3.77)
      }
      crown(x+lx,top,v+lz,Math.min(w,r)*taper,0x3b572c,Math.ceil(r*brush*4))
      if(planted&&rand()<.75*brush)pine(x+lx-.24*r,top-.22,v+lz,1.54+rand()*2.41)
    }
  }
  // Place short shelves on exposed vertices of the actual face. The broken
  // footing, moss and hanging vines share an anchor even on tilted pinnacles.
  function ledge(x,y,v,w,h){
    const first=pos.length/3,n=8,rot=.22*rand()
    const tint=colMix(0x545967,0x464b4e,rand())
    const ridge=Array.from({length:n},()=>.83+.29*rand())
    const step=1.35+.42*rand()
    for(let i=0;i<4;i++){
      const rad=[.52,.84,1,.72][i]
      const level=[-1,-.55,-.07,.04][i]*h
      for(let j=0;j<n;j++){
        const a=rot+TAU*j/n,r=rad*ridge[j]
        const xx=x+Math.cos(a)*r*step+(.87-i*.26)
        const zz=v+Math.sin(a)*r*w
        pos.push(xx,y+level+.13*Math.cos(j*2.4)+rand()*.18,-zz)
        colors.push(...shade(tint,(.51+rand()*.47)*(.69+i*.19)))
        if(i){
          const q=first+(i-1)*n+j,t=first+(i-1)*n+(j+1)%n
          indices.push(q,t,q+n,t,t+n,q+n)
        }
        if(i===3&&j>1)indices.push(first+i*n,first+i*n+j-1,first+i*n+j)
      }
    }
    crown(x-.37,y+.19,v,Math.min(1.02,w*.69),0x40562f,7)
    if(rand()<.69)vine(x-.96,y+.02,v-.18*w,rand()*2.88+1.14)
  }
  function reserve(x,y,v,w,l,levels){
    terraces.push({x,y,v,w:w*.5+1.91,l:l*.5+1.56,high:y+3.06*levels+1.84})
  }
  function finishGround(fallV,fallWidth,lip){
    const used=[]
    for(let [x,y,v] of seams.sort((a,b)=>a[0]-b[0])){
      if(used.length>15)break
      if(Math.abs(v-fallV)<fallWidth*.5+1.61||used.some(([u,w])=>(u-y)**2+(w-v)**2<12.4))continue
      if(v>fallV&&y>-7.25)continue
      if(terraces.some(t=>Math.abs(t.v-v)<t.l&&Math.abs(t.x-x)<t.w&&y>t.y-2.18&&y<t.high))continue
      used.push([y,v])
      ledge(x,y,v,.88+rand()*1.43,1.37+rand()*2.08)
      if(rand()<.4)pine(x+.14,y,v,1.34+rand()*1.29,.83)
    }
    const rock=new T.BufferGeometry()
    const wet=new Float32Array(pos.length/3)
    for(let i=0;i<wet.length;i++){
      const x=pos[i*3],y=pos[i*3+1],v=-pos[i*3+2]
      wet[i]=clamp((fallWidth*.5+5.1-Math.abs(v-fallV))*.25)*clamp((lip+1.18-y)*.63)*clamp((27-x)*.16)
    }
    rock.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    rock.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    rock.setAttribute('wet',new T.BufferAttribute(wet,1))
    rock.setAttribute('hearth',new T.BufferAttribute(b.bake({pos}),1))
    rock.setIndex(indices)
    rock.computeVertexNormals()
    const stone=new T.Mesh(rock,share(mats,exposedRock))
    stone.name='Fluted limestone'
    group.add(stone)
    const leaves=new T.BufferGeometry()
    leaves.setAttribute('position',new T.Float32BufferAttribute(patches,3))
    leaves.setAttribute('detail',new T.Float32BufferAttribute(extra,4))
    leaves.setAttribute('color',new T.Float32BufferAttribute(patchColor,3))
    leaves.setAttribute('hearth',new T.BufferAttribute(b.bake({pos:patches}),1))
    leaves.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
    leaves.setIndex(faces)
    leaves.computeBoundingSphere()
    leaves.boundingSphere.radius+=4
    const canopy=new T.Mesh(leaves,share(mats,canopyMaterial))
    canopy.name='Pines and ivy'
    group.add(canopy)
  }
  return {spire,pine,vine,crown,ledge,reserve,finishGround}
}
