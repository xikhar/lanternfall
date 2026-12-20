import * as T from 'three'
import {seed,TAU} from './route.js'

// A tiny wrapped field supplies continuous, independent currents on all
// three axes. Share the same 128 KiB volume across the four courts and bell.
let currents
function field(){
  if(currents)return currents
  const n=32,random=seed(83413),data=new Uint8Array(n*n*n*4)
  for(let i=0;i<data.length;i++)data[i]=random()*256
  const map=currents=new T.Data3DTexture(data,n,n,n)
  map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

const vertexShader=`
  attribute float flex;
  uniform float clock,haze;
  varying vec3 offset,ray;
  varying float phase,fade,particle;
  varying vec2 spark;
  void main(){
    vec3 origin=(modelMatrix*vec4(color,1.)).xyz;
    vec4 world=modelMatrix*vec4(position,1.);
    phase=fract(dot(origin,vec3(.371,.817,.153)));
    spark=uv;
    float coverage=1.;
    particle=step(.5,uv.y);
    if(particle>.5){
      float t=fract(clock*(.451+.346*flex)+phase+flex*16.17);
      float a=flex*23.184+phase*4.19+clock*.937+t*4.7;
      float lift=t*(1.36+1.12*flex);
      float radius=.246+.18*flex;
      vec2 spin=vec2(cos(a),sin(a));
      world.xyz=origin;
      world.xz+=spin*radius+vec2(.21,.13)*lift;
      world.y+=lift;
      coverage=smoothstep(.08,.28,t)*(1.-smoothstep(.61,1.,t));
      spark.y-=2.;
      vec4 view=viewMatrix*world;
      view.x+=spark.x*(.006+.006*flex)+.009*spark.y*sin(a);
      view.y+=spark.y*(.017+.021*flex);
      gl_Position=projectionMatrix*view;
    }else{
      gl_Position=projectionMatrix*viewMatrix*world;
    }
    offset=(world.xyz-origin)/max(.01,uv.x);
    ray=world.xyz-cameraPosition;
    fade=coverage*exp(-max(length(ray)-10.,0.)*haze);
  }`

const fragmentShader=`
  uniform highp sampler3D currentField;
  uniform float clock,flame,level;
  varying vec3 offset,ray;
  varying float phase,fade,particle;
  varying vec2 spark;
  void main(){
    vec4 color;
    if(particle>.5){
      float grain=1.-smoothstep(.0,1.,dot(spark,spark));
      color=vec4(2.6,.842,.109,grain*fade);
    }else{
      // Intersect the ray with the far side of the bowl's column. Only
      // sample inside the faceted hull, regardless of camera direction.
      vec3 dir=normalize(ray);
      float a=max(.0001,dot(dir.xz,dir.xz));
      float b=dot(offset.xz,dir.xz);
      float c=dot(offset.xz,offset.xz)-.292;
      float exitWall=(-b+sqrt(max(.0,b*b-a*c)))/a;
      float exitEnd=dir.y<0.?offset.y:1.461-offset.y;
      float span=max(.0,min(exitWall,exitEnd/max(.0001,abs(dir.y))));
      bool nearFlame=level>.5&&dot(ray,ray)<361.;
      int count=nearFlame?9:5;
      float stepLen=span/float(count);
      vec3 p=offset+dir*(stepLen*.5);
      vec3 advance=dir*stepLen;
      vec4 light=vec4(0.);
      float time=clock+phase*21.37;
      float sway=sin(time*2.3)*.042+sin(time*4.9)*.029;
      float rise=.043*sin(5.81*time)+.021*sin(12.2*time);
      vec3 translation=vec3(phase*8.,-4.69*time,phase*22.);
      vec2 side=vec2(cos(phase*6.283),sin(phase*6.283));
      for(int i=0;i<9;i++){
        if(i>=count||light.a>.986)break;
        // Broad billows rise more slowly than the tongues they carry.
        // Bend the fine flow into each curl before testing its density.
        float h=p.y;
        vec4 flow=texture(currentField,(p*vec3(4.3,3.33,4.3)+translation)/32.)-.5;
        vec3 fineCoord=p*vec3(16.9,6.41,16.9)+translation*2.14+flow.xyz*.94;
        vec4 grain=texture(currentField,fineCoord/32.)-.5;
        float detail=nearFlame?texture(currentField,(fineCoord*2.19+grain.xyz*1.36)/32.).x-.5:.0;
        vec2 axis=p.xz-vec2(.038+sway,.041-sway)*h;
        axis+=flow.xy*(.172+.246*h)+grain.xy*(.071+.061*h);
        float radius=.292-.178*h-.049*h*h+rise*h;
        float tongue=radius-length(axis)+.212*flow.z+.254*grain.w;
        // Two smaller tongues separate, curl back in, then lift away.
        vec2 fork=side*(.274-.094*h)+.078*flow.zw;
        float root=min(length(axis-fork),length(axis+fork));
        float lick=.128-.178*h-root+.213*flow.w+.132*grain.z;
        float skin=max(tongue,lick)+.133*detail;
        float fill=smoothstep(-.028,.064,skin)*smoothstep(.029,.194,h);
        fill*=1.-smoothstep(1.097,1.427,h);
        float heat=smoothstep(-.039,.132,skin+.064*flow.w);
        float core=smoothstep(-.015,.152,skin+.093*grain.z);
        vec3 tint=mix(vec3(1.52,.197,.036),vec3(1.67,.72,.164),heat);
        tint=mix(tint,vec3(2.01,1.32,.611),core);
        float alpha=1.-exp2(-stepLen*fill*10.97);
        light+=(1.-light.a)*vec4(tint,1.)*alpha;
        p+=advance;
      }
      color=vec4(light.rgb/max(.001,light.a),light.a*fade);
    }
    gl_FragColor=color*vec4(vec3(.547+.185*flame),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

// Batch writes architectural coordinates as (x,y,-v). Store each hearth's
// local origin in its colour channel to render every bowl in a single draw.
function origin(b,h){
  const [x,y,v]=b.to([0,h,0])
  return [x,y,-v]
}
export function fireBowl(b){
  b.mats.flame??=new T.ShaderMaterial({
    uniforms:{...b.mats.frame,currentField:{value:field()}},
    transparent:true,vertexColors:true,depthWrite:false,
    vertexShader,fragmentShader
  })
  const center=origin(b,1.441)
  const uv=[0,0,b.factor,0]
  const base=[0,1.441,0],top=[0,2.902,0]
  const n=12
  for(let i=0;i<n;i++){
    const a=TAU*i/n,d=TAU*(i+1)/n
    const x=.538*Math.cos(a),z=.538*Math.sin(a)
    const y=.538*Math.cos(d),w=.538*Math.sin(d)
    const l=[x,base[1],z],r=[y,base[1],w]
    const u=[x,top[1],z],v=[y,top[1],w]
    b.quad('flame',center,l,r,v,u,uv)
    b.quad('flame',center,top,u,v,top,uv)
    b.quad('flame',center,base,r,l,base,uv)
  }
  const coal=origin(b,1.49)
  for(let i=0;i<17;i++){
    const phase=(i+.31)/17
    b.quad('flame',coal,[-.01,1.47,0],[.01,1.47,0],[.01,1.51,0],[-.01,1.51,0],
      [2,2,-1,1],[phase,phase,phase,phase])
  }
  b.glow(0,2.035,0,3.46,0xff781a,.183)
  b.glow(0,1.931,0,1.64,0xffa02c,.143)
}
