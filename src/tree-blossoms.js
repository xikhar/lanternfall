import * as T from 'three'
import {orchardWind,plantMap} from './tree-bark.js'

// Accumulate the area of the surrounding sprays in a sparse light grid.
// Shade each cluster by the density just above its centre. This gives the
// interior of the crown cool, coherent shadow without more runtime samples.
function canopyShade(centers,u,v,hues){
  const cells=new Map(),points=[]
  function sample(x,y,z,area){
    const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z)
    x-=X;y-=Y;z-=Z
    let sum=0
    for(let i=0;i<8;++i){
      const key=(X+(i&1))*65536+(Y+((i>>1)&1))*256+Z+(i>>2)
      const w=(i&1?x:1-x)*(i&2?y:1-y)*(i&4?z:1-z)
      const d=cells.get(key)||0
      if(area)cells.set(key,d+w*area)
      else sum+=d*w
    }
    return sum
  }
  for(let i=0;i<centers.length;i+=3){
    const x=1.25*(centers[i]+u[i]*.60+v[i]*.27)
    const y=1.25*(centers[i+1]+u[i+1]*.60+v[i+1]*.27)
    const z=1.25*(centers[i+2]+u[i+2]*.60+v[i+2]*.27)
    sample(x,y,z,u[i]**2+u[i+1]**2+u[i+2]**2)
    points.push(x,y,z)
  }
  for(let i=0;i<points.length;i+=3){
    const count=sample(points[i],points[i+1]+.43,points[i+2],0)
    const light=Math.exp(-.215*count)
    hues[i]*=.39+.64*light
    hues[i+1]*=.47+.55*light
    hues[i+2]*=.65+.40*light
  }
}

// Each curved strip contains a flowering branchlet, including the
// connections to its buds. The stem is pegged to the solid twig in world
// space. A second, faster gust affects only the loose end.
export function blossoms(mats,centers,u,v,hues){
  canopyShade(centers,u,v,hues)
  const g=new T.InstancedBufferGeometry()
  const xyz=[],indices=[]
  for(let i=0;i<=3;i++){
    const t=i/3,bend=t*(1-t)
    xyz.push(t,0,bend,t,1,bend)
    if(i)indices.push(2*i-2,2*i,2*i+1,2*i-2,2*i+1,2*i-1)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setIndex(indices)
  g.instanceCount=centers.length/3
  for(const [key,values] of [['pivot',centers],['leafU',u],['leafV',v],['pigment',hues]]){
    g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),3))
  }
  g.boundingBox=new T.Box3().setFromArray(centers).expandByScalar(1.42)
  g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
  const material=new T.ShaderMaterial({
    name:'Mountain cherry',side:T.DoubleSide,alphaToCoverage:true,
    uniforms:{...mats.frame,sprigs:{value:plantMap('sakura-sprigs',true,false)}},
    vertexShader:`
      uniform float clock,haze,sun,flame;
      uniform vec3 moonDir;
      attribute vec3 pivot,leafU,leafV,pigment;
      varying vec2 st;
      varying vec3 col;
      varying float fog;
      ${orchardWind}
      void main(){
        float key=fract(dot(pivot,vec3(.789,2.079,1.318)));
        vec2 cell=vec2(step(.5,fract(2.*key)),step(.5,key));
        float rootY=mix(mix(.106,.120,cell.x),mix(.392,.226,cell.x),cell.y);
        st=.5*(position.xy+vec2(cell.x,1.-cell.y));
        vec3 n=normalize(cross(leafU,leafV));
        float curl=.20*sin(27.*key);
        vec3 p=pivot+leafU*(position.x-.03)+leafV*(position.y-rootY);
        p+=n*length(leafU)*position.z*curl;
        vec3 w=(modelMatrix*vec4(p,1.)).xyz;
        w+=orchardWind(w,p.y);
        w+=mat3(modelMatrix)*leafV*position.x*position.x*.057*sin(clock*2.2+key*23.+p.z*.77);
        vec3 normal=mat3(modelMatrix)*n;
        vec3 eye=cameraPosition-w;
        float dist=length(eye);
        float sky=smoothstep(2.45,7.8,p.y);
        float incidence=.34+.66*abs(dot(normal,moonDir));
        float scatter=pow(max(0.,-dot(eye/max(.001,dist),moonDir)),4.);
        vec3 moon=vec3(.278,.348,.472)*incidence+vec3(.221,.152,.187)*scatter;
        vec3 ambient=vec3(.147,.157,.235)+vec3(.064,.091,.142)*sky;
        vec3 lamp=vec3(.193,.072,.016)*(1.-smoothstep(2.65,5.6,p.y));
        col=pigment*(ambient+sun*moon+flame*lamp)*(.818+.273*position.x);
        fog=1.-exp(-max(dist-8.,0.)*haze);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`
      uniform sampler2D sprigs;
      varying vec2 st;
      varying vec3 col;
      varying float fog;
      uniform vec3 mist;
      void main(){
        // The atlas is premultiplied in linear light before building mipmaps.
        // A modest positive mip bias softens the out-of-focus outer petals.
        vec4 petal=texture2D(sprigs,st,1.28);
        float coverage=smoothstep(.054,.924,petal.a);
        if(coverage<.112)discard;
        vec3 albedo=petal.rgb/max(.34,petal.a);
        vec3 color=albedo*col;
        gl_FragColor=vec4(mix(color,mist,fog),coverage);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(g,material)
  mesh.name='Wind in the blossom canopy'
  return mesh
}
