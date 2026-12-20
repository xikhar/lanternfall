import {silkBeats,sequences,track} from './choreography.js'
import {sourceSeconds} from './source-clock.js'

// Actor-local expression controls. The fitted portrait bakes the irises into
// the same surface as the lids, so cover them with a rolling lid while
// the iris remains at its full height. Bind space units are millimetres.
const common=`
uniform vec4 faceMotion;
uniform vec2 eyeGlance;
varying vec3 vPortrait;
varying vec3 vEyeRay;
float relax(float a,float b,float x){return 1.-smoothstep(a,b,x);}
float wash(vec2 at,vec2 width){
  vec2 a=at/width;
  return exp2(-dot(a,a));
}
float eyelidOpen(float t){
  return 6.05*t+7.0*pow(max(0.,sin(3.141593*t)),.80);
}
float eyelidRest(float t){
  return .74+4.9*t-3.60*sin(3.141593*t);
}
`
const sculpt=`
#include <beginnormal_vertex>
vPortrait=position*1000.+vec3(6.96,-1550.,0.);
vec3 adjustment=vec3(0.);
if(vPortrait.z < -65. && vPortrait.y<50. && vPortrait.y>-108.){
  float x=vPortrait.x;
  float y=vPortrait.y;
  float q=abs(x);
  float s=sign(x);
  float nose=smoothstep(68.,84.,-vPortrait.z);
  if(y> -17.){
    float tension=faceMotion.z;
    float inner=relax(17.,45.,q);
    float brow=smoothstep(11.,18.,y)*relax(29.,43.,y)*relax(40.,59.,q);
    float squeeze=tension*brow;
    adjustment.x-=s*1.67*smoothstep(2.,19.,q)*inner*squeeze;
    adjustment.y+=(.84-4.62*inner)*squeeze;
    adjustment.z-=squeeze*.49;
    float center=smoothstep(11.,26.,q)*relax(39.,55.,q);
    float lower=smoothstep(-16.,-5.,y)*relax(0.,6.,y)*tension*center;
    adjustment.y+=.62*lower;
    adjustment.z-=.39*lower;
    float close=s<0.?faceMotion.y:faceMotion.x;
    float iris=relax(5.8,13.,abs(q-31.))*smoothstep(-2.5,1.,y)*relax(7.,12.,y);
    // Slide both eyes toward the sleeve before the head finishes turning.
    // Keep the canthi and the outside of each lid attached to the cheek.
    adjustment.x+=.86*eyeGlance.x*iris*(1.-close);
    float vertical=relax(5.2,13.8,abs(q-31.))*smoothstep(-5.,1.,y)*relax(6.,14.,y);
    adjustment.y+=1.63*eyeGlance.y*vertical*(1.-close);
    float wall=smoothstep(13.8,19.,q)*relax(49.,56.,q)*smoothstep(-4.,.6,y)*relax(12.8,16.2,y);
    float lid=close*wall;
    float curve=(q-29.)*.17;
    float arc=smoothstep(-2.,11.,y);
    float targetZ=-96.7-5.*arc+curve*curve+.022*x-.87*max(0.,sin(3.141593*arc));
    adjustment.z+=(targetZ-vPortrait.z)*lid;
    vec3 targetNormal=normalize(vec3(curve*.34*s+.022,-.48+.23*arc,-1.));
    vec3 blendNormal=mix(objectNormal,targetNormal,smoothstep(.03,.46,close)*wall);
    objectNormal=dot(blendNormal,blendNormal)>.0001 ? normalize(blendNormal) : targetNormal;
  }
  if(y < -31.){
    float release=faceMotion.w*(1.+.3*max(0.,faceMotion.z));
    float lower=smoothstep(-63.,-56.,y);
    float lip=relax(15.,23.,q)*smoothstep(-78.,-66.,y)*relax(-53.,-48.,y);
    float jaw=relax(-70.,-54.,y)*relax(14.,47.,q)*smoothstep(-108.,-89.,y);
    adjustment.y+=release*(-1.9*jaw+lip*mix(-.84,.49,lower));
    adjustment.z+=release*(.94*jaw-.35*lip);
    adjustment.x-=release*.85*smoothstep(3.,19.,q)*relax(20.,36.,q)*s*smoothstep(-83.,-62.,y)*relax(-60.,-45.,y);
    float corner=smoothstep(6.,20.,q)*relax(21.,35.,q)*relax(2.,13.,abs(y+59.));
    float smile=max(0.,-faceMotion.z)*corner;
    adjustment.y+=2.18*smile-(3.84+.36*s)*max(0.,faceMotion.z)*corner;
    adjustment.x+=1.13*s*smile;
  }
  adjustment*=nose;
}
`
const color=`
#include <map_fragment>
float lidNormal=0.;
// The visible pore and lash detail falls below a pixel in a wide duel.
// Broaden the liner gradually so the lower lid never turns into a white dot.
float portraitPixel=max(fwidth(vPortrait.y),.001);
float distant=smoothstep(1.35,6.35,portraitPixel);
float focus=max(0.,faceMotion.z);
float lidShade=0.,lipShade=0.,lipGloss=0.;
float portraitX=abs(vPortrait.x);
float portraitY=vPortrait.y;
// The edge of the jaw rolls away from the fire. Keep the side planes
// cooler than the cheeks, with a soft transition into the neck.
float temple=wash(vec2(portraitX-56.,portraitY-9.),vec2(22.,32.));
float jaw=wash(vec2(portraitX-53.,portraitY+53.),vec2(30.,39.));
float ear=wash(vec2(portraitX-71.,portraitY+12.),vec2(11.,24.));
float falloff=smoothstep(9.,56.,-vPortrait.z)*(.30*jaw+.27*temple)+ear*.19;
float noseShade=wash(vec2(portraitX,portraitY+40.2),vec2(13.3,4.7))*smoothstep(91.,105.,-vPortrait.z);
if(vPortrait.z< -69.){
  float x=vPortrait.x;
  float y=vPortrait.y;
  float q=abs(x);
  if(y> -7. && y<19. && q>13. && q<56.){
    float closure=x<0.?faceMotion.y:faceMotion.x;
    float follow=max(0.,-eyeGlance.y)*.156;
    float amount=clamp(closure+(faceMotion.z*.15+follow)*(1.-closure),0.,1.);
    float t=clamp((q-17.2)/31.,0.,1.);
    float o=eyelidOpen(t);
    float b=eyelidRest(t);
    float at=mix(o,b+.52,amount);
    at-=smoothstep(44.,51.7,q)*1.67*amount;
    float d=y-at;
    float u=smoothstep(14.3,17.6,q)*relax(50.,55.,q);
    float aa=min(2.7,.3+.43*portraitPixel);
    float before=smoothstep(0.,.20,amount);
    float cover=before*u*smoothstep(-aa,aa,d+.22)*relax(o+4.2,o+8.,y);
    float under=before*u*smoothstep(.55,.975,amount)*smoothstep(b-3.,b-.64,y)*relax(b+.37,b+1.15,y);
    cover=max(cover,under);
    vec3 skin=mix(vec3(.776,.405,.243),vec3(.888,.530,.334),smoothstep(15.,33.,q));
    skin=mix(skin,vec3(.77,.396,.23),smoothstep(39.,52.,q));
    float crease=1.-(.30-.13*amount)*exp2(-.48*pow(abs(d-3.0-amount*3.1),2.));
    float light=.82+.16*exp2(-.058*pow(abs(d-2.4),2.))+.07*smoothstep(7.,15.,y);
    float wing=smoothstep(.21,.85,t);
    float shape=smoothstep(15.5,31.,q)*relax(45.,54.,q);
    float feather=sin(4.9*x+d*(wing*2.-1.)+sin(2.5*x));
    float edge=(.40+.69*shape+.75*wing+.24*wing*feather+.41*distant)*relax(48.,54.,q);
    float lashes=smoothstep(-edge-aa,-edge+aa,d)*relax(.18+.32*shape,.18+.32*shape+aa*1.6,d);
    float liner=mix(.61,1.,before)*u*lashes*(.56+.44*smoothstep(16.,26.,q));
    lidNormal=max(cover,liner);
    vec2 delta=vec2(x-(x>0.?30.6:-31.2),y-5.3);
    float pupil=dot(delta,delta);
    if(pupil<51.){
      // Catch in the upper hemisphere of each cornea. The original specular
      // pin sits in the base color. Attenuate that one as the camera turns.
      vec2 origin=vec2(1.83,2.12);
      vec2 catchSpot=origin+3.1*vEyeRay.xy;
      vec2 glint=delta-catchSpot;
      float spot=dot(glint,glint);
      float size=.58+.17*min(100.,portraitPixel*portraitPixel);
      float gleam=exp2(-spot/size)/size;
      float wet=exp2(-.49*pow(abs(delta.y+3.83),2.));
      float windowLight=relax(24.,43.,pupil)*smoothstep(.25,2.2,y)*relax(-1.91,-.1,d)*relax(2.1,6.,portraitPixel);
      float old=relax(.7,2.7,length(delta-origin));
      sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,vec3(.042,.020,.012),old*.82*smoothstep(.35,.97,sampledDiffuseColor.r)*relax(2.1,6.,portraitPixel));
      totalEmissiveRadiance+=windowLight*(vec3(.33,.371,.42)*gleam+vec3(.044,.012,.004)*wet);
    }
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,skin*crease*light,cover);
    float kohl=u*relax(16.,19.,y)*wash(vec2(q-39.,d-1.7),vec2(12.,4.4));
    sampledDiffuseColor.rgb*=vec3(1.)-kohl*vec3(.25,.34,.295);
    float lowerBand=relax(1.3,4.8,abs(y-b-.1))*u*(1.-closure);
    sampledDiffuseColor.rgb*=1.-lowerBand*(.12+.13*focus+.19*distant);
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,vec3(.024,.009,.004),liner*.987);
    diffuseColor.rgb=diffuse*sampledDiffuseColor.rgb;
  }
  // A restrained mulberry wash below the outer lid, with a soft edge
  // across the temple. Keep the bridge and centre of the cheeks light.
  float front=smoothstep(69.,86.,-vPortrait.z);
  float orbit=wash(vec2(q-33.,y-7.),vec2(17.9,9.25));
  float cheek=wash(vec2(q-42.,y+16.),vec2(20.,14.));
  lidShade=orbit*front;
  diffuseColor.rgb*=1.-front*(vec3(.17,.19,.12)*temple+
    vec3(.20,.236,.222)*orbit*(.40+.61*focus+.93*distant)+
    vec3(-.048,.135,.079)*cheek);
  if(q<28. && abs(y+60.)<14.){
    float taper=relax(18.,27.,q)*relax(10.,14.,abs(y+60.));
    lipShade=taper*wash(vec2(q,y+58.45),vec2(17.,4.8));
    float red=taper*wash(vec2(q,y+60.+.85*cos(.37*q)),vec2(15.,6.9));
    diffuseColor.rgb*=1.+red*vec3(.047,-.256,-.159);
    lipGloss=.85*wash(vec2(q,y+64.2),vec2(8.,1.26));
  }
  if(q<23. && abs(y+59.)<6. && faceMotion.w>.015){
    float t=q*.0475;
    float line=y+59.08+.29*cos(q*.464);
    float w=faceMotion.w*(1.-smoothstep(.02,.95,t));
    float aa=.28+.5*portraitPixel;
    float crease=relax(.89*w,.89*w+aa+.64*distant,abs(line+.16*w));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*vec3(.055,.009,.008),crease*smoothstep(0.,.22,w));
  }
}
`
// The two-sided scan includes thin eyelash folds. Preserve the outward
// normal when they roll closed instead of reflecting the underside.
const lidLight=`
vec3 lidSmooth=normal*faceDirection;
#include <normal_fragment_maps>
vec3 gentle=mix(normal,nonPerturbedNormal,.47*distant);
vec3 lidMix=mix(gentle,lidSmooth,lidNormal);
normal=dot(lidMix,lidMix)>.0001?normalize(lidMix):lidSmooth;
roughnessFactor=mix(roughnessFactor,.78,lidNormal);
roughnessFactor=mix(roughnessFactor,.52,lipGloss);
`
const finish=`
#include <aomap_fragment>
// The upper orbit occludes broad sky reflections but leaves the corneal
// catch in place. The lip catches a narrow line of the same warm source.
vec3 shade=1.-vec3(.97,.83,.59)*falloff-vec3(.37,.47,.41)*noseShade;
shade-=vec3(.52,.56,.48)*lipShade*(.29+.93*distant);
shade*=1.-lidShade*(.034+.166*distant);
reflectedLight.directDiffuse*=shade;
reflectedLight.indirectDiffuse*=shade;
float relief=(1.-lidShade*(.24+.32*distant))*(1.-.68*lipShade-.72*falloff-.50*noseShade);
reflectedLight.indirectSpecular*=relief;
reflectedLight.directSpecular*=relief;
reflectedLight.indirectSpecular+=vec3(.037,.025,.025)*lipGloss*(1.-distant);
`
const remap=(a,b,x)=>{let t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const pulse=(t,a,b,c,d)=>remap(a,b,t)*(1-remap(c,d,t))
export function expression(skull){
  const data=skull?.userData
  if(!data?.premium||data.role!=='courier'||data.assemblyLayer!=='Skull'||Math.abs((data.portraitScale||1)-.91)>.0001)return
  const mat=skull.material
  const prior=mat.onBeforeCompile,cache=mat.customProgramCacheKey()
  const values=new Float32Array(4),glance=new Float32Array(2)
  mat.customProgramCacheKey=()=>cache+'-portrait3'
  mat.onBeforeCompile=(shader,renderer)=>{
    prior.call(mat,shader,renderer)
    shader.uniforms.faceMotion={value:values}
    shader.uniforms.eyeGlance={value:glance}
    shader.vertexShader=common+shader.vertexShader
      .replace('#include <beginnormal_vertex>',sculpt)
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed+=adjustment*.001;')
      .replace('#include <project_vertex>','#include <project_vertex>\nvEyeRay=normalize(-mvPosition.xyz)*mat3(modelViewMatrix)*mat3(skinMatrix);')
    shader.fragmentShader=common+shader.fragmentShader
      .replace('#include <map_fragment>',color)
      .replace('#include <normal_fragment_maps>',lidLight)
      .replace('#include <aomap_fragment>',finish)
  }
  mat.needsUpdate=true
  return controls(values,glance)
}

function blink(t){
  // Fast downward sweep and longer release. The eyes differ by one sixth of
  // a 24 fps frame. A fully closed frame stays visible even on a slow GPU.
  return pulse(t,0,.066,.106,.223)
}
function mark(time){
  return pulse(time,-.165,-.036,.02,.263)
}
function hold(value,target,dt,tau){
  if(!dt)return value
  if(Math.abs(target-value)<1e-6)return target
  return value+(target-value)*(1-Math.exp(-dt/tau))
}
const attack=Object.fromEntries(Object.entries(track).map(([name,row])=>{
  // Meet a parry on a held breath. The riposte and the last cut have a
  // longer release, proportioned to the staged contact and target.
  const sequence=sequences[name]
  const marks=silkBeats[name]?.map((frame,i)=>{
    const power=sequence.power?.[i]
    const force=power==null?.67+.07*i:.48+.55*Math.min(1,power/30)
    return {at:frame/120,force}
  })||row.hits?.map((hit,i)=>({at:hit[1],force:(row.heavy?.97:.73)+.06*i}))||
    (row.hit?[{at:row.hit[0],force:.7}]:[])
  return [name,{marks,sequence,blade:row.blade,duration:row.duration||1}]
}))

const blinks=[1.45,5.565,8.67,13.552,19.064,22.230]
const idleSpan=sourceSeconds('Idle')
function controls(values,glance){
  let ready=false
  function reset(){ready=false;values.fill(0);glance.fill(0)}
  function update(dt,time,name,phase,preview=false,signals=null){
    const solo=attack[name],pair=solo?.sequence
    const t=preview?(name==='Idle'?idleSpan:(solo?.duration||1))*phase:time
    const breath=signals?.breath??(name==='Idle'?Math.sin(4*Math.PI*phase-.8):Math.sin(3.04*t+.4))
    const exhale=signals?.exhale??(.5+.5*(name==='Idle'?-Math.cos(4*Math.PI*phase-.8):-Math.cos(3.04*t+.4)))
    let blinkAt=0,close=0,brow=.12,jaw=.06+.12*exhale
    // Hold attention on the target. In quiet moments one lid follows the
    // second during a glance. Combat breath catches just before a contact.
    let open=true
    if(name==='Idle'){
      brow=-.13-.09*breath+.18*(signals?.attention??0)
      jaw=.012+.079*exhale
      if(preview)blinkAt=t-.79
    }else if(name==='Guard'||name==='Brace'){
      brow=.49+.079*breath+.21*(signals?.attention??.33)
      jaw=.12+.127*exhale
    }else if(name==='Hurt'){
      open=false
      close=pulse(phase,.006,.128,.344,.744)
      brow=.58+.42*pulse(phase,0,.15,.46,1.)
      jaw=.21+.76*pulse(phase,0,.21,.46,.99)
    }else if(solo?.marks.length){
      let effort=0
      for(const m of solo.marks)effort=Math.max(effort,m.force*mark((phase-m.at)*solo.duration))
      const impact=pair?.threat?mark((phase-pair.threat/120)*solo.duration):0
      brow=.49+.43*Math.max(effort,impact)
      jaw=.135+.1*exhale+.66*Math.max(effort,impact*.76)
      close=.044*effort+.19*impact
      open=pair&&phase>.89&&effort<.05
      if(pair?.threat)close+=.061*effort
    }else if(name.startsWith('Run')||name==='Start'){
      brow=.28+.072*breath
      jaw=.25+.21*exhale
      if(name==='RunBlade')brow+=.21
    }else if(name==='Draw'||name==='Dismiss'){
      // Keep the sword in sight during the reveal. The returning idle or
      // guard owns the next blink after either change of grip.
      open=false
      const armed=name==='Draw'?phase:1-phase
      brow=-.13+.67*remap(.11,.85,armed)
      jaw=.078+.072*remap(.11,.85,armed)
    }else if(solo?.blade){
      brow=.48+.08*breath
      jaw=.128+.109*exhale
    }else if(/Land|Slide|Tumble|Roll|Mantle/.test(name)){
      const effort=pulse(phase,.0,.18,.41,.91)
      open=false
      brow=.31+.42*effort
      close=.15*effort
      jaw=.18+.41*effort
    }else if(/Swing|Hook|Release|Leap|Drift|Flip|Wall|Vault|Jump/.test(name)){
      open=false
      brow=.41+.09*breath
      jaw=.24+.22*exhale
    }
    if(signals?.blinkAge!=null)blinkAt=signals.blinkAge
    else if(!preview){
      const loop=time%25
      for(const at of blinks)if(loop>=at&&loop<at+.25){blinkAt=loop-at;break}
    }
    const a=open?blink(blinkAt):0,b=open?blink(blinkAt-.006):0
    const instant=preview||!ready
    for(let i=0;i<2;i++){
      const next=Math.max(close,i===0?a:b)
      // An interrupted blink reopens from the current lid height.
      values[i]=instant?next:hold(values[i],next,dt,next>values[i]?.007:.021)
    }
    values[2]=instant?brow:hold(values[2],brow,dt,brow<values[2]?.115:.055)
    values[3]=instant?jaw:hold(values[3],jaw,dt,jaw<values[3]?.113:.060)
    for(let i=0;i<2;i++){
      const look=Math.min(1,Math.max(-1,(i?signals?.gazeY:signals?.glance)??0))
      glance[i]=instant?look:hold(glance[i],look,dt,.037)
    }
    ready=true
  }
  return {values,glance,reset,update}
}


