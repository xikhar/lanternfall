import * as T from 'three'
import {castGLSL} from './shadow.js'

// The playable city already has a distant sky and moving lights. A second,
// low-frequency representation of its radiance gives metal and cloth the
// floating point reflections they need without including the camera HUD or
// distant scenery in a cube capture each frame.
export function nightProbe(renderer, scene, small=false){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return
  const sky=new T.Scene()
  const shell=new T.Mesh(new T.BoxGeometry(4,4,4),new T.ShaderMaterial({
    vertexShader:`varying vec3 d;
    void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 d;
    float beam(vec3 a,vec3 b,float width){
      vec3 v=a-normalize(b);
      return exp2(-dot(v,v)/(width*width));
    }
    void main(){
      vec3 r=normalize(d);
      float h=r.y;
      float az=atan(r.x,-r.z);
      float ridge=.075+.055*sin(3.*az)+.026*sin(14.*az)+.021*sin(24.*az);
      vec3 night=mix(vec3(.395,.554,.71),vec3(.113,.193,.345),smoothstep(.1,.92,h));
      vec3 haze=vec3(.055,.092,.136)*(.68+.45*sin(az*4.34));
      vec3 e=mix(haze,night,smoothstep(ridge-.055,ridge+.13,h));
      e=mix(vec3(.049,.051,.067),e,smoothstep(-.45,.1,h));
      // Broken reflection of rooflines and the hanging lantern strings.
      float paper=exp2(-abs(h-.085)*10.);
      float rib=pow(max(0.,.5+.5*cos(az*13.)),9.);
      e+=vec3(1.,.39,.117)*paper*(.14+rib*1.86);
      e+=vec3(.85,.91,1.)*(.94*beam(r,vec3(-.82,.81,.40),.63)
        +1.8*beam(r,vec3(1.,.52,-.62),.27)+7.2*beam(r,vec3(.86,1.4,-.66),.065));
      e+=vec3(1.,.613,.337)*(2.9*beam(r,vec3(-.48,.09,-1.),.17)
        +3.35*beam(r,vec3(.48,.09,-1.),.154)+.42*beam(r,vec3(.35,-.58,-1.),.33));
      gl_FragColor=vec4(e,1.);
    }`,
    side:T.BackSide,depthWrite:false,toneMapped:false
  }))
  sky.add(shell)
  const generator=new T.PMREMGenerator(renderer)
  const target=generator.fromScene(sky,0,.1,12,{size:small?64:128})
  shell.material.dispose()
  shell.geometry.dispose()
  generator.dispose()
  scene.environment=target.texture
  scene.environment.name='River at night'
  scene.environmentIntensity=.55
  return target
}

// Use bind-space coordinates for small fabric ridges. At a distance the
// threads become finer than a pixel. Fade the relief before it aliases.
const tailor=`
  #ifdef LOOM
    vec2 loomCoord=vec2(vPatternRest.x+.63*vPatternRest.z,vPatternRest.y-.54*vPatternRest.z);
    float pixel=max(length(dFdx(loomCoord)),length(dFdy(loomCoord)));
    vec2 yarn=loomCoord*vec2(2094.,2182.);
    vec2 twist=sin(yarn);
    float crossing=twist.x*twist.y*(1.-smoothstep(.0006,.00185,pixel));
    vec3 warp=texture2D(threadMap,loomCoord*3.47).rgb;
    float folds=dot(warp-vec3(.5),vec3(.39,.38,.06));
    float fiber=folds+.075*crossing;
    // Woven fibres only have a dielectric glint. Preserve embroidery and
    // edge colour from the costume atlas, without a metallic thread bed.
    metalnessFactor=min(.055,metalnessFactor*.16);
    roughnessFactor=clamp(max(.69,roughnessFactor*.96)+fiber*.17,.61,.975);
    diffuseColor.rgb=max(vec3(0.),diffuseColor.rgb*(1.+.25*folds+.022*crossing));
    #ifdef OCHRE
      // Soften the dark folds baked into the scanned sleeves. At blade
      // distance the softer weave keeps those ribs from reading as metal.
      float amber=smoothstep(.02,.17,diffuseColor.r-diffuseColor.b);
      float deep=1.-smoothstep(.08,.39,diffuseColor.r);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.,1.048,1.08)*
        (.915+deep*.48),amber);
      // Broad folds on the upper sleeve should follow the arm, without
      // baking the scan's pin lights into every elbow wrinkle. Take
      // low-frequency dye from the same atlas, away from piping and badge.
      float sleeve=smoothstep(.146,.203,abs(vPatternRest.x))*(1.-smoothstep(.326,.365,abs(vPatternRest.x)));
      #ifdef USE_MAP
        vec3 albedo=texture2D(map,vMapUv).rgb;
        vec3 pigment=textureLod(map,vMapUv,max(1.,log2(float(textureSize(map,0).x)) - 7.)).rgb;
        vec3 luma=vec3(.27,.62,.11);
        float dyed=dot(pigment,luma);
        float body=dot(albedo,luma);
        float dyeRatio=clamp((.022+dyed)/(.022+body),.48,1.92);
        float warmDye=smoothstep(.005,.123,pigment.r-pigment.b);
        diffuseColor.rgb*=mix(1.,dyeRatio,warmDye*sleeve*.73);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.574,.301,.064)*(.98+.15*fiber),sleeve*amber*.78);
      #endif
      // The courier's faded vermilion shoulder seal. Its oval is painted
      // onto the outer sleeve in bind space, so it rolls with the arm.
      vec3 shoulder=vPatternRest-vec3(.218,1.309,-.041);
      vec2 roundel=vec2(.766*shoulder.z+.535*shoulder.x+.36*shoulder.y,.559*shoulder.x-.829*shoulder.y)/.033;
      float dSeal=length(roundel);
      float ink=(1.-smoothstep(.932,1.027,dSeal+.067*folds))*
        smoothstep(-.042,-.019,.635*shoulder.x+.428*shoulder.y-.644*shoulder.z);
      float band=(1.-smoothstep(.019,.058,abs(dSeal-.76)))*(1.-smoothstep(.0009,.003,pixel));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.84,.452,.475)+.068*band,.97*ink);
      normal=normalize(mix(normal,nonPerturbedNormal,.45+.48*sleeve));
    #endif
    normal=normalize(normal+vec3(dFdx(fiber),dFdy(fiber),0.)*.19);
  #endif
  #ifdef SKIN
    #ifdef GLOVES
      diffuseColor.rgb*=vec3(.69,.703,.718);
    #else
      diffuseColor.rgb*=vec3(.916,.942,.943);
    #endif
    roughnessFactor=clamp(.83*roughnessFactor,.51,.744);
    metalnessFactor=0.;
  #endif
  #ifdef HAIR
    roughnessFactor=clamp(roughnessFactor,.53,.73);
  #endif
  #if defined(FORGED)
    // The PBR curves on hand-polished brass, etched steel and silk
    // share an atlas. Widen only the needle-thin metallic hotspots.
    // MSAA can interpolate outside a very narrow triangle at its pixel
    // centre. Keep finish channels physical before any BRDF response.
    diffuseColor.rgb=clamp(diffuseColor.rgb,vec3(0.),vec3(2.));
    metalnessFactor=clamp(metalnessFactor,0.,.88);
    roughnessFactor=clamp(roughnessFactor,mix(.18,.383,metalnessFactor),1.);
  #endif
`
const response=`
  vec3 worldN=inverseTransformDirection(normal,viewMatrix);
  vec3 keyN=normalize(keySource);
  float facingKey=dot(worldN,keyN);
  vec3 worldSpot=cameraPosition-(vViewPosition*mat3(viewMatrix));
  // Offset in the slope direction, never into the face or sleeves.
  float mask=castShade(worldSpot+worldN*.014+keyN*.012);
  float facingEye=abs(dot(normal,normalize(vViewPosition)));
  float thread=pow(1.-clamp(facingEye,0.,1.),3.);
  // Two warm area sources at the real braziers, plus the broad, cool
  // return of an overcast sky. Their position stays fixed while orbiting.
  vec3 outgoing=normalize(cameraPosition-worldSpot);
  vec3 fireBounce=vec3(0.);
  for(int i=0;i<2;i++){
    vec4 hearth=hearths[i];
    if(hearth.w<=.001)continue;
    vec3 delta=hearth.xyz-worldSpot;
    float distance2=dot(delta,delta);
    vec3 dir=delta*inversesqrt(.0001+distance2);
    float light=hearth.w*7.77/(distance2+9.8);
    float diffuse=max(0.,dot(worldN,dir)*.86+.14);
    vec3 halfWay=normalize(outgoing+dir+vec3(.00001));
    float lobe=pow(saturate(dot(halfWay,worldN)),mix(57.,6.,saturate(roughnessFactor)));
    vec3 warmLight=vec3(1.,.485,.205)*light*(1.9+1.43*pow(saturate(1.-facingEye),2.));
    fireBounce+=warmLight*(diffuseColor.rgb*diffuse*(1.-metalnessFactor*.62)+
      lobe*(.052+metalnessFactor*.61)*mix(vec3(1.),diffuseColor.rgb,metalnessFactor*.62));
  }
  reflectedLight.indirectDiffuse+=fireBounce*(1.-mask*.3);
  float openSky=smoothstep(-.6,.86,worldN.y);
  float skyReturn=saturate(environmentGain)*(.41+.59*openSky);
  #ifdef SKIN
    // Broad warm scatter at the penumbra, cool reflected light in the
    // eye sockets. Retain the occlusion baked into the portrait.
    float wrap=1.-smoothstep(0.,.78,abs(facingKey));
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.086,.044,.038)*wrap;
    reflectedLight.directDiffuse*=.82;
    reflectedLight.directSpecular*=.54;
    reflectedLight.indirectSpecular*=.48;
  #endif
  #ifdef HAIR
    #ifdef SWEPT
    // The lock's authored tangent is skinned with the head and rotated
    // with the simulated tail. Shift the two soft lobes along its fibres.
    vec3 strand=normalize(vComb.xyz+vec3(.000001));
    vec3 halfMoon=normalize(keyN+outgoing+vec3(.000001));
    vec3 halfSky=normalize(vec3(-.33,.92,.24)+outgoing+vec3(.000001));
    float moon=dot(strand,halfMoon)+.12;
    float sky=dot(strand,halfSky)-.14;
    float strandWidth=fwidth(vLock.x);
    float fine=.12*cos(vLock.x*7.+vLock.y*.97+sin(vLock.x*3.))*(1.-smoothstep(.12,.36,strandWidth));
    float broad=.105*sin(vLock.x*2.+vLock.y*1.71)*(1.-smoothstep(.5,1.26,strandWidth));
    float ridge=pow(.5+.5*cos(vLock.x*2.95+sin(vLock.y*3.2)),6.)*
      smoothstep(.6,.98,vComb.w)*(1.-smoothstep(.18,.6,strandWidth));
    float silk=clamp(vComb.w,.22,1.18)*(.38+.62*facingEye)*(1.+fine+broad+.46*ridge);
    float band=exp2(-moon*moon*23.)*smoothstep(-.43,.95,facingKey);
    float veil=exp2(-sky*sky*10.)*openSky;
    reflectedLight.directDiffuse*=1.+fine+broad;
    reflectedLight.indirectDiffuse*=1.+fine+broad;
    reflectedLight.directSpecular*=.138;
    reflectedLight.indirectSpecular*=.19;
    reflectedLight.indirectSpecular+=skyReturn*silk*(vec3(.032,.034,.046)*band+
      vec3(.018,.019,.028)*veil+vec3(.004,.0041,.006)*thread);
    #else
    // Reconstruct the direction of a lock after skinning. The highlight
    // follows the fibres as the head turns, including on the ponytail.
    vec3 strand=dFdx(worldSpot)*dFdx(vPatternRest.y)+dFdy(worldSpot)*dFdy(vPatternRest.y);
    strand=normalize(strand-worldN*dot(strand,worldN)+vec3(.00000001));
    vec3 halfway=normalize(keyN+outgoing);
    float along=dot(strand,halfway)+.092;
    float crown=exp2(-along*along*14.)*smoothstep(-.13,.86,facingKey);
    reflectedLight.indirectSpecular+=vec3(.017,.023,.033)*(crown+thread*.5);
    reflectedLight.directSpecular*=.39;
    reflectedLight.indirectSpecular*=.72;
    #endif
  #endif
  #ifdef LOOM
    float velvet=smoothstep(.026,.77,thread)*(.36+.64*max(facingKey,0.));
    vec3 yarnColor=sqrt(max(vec3(.00001),diffuseColor.rgb));
    reflectedLight.indirectSpecular+=yarnColor*velvet*vec3(.039,.048,.052);
    reflectedLight.directSpecular*=.22;
    reflectedLight.directDiffuse*=.936;
    reflectedLight.indirectSpecular*=.51;
    reflectedLight.indirectDiffuse*=.91;
    #ifdef OCHRE
      mask*=1.-.34*sleeve;
      reflectedLight.directDiffuse*=vec3(1.036,1.027,.966);
      reflectedLight.indirectDiffuse*=vec3(1.09,1.06,1.025);
      reflectedLight.indirectSpecular*=.67;
      reflectedLight.directSpecular*=.66;
    #endif
  #endif
  #ifdef FORGED
    // A brushed plate catches a broad reflection across curved metal.
    // Coat backing receives a softer fabric lobe, tinted by its weave.
    vec3 fiberColor=sqrt(max(diffuseColor.rgb,vec3(.00001)));
    float dark=1.-smoothstep(.064,.40,dot(diffuseColor.rgb,vec3(.22,.68,.10)));
    float roll=pow(saturate(dot(normal,normalize(vec3(-.46,.29,.834)))),4.);
    float broad=pow(saturate(dot(normal,normalize(vec3(.42,.22,.881)))),9.);
    vec3 shine=mix(fiberColor,diffuseColor.rgb,metalnessFactor);
    reflectedLight.indirectDiffuse+=skyReturn*dark*diffuseColor.rgb*vec3(.095,.099,.148);
    reflectedLight.indirectSpecular+=shine*skyReturn*vec3(.083,.099,.139)*
      ((roll*.72+thread*.55)*dark+(broad+.46*thread)*metalnessFactor*.92);
    reflectedLight.directDiffuse*=mix(.91,1.11,dark);
    #ifdef RIVER_EDGE
      // A broad strip of the blue valley is visible even on a downward
      // cutting plane. The bevel catches the brighter horizon on rotation.
      vec3 mirror=reflect(-outgoing,worldN);
      float valley=exp2(-6.4*abs(mirror.y-.18));
      float band=.32+.68*exp2(-28.*abs(mirror.y-.215+vForge.y*.173+.067*mirror.x));
      float bevel=smoothstep(.65,.96,abs(vForge.x)/max(.002,.031-.008*smoothstep(.32,1.14,vForge.y)));
      vec3 sheen=vec3(.232,.3,.367)*(.35+.32*valley+1.04*bevel*band);
      float bladeFace=blade*(1.-bevel);
      reflectedLight.indirectSpecular*=1.-bladeFace*(.32-.24*band);
      reflectedLight.directSpecular*=1.-bladeFace*(.45-.28*band);
      reflectedLight.indirectSpecular+=sheen*skyReturn*blade*metalnessFactor*(.65+.56*fiberColor);
    #else
      // Pair the golden edge with a fabric backing that stays coloured
      // in shadow. Only the burnished pieces receive the brazier lobe.
      float metalGlint=smoothstep(.29,.68,metalnessFactor);
      #ifdef ENAMEL
        // The folded ivory plumes catch warm light at the tips, with
        // shadow between layers. The violet cape has a broader sky sheen.
        float ivory=smoothstep(.31,.61,min(diffuseColor.r,diffuseColor.b))*(1.-metalGlint);
        float plum=smoothstep(.003,.04,diffuseColor.b-diffuseColor.g)*(1.-metalGlint);
        float shaft=smoothstep(1.15,1.39,vPatternRest.y);
        float shade=ivory*shaft*(1.-.84*smoothstep(.21,.365,abs(vPatternRest.x)));
        reflectedLight.indirectDiffuse+=plum*vec3(.099,.071,.202)*diffuseColor.rgb;
        if(regaliaMoth){
          // The purple satin catches the open sky along the folds.
          // The raised, worn brass piping scatters a broader warm return.
          float lit=smoothstep(-.68,.59,dot(worldN,keyN));
          float wash=.12+.88*smoothstep(.025,.42,1.-facingEye);
          float edge=smoothstep(.1,.68,metalnessFactor);
          float gold=smoothstep(.011,.13,diffuseColor.r-diffuseColor.b);
          float piping=gold*smoothstep(.062,.13,vFinish.y)*(1.-edge);
          float arm=smoothstep(1.13,1.39,vPatternRest.y);
          vec3 amber=vec3(.89,.508,.31);
          vec3 pool=mix(vec3(.13,.077,.066),vec3(.296,.357,.568),lit);
          reflectedLight.indirectSpecular+=.5*skyReturn*wash*(1.-edge)*
            (fiberColor+vec3(.033))*pool*(.71+thread*.3);
          reflectedLight.indirectDiffuse+=fireBounce*(.42+.36*edge);
          reflectedLight.indirectSpecular+=piping*arm*0.52*amber*(.32+.61*lit+.24*openSky);
          reflectedLight.indirectSpecular+=plum*.5*fiberColor*pool*(
            .11+roll*.71+pow(saturate(dot(normal,normalize(vec3(.33,.62,.718)))),9.)*.54);
          reflectedLight.indirectSpecular+=.21*edge*(.67+.33*lit)*
            amber*(fiberColor+.21)*(.23+.64*openSky);
        }
        reflectedLight.directDiffuse*=1.-shade*.26;
        reflectedLight.indirectDiffuse*=1.-ivory*shaft*.165;
      #endif
      vec3 cloudBand=reflect(-outgoing,worldN);
      float lanterns=exp2(-12.*abs(cloudBand.y-.068));
      reflectedLight.indirectSpecular+=(.21+lanterns*.96)*metalGlint*skyReturn*
        vec3(.34,.217,.132)*fiberColor;
      reflectedLight.directSpecular*=mix(.40,1.24,metalGlint);
      reflectedLight.indirectSpecular*=mix(.53,1.16,metalGlint);
      reflectedLight.indirectDiffuse*=mix(.85,1.085,metalGlint);
    #endif
  #endif
  // Recesses keep the colour of the nearby environment. The direct moon
  // and the fine specular lobe should disappear under a sleeve or a helmet.
  reflectedLight.directDiffuse*=1.-mask*.91;
  reflectedLight.directSpecular*=1.-mask*.94;
  reflectedLight.indirectDiffuse*=1.-mask*.32;
  reflectedLight.indirectSpecular*=1.-mask*.48;
`
// Move the last few centimetres of the soft garments into compression
// against the actual deck normal. The bend is continuous at both ends and
// uses the same post-skin position for the visible and shadow draws.
const softFloor=`
  vec3 groundLocal=coatPlane.xyz*mat3(modelMatrix);
  float contactGap=dot(coatPlane,modelMatrix*vec4(transformed,1.));
  if(contactGap<.019){
    float gap=.001+.018*exp((contactGap-.019)/.018);
    transformed+=groundLocal*((gap-contactGap)/max(.001,dot(groundLocal,groundLocal)));
  }
  #include <project_vertex>
`
function surface(material,layer,frame,weave,plane){
  if(!material?.isMeshStandardMaterial||material.userData.fitted)return
  material.userData.fitted=true
  const metal=material.userData.keeperMaterial
  const loom=/^(Jacket|Tunic|Trousers|Robe|Sash|Collar|SockR|BaseTop|BaseShorts)$/.test(layer)
  const soft=/^(Jacket|Tunic|Trousers|Robe|Sash|Satchel|SockR)$/.test(layer)||metal==='regalia'
  const hair=/^(Ponytail|Hair)$/.test(layer)&&!/Tie|Pin|Gold|Clasp/i.test(material.name)
  const skin=/^(Skull|Hands|SkinL|SkinR|BaseHands|BaseLimbs|BaseWaist)$/.test(layer)&&!metal
  const kind=metal?'FORGED':loom?'LOOM':skin?'SKIN':hair?'HAIR':'BODY'
  const original=material.onBeforeCompile
  const baseKey=material.customProgramCacheKey()
  const extra=metal==='jian'?'RIVER_EDGE':metal==='regalia'?'ENAMEL':layer==='Hands'||layer==='BaseHands'?'GLOVES':layer==='Jacket'?'OCHRE':''
  material.defines={...material.defines,[kind]:1}
  if(extra)material.defines[extra]=1
  material.customProgramCacheKey=()=>baseKey+'-night-'+kind+extra+(soft?'-drape':'')
  if(material.map)material.map.anisotropy=4
  if(material.normalMap)material.normalMap.anisotropy=4
  material.onBeforeCompile=(shader,renderer)=>{
    original.call(material,shader,renderer)
    for(const n of ['performerTransform','performerDepth','performerPower','performerSoftness','shadowContact','shadowBias'])
      shader.uniforms[n]=frame[n]
    shader.uniforms.keySource=frame.moonDir
    shader.uniforms.hearths=frame.hearths
    shader.uniforms.environmentGain=frame.sun
    shader.uniforms.threadMap=weave
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vPatternRest;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvPatternRest=position;')
    if(soft){
      shader.uniforms.coatPlane=plane
      shader.vertexShader='uniform vec4 coatPlane;\n'+shader.vertexShader.replace('#include <project_vertex>',softFloor)
    }
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        ${castGLSL}
        varying vec3 vPatternRest;
        uniform vec4 hearths[2];
        uniform float environmentGain;
        uniform vec3 keySource;
        uniform sampler2D threadMap;`)
      .replace('#include <lights_physical_fragment>',tailor+'\n#include <lights_physical_fragment>')
      .replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+response)
  }
  // Three.js uses an override depth material for the shadow pass. Preserve
  // this object's own vertex deformation when the animated garment or a
  // weapon includes extra GPU-driven movement.
  if(soft||metal==='jian'){
    const depth=new T.ShaderMaterial({
      vertexShader:T.ShaderLib.standard.vertexShader,
      fragmentShader:'void main(){gl_FragColor=vec4(0.);}',
      side:T.DoubleSide,depthWrite:true,colorWrite:false
    })
    depth.allowOverride=false
    depth.customProgramCacheKey=()=>material.customProgramCacheKey()+'-depth'
    depth.onBeforeCompile=(shader,renderer)=>material.onBeforeCompile(shader,renderer)
    material.shadowVariant=depth
  }
}
export function dressForNight(actor,mats){
  const plane=actor.groundFabric={value:new T.Vector4(0,0,0,1)}
  const apply=(mat,tag)=>surface(mat,tag,mats.frame,mats.silk.uniforms.atlas,plane)
  actor.root.traverse(o=>{if(o.isMesh)apply(o.material,o.userData.assemblyLayer)})
  for(const m of [actor.regalia?.mat,actor.regalia?.glove,actor.jian?.root?.material])if(m)apply(m)
}
