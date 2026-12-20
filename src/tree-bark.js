import * as T from 'three'
import {add, sub, mul, cross, unit, len, blend, dot} from './batch.js'
import {mix, clamp, TAU} from './route.js'

const cache=new Map()
const loading=[]
export function plantMap(file,color=true,repeat=true){
  if(cache.has(file))return cache.get(file)
  let tex
  if(typeof document==='undefined')tex=new T.Texture()
  else loading.push(new Promise((resolve,reject)=>{
    tex=new T.TextureLoader().load('textures/'+file+'.webp',resolve,undefined,reject)
  }))
  tex.name=file
  if(repeat)tex.wrapS=tex.wrapT=T.RepeatWrapping
  if(color)tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  cache.set(file,tex)
  return tex
}

export function preloadGarden(){
  plantMap('sakura-bark')
  plantMap('sakura-relief',false)
  plantMap('sakura-sprigs',true,false)
  return Promise.all(loading)
}

// The same wind field displaces the outer twigs and the bases of their flowers.
export const orchardWind=`
  vec3 orchardWind(vec3 p,float h){
    float phase=dot(p.xz,vec2(.512,.293))+clock*.987;
    float gust=sin(phase)+.39*sin(phase*1.71+p.y*.36);
    float bend=.076*smoothstep(2.5,8.1,h);
    return vec3(gust,.29*sin(1.71*phase),.52*cos(phase+.27*p.y))*bend;
  }
`

export function barkMaterial(mats){
  return new T.ShaderMaterial({
    name:'Sakura bark',vertexColors:true,
    uniforms:{...mats.frame,barkMap:{value:plantMap('sakura-bark')},reliefMap:{value:plantMap('sakura-relief',false)}},
    vertexShader:`
      attribute float hearth;
      uniform float clock;
      varying vec3 N,W,tint;
      varying vec2 st;
      varying float ember;
      ${orchardWind}
      void main(){
        N=mat3(modelMatrix)*normal;
        W=(modelMatrix*vec4(position,1.)).xyz;
        W+=orchardWind(W,position.y);
        tint=color;
        st=uv;
        ember=hearth;
        gl_Position=projectionMatrix*viewMatrix*vec4(W,1.);
      }`,
    fragmentShader:`
      uniform sampler2D barkMap,reliefMap;
      uniform vec3 moonDir,mist;
      uniform float sun,haze,flame;
      varying vec3 N,W,tint;
      varying vec2 st;
      varying float ember;
      void main(){
        vec3 n=normalize(N);
        vec3 dX=dFdx(W),dY=dFdy(W);
        vec2 uX=dFdx(st),uY=dFdy(st);
        vec3 tangent=dX*uY.y-dY*uX.y;
        tangent-=n*dot(tangent,n);
        tangent*=inversesqrt(max(dot(tangent,tangent),1.e-13));
        vec3 bitangent=cross(n,tangent);
        vec3 surface=texture2D(barkMap,st).rgb;
        vec3 sampleN=texture2D(reliefMap,st).rgb;
        vec2 slope=sampleN.xy*2.-1.;
        n=normalize(n+.86*(tangent*slope.x+bitangent*slope.y));
        vec3 eye=cameraPosition-W;
        float dist=length(eye);
        vec3 V=eye/max(.001,dist);
        float light=clamp(.18+.82*dot(moonDir,n),0.,1.);
        float sky=.5+.5*n.y;
        vec3 ambient=mix(vec3(.073,.041,.036),vec3(.223,.166,.173),sky);
        vec3 moon=vec3(.43,.466,.54)*sun;
        vec3 local=flame*vec3(1.02,.397,.121)*ember;
        vec3 lit=surface*tint*(ambient+moon*light+local);
        float rough=clamp(sampleN.b,.32,.98);
        float grazing=pow(1.-clamp(dot(n,V),0.,1.),3.);
        float spec=pow(max(0.,dot(n,normalize(moonDir+V))),mix(53.,11.,rough));
        lit+=moon*light*(1.-rough)*(.046*spec+.018*grazing);
        lit+=vec3(.046,.037,.029)*grazing*smoothstep(-.24,.82,n.y);
        float fog=1.-exp(-max(dist-13.,0.)*haze);
        gl_FragColor=vec4(mix(lit,mist,fog),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

// Ease each branch collar into the nearest part of the trunk. There are
// thousands of vertices to test, so cache segment lengths per tree.
function collarNormal(point,normal,parent,width,t){
  if(!parent.segments){
    parent.segments=parent.points.slice(1).map((p,i)=>{
      const a=parent.points[i],d=sub(p,a)
      return {a,d,inv:1/Math.max(.00001,dot(d,d)),r:parent.radii[i],r1:parent.radii[i+1]}
    })
  }
  let nearest=Infinity,rx,ry,rz
  for(const {a,d,inv,r,r1} of parent.segments){
    const x=point[0]-a[0],y=point[1]-a[1],z=point[2]-a[2]
    const h=clamp((x*d[0]+y*d[1]+z*d[2])*inv)
    const u=x-h*d[0],v=y-h*d[1],w=z-h*d[2]
    const dist=Math.sqrt(u*u+v*v+w*w)-mix(r,r1,h)
    if(dist<nearest){nearest=dist;rx=u;ry=v;rz=w}
  }
  const weight=clamp(1-nearest/(width*1.2))*clamp(2.1-5*t)
  return unit(blend(normal,unit([rx,ry,rz]),.84*weight))
}

// Parallel transport a cambium ring along a tapered path. Share indexed vertices
// across strips, duplicating just the UV seam. Use the same batch for lamp spill,
// reflections and the reduced skyline index seen across the gorge.
export function limb(b,path,widths,n,tint,rand,samples=1,parent=null){
  const group=b.group('bark')
  if(samples>1){
    const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)))
    const count=widths.length-1
    path=curve.getPoints(samples*count).map(v=>v.toArray())
    widths=path.map((p,i)=>{
      const j=Math.min(count-1,Math.floor(i/samples))
      return mix(widths[j],widths[j+1],i/samples-j)
    })
  }
  const points=path.map(p=>{const [x,y,v]=b.to(p);return [x,y,-v]})
  const radii=widths.map(r=>r*b.factor)
  const phase=rand()*TAU, second=rand()*TAU, oval=.81+.16*rand()
  const turns=Math.max(1,Math.round(TAU*radii[0]/1.8))
  const uOffset=rand(), grooves=n>=10?.117:.049
  const grain=1/Math.max(.48,Math.min(1.62,7.6*radii[0]))
  let first=-1,U,v=rand()
  for(let i=0;i<points.length;i++){
    const prev=Math.max(i-1,0),next=Math.min(i+1,points.length-1)
    const center=points[i],axis=sub(points[next],points[prev])
    const tdir=unit(axis),t=i/(points.length-1)
    if(!U)U=cross(tdir,Math.abs(tdir[1])>.86?[0,0,1]:[0,1,0])
    const V=unit(cross(tdir,U))
    U=cross(V,tdir)
    const taper=clamp((radii[prev]-radii[next])/Math.max(len(axis),.025),-.45,.58)
    const start=group.pos.length/3
    if(i)v+=len(sub(center,points[i-1]))*grain
    const join=.68+.32*clamp(5.6*t)
    const exposure=(.71+.29*clamp(center[1]*.74))*join
    for(let j=0;j<=n;j++){
      const a=(j%n)/n*TAU
      const wave=4*a+phase+t*.91,crease=7*a+second-t*1.37
      const r=radii[i]*(1+grooves*(Math.sin(wave)+.42*Math.cos(crease)))
      const ca=Math.cos(a),sa=Math.sin(a)
      const point=add(center,add(mul(U,ca*r),mul(V,sa*r*oval)))
      const slope=grooves*(1.92*Math.cos(wave)-1.37*Math.sin(crease))
      let normal=unit(add(add(mul(U,ca+sa*slope),mul(V,sa/oval-ca*slope)),mul(tdir,taper)))
      if(parent&&t<.42)normal=collarNormal(point,normal,parent,radii[0],t)
      const light=exposure*(1+grooves*(Math.sin(wave)+.45*Math.cos(crease)))
      group.pos.push(...point);group.norm.push(...normal)
      group.col.push(tint[0]*light,tint[1]*light,tint[2]*light)
      group.uv.push(uOffset+turns*j/n,v);group.bend.push(0)
      if(first>=0&&j<n){
        const a=first+j,c=start+j
        group.index.push(a,a+1,c,c,a+1,c+1)
      }
    }
    first=start
  }
  return {points,radii}
}
