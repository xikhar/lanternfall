import {buildPlaster} from './plaster.js'
import * as T from 'three'
import {castGLSL,castUniforms,pressureGLSL} from './shadow.js'
const shaderOutput=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
function haloMaterial(frame){
  return new T.ShaderMaterial({
    uniforms:frame,vertexColors:true,depthWrite:false,depthTest:true,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`attribute float diameter;
      uniform float resolutionY, clock, haloGain;
      varying vec3 tint;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float d=-mv.z;
        mv.xyz*=max(.1,1.-diameter*.132/max(.05,d));
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(diameter*resolutionY*.5*projectionMatrix[1][1]/max(.1,d),1.,510.);
        tint=color*haloGain*clamp((176.-d)/135.,.24,1.)*(.94+.06*sin(clock*2.1+position.x*7.+position.z*3.));
      }`,
    fragmentShader:`varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float d=dot(p,p);
        float alpha=(1.-smoothstep(.0,1.,d))*(.26*exp(-4.8*d)+.35*exp(-18.*d));
        gl_FragColor=vec4(tint,alpha);
        ${shaderOutput}
      }`
  })
}
const envVertex=`
  attribute float hearth, flex;
  uniform float clock;
  varying vec3 c,N,W,rest;
  varying float fire;
  varying vec2 tex;
  void main(){
    c=color;tex=uv;fire=hearth;rest=position;
    vec3 norm=mat3(modelMatrix)*normal;
    N=dot(norm,norm)>1.e-9?normalize(norm):vec3(0.,1.,0.);
    vec4 world=modelMatrix*vec4(position,1.);
    float phase=clock*1.83+world.z*.78+world.x*.51;
    world.y+=flex*(.49*sin(phase)+.36*sin(2.87*phase+world.x));
    world.x+=flex*.55*cos(phase*1.15);
    world.z+=flex*.73*sin(phase*.93+.51*world.y);
    W=world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }`
const envFragment=`
  ${castGLSL}
  ${pressureGLSL}
  uniform vec3 moonDir, mist, primary, secondary, beacon;
  uniform float clock, haze, power, specExp, size, relief, gloss, sun, flame;
  uniform sampler2D atlas, albedo;
  uniform vec3 reference;
  uniform float richness;
  varying vec3 c,N,W,rest;
  varying float fire;
  varying vec2 tex;
  float shadeFoot(vec3 feet){
    vec3 diff=W-feet;
    float u=diff.x*diff.x+diff.z*diff.z;
    return (1.-smoothstep(.22,1.6,abs(diff.y)))*(.55*exp(-7.*u)+.22*exp(-1.58*u));
  }
  void main(){
    vec3 V=cameraPosition-W;
    float dist=length(V);V=V/dist;
    // Cut away foreground ribs when the chase boom brushes an awning.
    if(dist<1.36){
      float coverage=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      if(coverage>smoothstep(.44,1.36,dist))discard;
    }
    float fog=1.-exp(-max(dist-10.,0.)*haze);
    vec3 col=c;
    #ifdef EMITTED
      col*=power*(.99+.04*cos(clock*4.+W.z));
      #ifdef VESSEL
        col*=vec3(.65,.411,.245);
      #endif
      fog*=.83;
    #else
      vec3 n=N*inversesqrt(max(dot(N,N),.00001))*(gl_FrontFacing?1.:-1.);
      vec2 st=tex*size;
      vec3 texel=texture2D(atlas,st).rgb;
      vec3 sampleCol=texture2D(albedo,st).rgb;
      vec3 variation=clamp(sampleCol/max(reference,vec3(.012)),vec3(.25),vec3(3.22));
      col*=clamp(mix(vec3(1.),variation,min(1.49,richness)),vec3(.163),vec3(2.68));
      float side=n.z>=0.?1.:-1.;
      float gain=-1./(side+n.z);
      float slope=n.x*n.y*gain;
      vec3 tangent=vec3(1.+side*n.x*n.x*gain,side*slope,-side*n.x);
      vec3 bitangent=vec3(slope,side+n.y*n.y*gain,-n.y);
      n+=((texel.g-.5)*tangent+(texel.b-.5)*bitangent)*relief;
      n*=inversesqrt(max(dot(n,n),.00001));
      float edge=1.-abs(dot(n,V));
      float L=max(0.,dot(n,moonDir));
      float sky=clamp(n.y*.42+.58,0.,1.);
      vec3 H=normalize(V+moonDir);
      float highlight=pow(max(0.,dot(n,H)),specExp);
      vec3 R=reflect(-V,n);
      float fres=pow(clamp(edge,0.,1.),3.);
      float reflected=(.004+.06*max(R.y,0.)+.065*fres);
      vec3 glint=vec3(.29,.76,1.)*gloss*(highlight*(.37+.31*fres)+reflected*.137);
      vec3 tint=vec3(.06,.093,.16)+vec3(.13,.215,.26)*sky;
      tint+=sun*L*vec3(.46,.69,.92);
      float local=fire*flame;
      float torch=1.-smoothstep(.1,4.7,length(W-beacon));
      local+=torch*torch*2.3;
      tint+=vec3(1.27,.48,.166)*local;
      col*=tint*power*max(.36,1.+(texel.r-.5)*.85);
      col+=glint+vec3(1.,.37,.098)*local*gloss*(.006+fres*.09);
      // SURFACE_LIGHTING
      float body=max(shadeFoot(primary),shadeFoot(secondary));
      float boot=body>.003&&n.y>.25?pressure(W):0.;
      col*=1.-min(.96,(.61*body+.96*boot)*shadowContact);
      col*=1.-castShade(W)*(.45+.55*abs(n.y));
      #ifdef ROOF
        float shadeSlope=1.-smoothstep(-.37,-.11,rest.x*ROOF);
        float sharp=.041+2.34*pow(max(0.,dot(n,normalize(vec3(-.73,.34,.81)))),12.);
        float roofSky=smoothstep(-5.,-.4,rest.x*ROOF);
        vec3 lit=vec3(.835,.968,.724)*mix(.45,1.,smoothstep(.25,.77,n.y));
        vec3 shadow=vec3(.51,.89,.76)*sharp*mix(1.,.62,roofSky);
        col*=mix(lit,shadow,shadeSlope);
      #endif
      #ifdef VESSEL
        float center=1.-smoothstep(1.55,2.73,abs(rest.x));
        float inside=smoothstep(4.,8.,-rest.z)*(1.-smoothstep(VESSEL-7.,VESSEL-3.,-rest.z));
        float floorP=1.-smoothstep(.09,.24,abs(rest.y));
        float high=smoothstep(.15,.95,n.y);
        float motif=.5+.5*cos(1.6*rest.z+.4*sin(rest.x*1.3+rest.z*.58));
        float coverage=inside*smoothstep(-.12,.03,rest.y);
        vec3 lane=vec3(1.09,.52,.26)*(.44+1.24*motif);
        vec3 front=vec3(.158,.055,.042);
        vec3 counter=vec3(.71,.34,.13);
        vec3 cover=mix(front,counter,high*(.65+.59*motif)*smoothstep(.05,.92,rest.y));
        cover=mix(cover,lane,center*floorP);
        vec3 sails=mix(vec3(.32,.138,.077),vec3(.45,.26,.155),smoothstep(.1,.33,c.b));
        cover=mix(cover,sails,smoothstep(2.69,2.99,rest.y));
        vec3 trim=c.r>.22&&rest.y<0.?vec3(2.15,2.,1.25):vec3(1.);
        if(-rest.z<6.&&rest.y<3.&&c.r>.23)trim=vec3(2.8,2.2,1.65);
        col*=mix(trim,cover,coverage);
      #endif
    #endif
    vec3 air=mist*(.66+.16*clamp((W.y+40.)/60.,0.,1.));
    fog*=.39+.61*smoothstep(13.,61.,dist);
    col=mix(col,air,clamp(fog,0.,1.));
    gl_FragColor=vec4(col,1.);
    ${shaderOutput}
  }`
export async function makeMaterials(){
  let frame={
    ...castUniforms(),
    hearths:{value:[new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0)]},
    haloGain:{value:1},courtSurface:{value:new T.Vector4(1,1,1,0)},courtLight:{value:new T.Vector3(1,1,1)},
    clock:{value:0},duel:{value:0},level:{value:2},resolutionY:{value:1080},moonDir:{value:new T.Vector3(.73,.85,-.81).normalize()},
    mist:{value:new T.Color(0x1a406c)},haze:{value:.0058},sun:{value:1},flame:{value:1},
    primary:{value:new T.Vector3()},secondary:{value:new T.Vector3(0,-500,0)},
    beacon:{value:new T.Vector3(0,-500,0)}
  }
  let textures={},maps={}
  const ref={cedar:[.1575,.0741,.0342],slate:[.1969,.2123,.2068],damask:[.2929,.0258,.0204],
    plaster:[.7237,.6298,.5044],fret:[1,1,1],celadon:[.0361,.1229,.093]}
  const loader=new T.TextureLoader()
  await Promise.all(Object.keys(ref).filter(n=>n!=='plaster').map(async name=>{
    const [slope,color]=await Promise.all(['-slope',''].map(ext=>loader.loadAsync('textures/'+name+ext+'.webp')))
    for(let tex of [slope,color]){
      tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8
    }
    color.colorSpace=T.SRGBColorSpace
    textures[name]=slope;maps[name]=color
  }))
  function mat(map,power,gloss,specExp,size,relief,richness=.72){
    return new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,defines:map?{}:{EMITTED:1},
      uniforms:{...frame,atlas:{value:textures[map]},albedo:{value:maps[map]},specExp:{value:specExp},power:{value:power},
        reference:{value:new T.Vector3(...(ref[map]||[1,1,1]))},richness:{value:richness},
        size:{value:size},gloss:{value:gloss},relief:{value:relief}},
      vertexShader:envVertex,fragmentShader:envFragment})
  }
  const materials={
    frame,wood:mat('cedar',.86,.21,57,.46,.69,.84),dark:mat('cedar',.64,.034,18,.5,.72,.69),
    jade:mat('celadon',.78,.82,57,.81,.44,.57),stone:mat('slate',.92,.41,68,.59,.72,.88),
    metal:mat('celadon',1.19,.66,87,1.36,.47,.18),silk:mat('damask',1.08,.069,33,1.64,.39,.61),
    plaster:mat('plaster',1.,.031,32,.35,.83,.94),fret:mat('fret',1.04,.44,52,1.,.35,1.),
    hill:mat('slate',.7,.039,15,.12,1.8),light:mat(null,1.16),halo:haloMaterial(frame)
  }
  const [_,ore,relief]=await Promise.all([buildPlaster(materials),
    loader.loadAsync('textures/river-stone-ore.webp'),loader.loadAsync('textures/river-stone-relief.webp')])
  for(const map of [ore,relief]){
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=8
  }
  materials.slabs={ore,relief}
  return materials
}
export function place(group,s,movement){
  group.position.set(s.x+(movement?.x||0),s.y+(movement?.y||0),s.z+(movement?.z||0))
  group.rotation.y=-s.yaw
}
export function specific(mats,s){
  let out={...mats}
  const use=(key,defines)=>{
    const m=mats[key]
    out[key]=new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,uniforms:m.uniforms,
      vertexShader:m.vertexShader,fragmentShader:m.fragmentShader,defines:{...m.defines,...defines}})
  }
  if(s.kind==='roof')use('jade',{ROOF:s.cos*.73-s.sin*.81>0?'1.0':'(-1.0)'})
  if(s.kind==='ship'){
    for(const key of ['dark','light','silk','metal','stone','wood','jade'])use(key,{VESSEL:s.l.toFixed(2)})
    const m=out.halo=mats.halo.clone();m.uniforms=mats.frame
    m.fragmentShader=m.fragmentShader.replace('vec4(tint,alpha)','vec4(tint*.79,alpha*.52)')
  }
  return out
}
