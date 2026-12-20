import * as T from 'three'
import {clamp} from './route.js'
import {filmLook as grade,bloomLook as glow,outputLook as display} from './tune/film.js'
import {shadowLook as shade} from './tune/world.js'
// Linear scene capture with resolved depth. Luminance from four scales of
// the same exposure gently softens hot filaments without whitening the mist.
const vs=`varying vec2 st;
void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`
const blur=`varying vec2 st;
uniform sampler2D source;
uniform vec2 px;
void main(){
  vec2 x=vec2(px.x,0.),y=vec2(0.,px.y);
  vec3 col=texture2D(source,st).rgb*.185;
  col+=(texture2D(source,st+x+y).rgb+texture2D(source,st-x-y).rgb+
        texture2D(source,st-x+y).rgb+texture2D(source,st+x-y).rgb)*.14875;
  col+=(texture2D(source,st+2.*x).rgb+texture2D(source,st-2.*x).rgb+
        texture2D(source,st+2.*y).rgb+texture2D(source,st-2.*y).rgb)*.055;
  // Filtered HDR targets can propagate a single invalid sample into
  // four levels of bloom. Reject it in the first affected footprint.
  if(any(isnan(col))||any(isinf(col)))col=vec3(0.);
  gl_FragColor=vec4(clamp(col,vec3(0.),vec3(4.8)),1.);
}`
const compose=`varying vec2 st;
uniform sampler2D source,depth0,glowA,glowB,glowC,glowD;
uniform vec2 px;
uniform float nearP,farP,scale,detail,amount,energy,indoors;
uniform vec4 optics, finish, zone, bloomMix;
uniform vec3 white;
uniform vec2 contact;
uniform vec3 focus;
float depthAt(vec2 uv){
  float z=textureLod(depth0,uv,0.).x;
  return nearP*farP/(farP-z*(farP-nearP));
}
// Opposing depth differences cancel on unoccluded sloping roof planes.
// Shallow contact term on a short metric radius, attenuated at silhouettes.
float occlusion(float depth){
  float radius=clamp(contact.y*scale/depth,1.7,19.);
  vec2 shift=px*radius;
  vec2 dir=vec2(.992,.126);
  float sum=0.;
  for(int j=0;j<6;j++){
    float d1=depth-depthAt(st+dir*shift);
    float d2=depth-depthAt(st-dir*shift);
    float rim=smoothstep(.008,.21,d1+d2);
    sum+=rim*(1.-smoothstep(.115,.39,max(abs(d1),abs(d2))));
    dir=mat2(.36236,.93204,-.93204,.36236)*dir;
    shift*=.81;
  }
  return min(.73,sum*.083*contact.x);
}
// Circle of confusion in output pixels. The near face of a fighter must
// never bleed into the distant gate or the mountains during a fast turn.
vec3 iris(vec3 original,float depth,float radius){
  if(radius<.18)return original;
  vec3 sum=original*.92;
  float total=.92;
  vec2 arm=vec2(.822,.57);
  for(int j=0;j<8;j++){
    vec2 uv=st+px*arm*radius*sqrt((float(j)+.92)*.125);
    float z=depthAt(uv);
    float w=smoothstep(.08,.85,(z-focus.x)/max(.42,focus.x*.71));
    sum+=w*textureLod(source,uv,0.).rgb;
    total+=w;
    arm=mat2(-.7374,.67549,-.67549,-.7374)*arm;
  }
  return mix(original,sum/total,smoothstep(.18,.81,radius));
}
float light(vec3 x){return dot(x,vec3(.242,.704,.054));}
vec3 shoulder(vec3 n){
  float knee=finish.x,range=1.-knee;
  vec3 x=max(vec3(0.),n-knee);
  return min(n,vec3(knee))+range*x/(x+range);
}
vec3 airlight(vec3 s){
  return s*smoothstep(zone.x,zone.x+.393,max(max(s.x,s.y),s.z));
}
void main(){
  vec3 image=texture2D(source,st).rgb;
  float z=depthAt(st);
  vec2 delta=st-.5;
  float dist=dot(delta*vec2(1.,.84),delta*vec2(1.,.84));
  vec3 small=texture2D(glowA,st).rgb;
  vec3 middle=texture2D(glowB,st).rgb;
  vec3 large=texture2D(glowC,st).rgb;
  vec3 wide=texture2D(glowD,st).rgb;
  vec3 scattering=bloomMix.x*airlight(small)+bloomMix.y*airlight(middle)+bloomMix.z*airlight(large)+bloomMix.w*airlight(wide);
  vec3 local=mix(small,middle,.3);
  if(detail>.5&&contact.x>.001&&z<21.){
    float occ=occlusion(z);
    image*=1.-occ*(1.-smoothstep(6.,21.,z));
  }
  float depthGap=smoothstep(1.12,2.36,z/max(.28,focus.x));
  if(detail>.5)image=iris(image,z,depthGap*focus.y);
  float luminance=light(image);
  // Sharpen dark textures at grazing angles. Preserve the smooth sky.
  float nearby=1.-smoothstep(16.,80.,z);
  float midtone=1.-smoothstep(.28,.66,luminance);
  vec3 unsharp=clamp(image-local,-image*.42,image*.41);
  image+=unsharp*finish.y*nearby*midtone*mix(.378,.064,depthGap);
  image*=white;
  image*=1.03+.037*smoothstep(4.,23.,z);
  // Keep lantern cores warm, and let shadow colours settle toward indigo.
  float shade=(1.-smoothstep(.018,.176,light(image)));
  vec3 neutral=vec3(light(image));
  image=mix(neutral,image,optics.z*(1.004-.082*shade-.057*depthGap));
  image*=mix(vec3(1.),vec3(.947,.96,.95),shade);
  image+=shade*vec3(.00084,.00091,.00133);
  // A restrained density curve keeps contact shadows legible next to
  // the fires without washing out mid-tone blues and ochres.
  image*=mix(.816,1.089,smoothstep(.003,.18,light(image)));
  vec3 cameraGlow=scattering*amount*mix(.382,.34*zone.y,indoors);
  image+=cameraGlow;
  if(energy>.001){
    vec2 smear=delta*energy*dist*.045;
    vec3 bright=(texture2D(source,st-smear).rgb+texture2D(source,st+smear).rgb)*.5;
    image=mix(image,bright,.32*energy*smoothstep(.024,.22,dist));
    image+=energy*dist*.11*vec3(.34,.66,.96);
  }
  image*=1.-smoothstep(.06,.55,dist)*finish.z;
  image*=optics.x;
  if(abs(optics.y-1.)>.0001)image=.18*pow(max(image/.18,vec3(.00001)),vec3(optics.y));
  image+=optics.w*(1.-smoothstep(.0,.45,light(image)));
  if(any(isnan(image))||any(isinf(image)))image=local;
  image=max(image,vec3(.00012));
  vec3 softLight=image/(vec3(1.)+.48*image);
  image=mix(image,softLight,.48*smoothstep(.19,.92,light(image)));
  image=shoulder(image);
  image=pow(image,vec3(1.005,1.008,1.01)/zone.z);
  gl_FragColor=vec4(image,1.);
  #include <colorspace_fragment>
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  gl_FragColor.rgb+=finish.w*(grain-.5);
}`
const param=value=>({value})
function shader(fragmentShader,uniforms){
  return new T.ShaderMaterial({vertexShader:vs,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false})
}
export class Film{
  constructor(renderer){
    this.renderer=renderer
    this.available=!!renderer.extensions.has('EXT_color_buffer_float')
    this.quality=0;this.enabled=true;this.pulse=0
    if(!this.available)return
    this.cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
    const triangle=new T.BufferGeometry()
    triangle.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
    this.down=shader(blur,{source:param(null),px:param(new T.Vector2())})
    this.final=shader(compose,{
      px:param(new T.Vector2()),source:param(null),depth0:param(null),
      glowA:param(null),glowB:param(null),glowC:param(null),glowD:param(null),
      detail:param(1),scale:param(1),nearP:param(.05),farP:param(450),
      focus:param(new T.Vector3()),energy:param(0),amount:param(1),indoors:param(0),
      optics:param(new T.Vector4()),finish:param(new T.Vector4()),zone:param(new T.Vector4()),
      bloomMix:param(new T.Vector4()),white:param(new T.Vector3()),contact:param(new T.Vector2())
    })
    this.screen=new T.Mesh(triangle,this.down)
    this.screen.frustumCulled=false
  }
  event(e){
    if(e.type==='perfectRelease'||e.type==='wallLeap')this.pulse=.5
    if(e.type==='burstHit')this.pulse=.68
    if(e.type==='perfect')this.pulse=.38
    if(e.type==='spawn')this.pulse=0
  }
  update(dt){this.pulse*=Math.exp(-dt*6.15)}
  resize(quality){
    if(!this.available)return
    const r=this.renderer,w=r.domElement.width,h=r.domElement.height
    if(this.quality===quality&&w===this.width&&h===this.height&&this.samples===display.samples)return
    this.samples=display.samples
    this.quality=quality;this.width=w;this.height=h
    this.view?.dispose()
    for(const e of this.mips||[])e.dispose()
    this.mips=[];this.view=null
    if(!quality)return
    const opts={type:T.HalfFloatType,depthBuffer:false,stencilBuffer:false}
    const fb=this.view=new T.WebGLRenderTarget(w,h,{...opts,depthBuffer:true,
      samples:quality>1&&w*h<3350000?Math.min(display.samples,r.capabilities.maxSamples):0,
      depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)})
    fb.texture.name='City radiance'
    const u=this.final.uniforms
    u.source.value=fb.texture;u.depth0.value=fb.depthTexture
    u.px.value.set(1/w,1/h);u.detail.value=quality>1?1:0
    for(let i=0;i<4;i++){
      const div=(quality===1?4:2)*2**i
      const next=new T.WebGLRenderTarget(Math.max(1,w/div|0),Math.max(1,h/div|0),opts)
      this.mips.push(next)
      u['glow'+'ABCD'[i]].value=next.texture
    }
  }
  render(scene,camera,g=null,calm=false,warm=0){
    const r=this.renderer
    if(!this.view||!this.enabled){
      r.render(scene,camera)
      return
    }
    r.setRenderTarget(this.view)
    r.render(scene,camera)
    this.screen.material=this.down
    let prev=this.view
    for(let mip of this.mips){
      const u=this.down.uniforms
      u.source.value=prev.texture
      u.px.value.set(1.12*glow.radius/prev.width,1.06*glow.radius/prev.height)
      r.setRenderTarget(mip)
      r.render(this.screen,this.cam)
      prev=mip
    }
    const u=this.final.uniforms
    u.nearP.value=camera.near;u.farP.value=camera.far
    u.scale.value=this.height*camera.projectionMatrix.elements[5]*.5
    u.energy.value=calm||!g?0:clamp(this.pulse+(g.flight?.mode==='tether'?Math.sin(Math.PI*g.flight.t)*.33:0))
    if(g?.p){
      const m=camera.matrixWorldInverse.elements
      const depth=(p,h)=>-(m[2]*p.x+m[6]*(p.y+h)+m[10]*p.z+m[14])
      let plane=depth(g.p,1.08)
      if(g.fight&&g.keeper)plane=Math.max(plane,depth(g.keeper,1.17))
      const scale=g.fight?.00123:.00097
      u.focus.value.set(Math.max(1.38,plane),Math.min(3.86,this.height*scale),0)
    }else u.focus.value.set(6,0,0)
    u.indoors.value=warm
    u.energy.value*=grade.streak
    u.amount.value=glow.strength
    u.zone.value.set(glow.threshold,glow.indoor,grade.gamma,0)
    u.bloomMix.value.set(.052*glow.spark,.071*glow.middle,.098*glow.large,.122*glow.wide)
    u.finish.value.set(grade.shoulder,grade.sharpness,grade.vignette,grade.grain)
    u.optics.value.set(2**grade.exposure,grade.contrast,grade.saturation,grade.blacks)
    u.white.value.set(.997*grade.red*(1+.32*grade.temperature),1.015*grade.green*(1+.35*grade.tint),
      1.032*grade.blue*(1-.32*grade.temperature))
    u.contact.value.set(shade.occlusion,shade.radius)
    this.screen.material=this.final
    r.setRenderTarget(null)
    r.render(this.screen,this.cam)
  }
}
