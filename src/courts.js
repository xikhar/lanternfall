import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { Batch, add, blend, shade } from './batch.js'
import { column, lantern, rail, string, BRONZE, DARK, GOLD, RUST, VERMILION } from './kit.js'
import { roof } from './roofs.js'
import { PI, TAU, mix, clamp } from './route.js'
import { garden } from './trees.js'
import { fireBowl } from './fire-bowl.js'
import { moonGate, courtInlay, courtFinishes, brazierStand, shadeHearths, hearthX, hearthInset } from './moon-gate.js'
import {castGLSL,pressureGLSL} from './shadow.js'

const sides = [-1, 1]
const garnet = 0x671a15, cinnabar = 0xa73321, ink = 0x231719, copper = 0x976034
const tile = 0x075947, blueStone = 0x535861

// Each entry is a pair of mirrored lamps in section space. Reflect them in
// the same plane as the controller floor, with normal noise for rain streaks.
function pavingMaterial(mats, lights, section) {
  const sources = lights.slice(0, 12).map(([x, y, v, brightness]) => new T.Vector4(x, y, -v, brightness))
  return new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: {
      ...mats.frame,
      atlas: {value:mats.slabs.relief},
      albedo: {value:mats.slabs.ore},
      lamps: { value: sources },
      mirrorColor: { value: null },
      mirrorProjection: { value: new T.Matrix4() },
      mirrorStrength: { value: 0 },
      extent: { value: new T.Vector2(section.w/2,section.l) }
    },
    defines: { LAMPS: sources.length, [section.kind.toUpperCase()]: 1 },
    vertexShader: `
      attribute float hearth;
      varying vec2 tile,rect;
      uniform mat4 mirrorProjection;
      varying vec4 reflection;
      varying vec3 tone, V, W, pos;
      varying float glow;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.);
        V = (cameraPosition - p.xyz) * mat3(modelMatrix);
        W = p.xyz;
        reflection = mirrorProjection * vec4(position.x,-position.z,0.,1.);
        pos = position;
        tile = uv;
        // Batch emits each paving slab as four consecutive indexed vertices.
        int corner=gl_VertexID%4;
        rect=vec2((corner==1||corner==2)?1.:0.,corner>=2?1.:0.);
        tone = color;
        glow = hearth;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 tile,rect;
      varying vec4 reflection;
      varying vec3 tone, V, W, pos;
      varying float glow;
      uniform sampler2D atlas, albedo, mirrorColor;
      ${castGLSL}
      ${pressureGLSL}
      uniform float mirrorStrength, level, duel;
      uniform vec4 courtSurface;
      uniform vec3 courtLight;
      uniform vec2 extent;
      uniform vec3 mist, primary, secondary, beacon, moonDir;
      uniform vec4 bell, barrel;
      uniform vec4 lamps[LAMPS];
      uniform float haze, flame;
      float shadow(vec3 foot) {
        vec3 d = W - foot;
        float r2 = dot(d.xz,d.xz);
        vec2 direction = normalize(moonDir.xz);
        vec2 projection = d.xz + direction * .91;
        vec2 axes = vec2(dot(projection,direction),dot(projection,direction.yx*vec2(-1.,1.)));
        float penumbra = exp(-dot(axes*vec2(.68,5.2), axes))*.38;
        return (1.-smoothstep(.25,1.7,abs(d.y))) * min(.92,penumbra + .66*exp(-6.*r2) + .24*exp(-1.72*r2));
      }
      // Contact from the broad bronze rim, including as it rolls from its
      // flat end to the side. Sample distance to the actual finite barrel.
      float ironContact(){
        if(bell.w<=0.)return 0.;
        vec3 p=W-bell.xyz;
        float along=dot(p,barrel.xyz);
        vec2 gap=vec2(abs(along)-barrel.w,length(p-along*barrel.xyz)-bell.w);
        gap=max(gap,vec2(0.));
        float d=dot(gap,gap);
        return .72*exp2(-d*219.)+.25*exp2(-d*25.);
      }
      float shadeLine(float t, float radius, float softness) {
        return 1.-smoothstep(radius,radius+softness,abs(t));
      }
      float occlusion() {
        float x = abs(pos.x), edge = extent.x-x, v = -pos.z;
        float rail = .72+.28*smoothstep(.095,.986,edge);
        float side = min(1.,smoothstep(.08,1.87,edge));
        float lattice = shadeLine(mod(v+pos.x*.41,2.09)-1.045,.078,.081);
        rail *= 1.-.46*(1.-side)*lattice;
        #ifdef GALLERY
          float width = (extent.y-11.64)/max(2.,floor((extent.y-11.64)/4.2+.5));
          float projected = v-10.99+.66*edge*sign(pos.x);
          float dt = mod(projected+width*.5,width)-width*.5;
          float column = shadeLine(dt,.127,.14+.092*edge);
          column *= 1.-smoothstep(2.31,4.71,edge);
          float covered = smoothstep(9.3,11.3,v);
          return rail * mix(.91,(.81-.42*column),covered);
        #elif defined(COURT)
          float wall = (1.-smoothstep(1.43,3.46,extent.y-v))*smoothstep(2.73,3.93,x);
          float base = length(vec2(x-${hearthX},v-extent.y+${hearthInset}));
          return rail * (1.-.46*wall) * smoothstep(-.04,.89,base);
        #else
          float z = abs(v-extent.y+4.);
          float pillar = length(vec2(x-5.194,z-3.41));
          float altar = length(vec2(x-3.586,v-extent.y+1.176));
          float gong = length(vec2(x,z));
          return rail * (.55+.45*smoothstep(1.45,4.6,gong)) * smoothstep(.18,1.39,pillar) * smoothstep(.13,.87,altar);
        #endif
      }
      void main() {
        // The stone maps are physical channels rather than an sRGB image.
        // R is mineral concentration, G is roughness, B the iron vein.
        vec2 uvRock=tile*.275;
        vec3 ore=texture2D(albedo,uvRock).rgb;
        vec3 relief=texture2D(atlas,uvRock).rgb;
        vec3 waver=texture2D(atlas,pos.xz*.146).rgb;
        vec3 vein=texture2D(albedo,mat2(.176,.482,-.482,.176)*tile+.047).rgb;
        vec2 joint=min(rect,1.-rect);
        float edge=min(joint.x,joint.y);
        float fracture=clamp(.55*(ore.b-.47)+.29*(vein.b-.47)+.42*(.6-ore.r),-.38,.74);
        float crumble=clamp(edge+.008*(relief.b-.5)-.008*fracture,0.,1.);
        float bevel=smoothstep(.001,.014,crumble);
        float raised=smoothstep(.009,.041,crumble);
        float wet=clamp((.146+.73*smoothstep(.26,.74,1.39-.54*relief.b-.68*waver.b-.46*ore.g))*courtSurface.x,0.,1.);
        vec2 slope=(relief.rg-.5)*mix(.84,.40,wet)+(waver.rg-.5)*.253;
        slope+=vec2(joint.x<joint.y?sign(rect.x-.5):0.,joint.x>=joint.y?-sign(rect.y-.5):0.)*.071*(1.-raised);
        slope.y=-slope.y;
        vec3 normal=normalize(vec3(slope.x*courtSurface.z,1.,slope.y*courtSurface.z));
        vec3 view=normalize(V);
        vec3 ray=reflect(-view,normal);
        float nDotV=clamp(dot(normal,view),0.,1.);
        float fresnel=.031+.969*pow(1.-nDotV,5.);
        float grain=clamp(.57*(ore.r-.5)+.42*(vein.r-.5)+.11*(relief.b-.5),-.48,.47);
        float rough=clamp(.41+.44*ore.g+.18*vein.g-.44*wet+.21*fracture,.14,.86);
        float lamplight=0.;
        if(level>.5)for(int i=0;i<LAMPS;i++){
          vec4 src=lamps[i];
          vec3 delta=src.xyz-vec3(abs(pos.x),pos.yz);
          vec3 dir=normalize(delta);
          vec3 path=vec3(ray.x*sign(pos.x),ray.yz);
          float shine=clamp(dot(path,dir),0.,1.);
          float falloff=1./(1.+.008*dot(delta,delta));
          float power=mix(680.,121.,rough);
          float scattering=pow(shine,26.)*.051+pow(shine,power*.25)*.203;
          float core=pow(shine,power*1.86)*(1.48-.92*rough);
          lamplight+=src.w*(scattering+core)*falloff;
        }
        lamplight*=courtLight.x;
        // Damp mica retains blue-grey daylight. Dolomite and dark fissures
        // interrupt the light even inside each individual reflection.
        vec3 fire=vec3(1.,.356,.115);
        float light=glow*flame+1.42*pow(1.-smoothstep(.1,4.9,length(W-beacon)),2.);
        float glint=smoothstep(.34,.95,ray.y);
        float room=occlusion();
        float mineral=clamp(.94+4.25*grain-.99*fracture,.104,2.82);
        vec3 tint=mix(tone,vec3(dot(tone,vec3(.296,.596,.108))),.54);
        vec3 moon=vec3(.44,.692,.888);
        vec3 result=tint*courtLight.z*mineral*(moon*.845+fire*light*.75)*(1.-.22*wet);
        result*=room;
        float skim=1.-smoothstep(.028,.58,nDotV);
        float silver=clamp(.341+1.58*grain+.21*wet,.06,1.1);
        result+=courtLight.y*moon*(.0028+skim*.067+.008*glint)*silver;
        result+=(.10+.93*wet)*(moon*.045*fresnel+fire*lamplight*.72)*(1.-.37*rough);
        if(mirrorStrength>.001) {
          vec2 uv=reflection.xy/max(.00001,reflection.w);
          vec2 offset=normal.xz*vec2(.084,.214)*(1.+.27*rough);
          float border=1.-smoothstep(.443,.512,max(abs(uv.x-.5),abs(uv.y-.5)));
          vec3 glaze=textureLod(mirrorColor,clamp(uv+offset,.001,.999),max(0.,.08+rough*2.85+courtSurface.w*.61)).rgb;
          float weight=mirrorStrength*(.04+.89*wet)*(.078+.61*fresnel)*border;
          result=mix(result,glaze*1.09,clamp(weight*courtSurface.y,0.,.68));
        }
        result*=.31+.69*bevel;
        result*=1.-.27*smoothstep(.12,.35,vein.b-.48);
        float body=max(shadow(primary),shadow(secondary));
        float footprint=body>.005?pressure(W):0.;
        float touch=max(ironContact(),footprint);
        result*=1.-min(.967,shadowContact*(.54*body+1.075*touch));
        result*=1.-castShade(W)*.87;
        result=mix(result,mist*.57,1.-exp(-max(length(V)-12.,0.)*haze*.7));
        gl_FragColor=vec4(max(result,vec3(.001)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}
// Restrict the low-resolution reflected view to this section and its actors.
// It excludes the floor itself, avoiding recursive gallery / court captures.
const horizontal=new T.Matrix4().makeRotationX(-PI/2)
function fitReflection(group, section) {
  const stone=group.children.find(m=>m.material?.uniforms?.mirrorStrength)
  const uniforms=stone.material.uniforms
  const pos=new T.Vector3(), inv=new T.Matrix4(), look=new T.Vector3()
  const prevPos=new T.Vector3(),prevDir=new T.Vector3()
  let lastCapture=-Infinity
  const reflectedScene=new T.Scene()
  reflectedScene.matrixWorldAutoUpdate=false
  const frustum=new T.Frustum(),projection=new T.Matrix4()
  const actorSphere=new T.Sphere(new T.Vector3(),1.54)
  // At the roughness of wet slate, individual loose hair strands and cuff
  // trims fall below a pixel. Keep the main skinned silhouette in the mirror.
  const collectPart=mesh=>{
    if(mesh.isMesh&&mesh.geometry.attributes.position.count>=500)reflectedScene.children.push(mesh)
  }
  const reflection=new Reflector(new T.BufferGeometry(),{textureWidth:512,textureHeight:288,multisample:0,clipBias:.0015})
  const target=reflection.getRenderTarget()
  target.texture.type=T.UnsignedByteType
  target.texture.generateMipmaps=true
  target.texture.minFilter=T.LinearMipmapLinearFilter
  uniforms.mirrorColor.value=target.texture
  uniforms.mirrorProjection.value=reflection.material.uniforms.textureMatrix.value
  stone.material.addEventListener('dispose',()=>{
    reflection.geometry.dispose()
    reflection.dispose()
  })
  stone.onBeforeRender=(renderer,scene,camera)=>{
    uniforms.mirrorStrength.value=0
    const quality=uniforms.level?.value??2
    if(quality<1 || !camera.isPerspectiveCamera || !renderer.isWebGLRenderer || stone.userData.disableReflections){
      lastCapture=-Infinity
      return
    }
    pos.setFromMatrixPosition(camera.matrixWorld)
    inv.copy(stone.matrixWorld).invert()
    pos.applyMatrix4(inv)
    const outside=Math.max(0,Math.abs(pos.x)-section.w*.5,-pos.z-section.l,pos.z)
    if(pos.y<=.075 || pos.y>12 || outside>7)return
    look.setFromMatrixColumn(camera.matrixWorld,2).negate().transformDirection(inv)
    if((pos.z>1 && look.z>.4) || (-pos.z>section.l+1 && look.z<-.4))return
    uniforms.mirrorStrength.value=clamp((7-outside)/5.65)*clamp((12-pos.y)/7)
    const w=quality>1?768:288
    const dt=uniforms.clock.value-lastCapture
    if(dt>0 && w===target.width) {
      const motion=pos.distanceToSquared(prevPos), alignment=look.dot(prevDir)
      if(quality===1 && motion<.19 && alignment>.982 && dt<.04)return
      if(quality===2 && motion<.0016 && alignment>.9998 && dt<.032)return
    }
    lastCapture=uniforms.clock.value
    prevPos.copy(pos);prevDir.copy(look)
    if(w!==target.width)target.setSize(w,w*9/16)
    reflection.matrixWorld.multiplyMatrices(stone.matrixWorld,horizontal)
    reflectedScene.environment=scene.environment
    reflectedScene.environmentIntensity=scene.environmentIntensity
    const list=reflectedScene.children
    list.length=0
    for(const m of group.children) {
      if(m===stone || m.isPoints || m.userData.skipReflection)continue
      if(quality<2 && ((m.isGroup && m.name!=='Bell') || m.geometry?.isInstancedBufferGeometry))continue
      list.push(m)
    }
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const m of scene.children){
      if(m.isLight || (m.isMesh && m.renderOrder===-1000))list.push(m)
      if(quality<2 || !m.visible || (m.name!=='Lantern courier' && m.name!=='Gate keeper'))continue
      const center=actorSphere.center.setFromMatrixPosition(m.matrixWorld)
      center.y=2*stone.matrixWorld.elements[13]-center.y-.924
      if(frustum.intersectsSphere(actorSphere))m.traverseVisible(collectPart)
    }
    const reset=renderer.info.autoReset
    renderer.info.autoReset=false
    try {reflection.onBeforeRender(renderer,reflectedScene,camera)}
    finally {renderer.info.autoReset=reset}
  }
  return group
}
function floor(b, s, sources, base = blueStone, spacing = 1.18) {
  b.mats = { ...b.mats, paving: pavingMaterial(b.mats, sources, s) }
  // Leave frame uniform references intact when adjusting individual finishes.
  const finish=(source,properties)=>new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,
    vertexShader:source.vertexShader,fragmentShader:source.fragmentShader,
    uniforms:{...source.uniforms,...Object.fromEntries(Object.entries(properties).map(([k,value])=>[k,{value}]))}
  })
  b.mats.fret=finish(b.mats.fret,{reference:new T.Vector3(.171,.171,.171),power:1.18})
  const cols = Math.ceil(s.w / spacing), rows = Math.ceil(s.l / (spacing * .8))
  const W = s.w / cols, D = s.l / rows
  b.box('dark', 0x18151a, 0,-.23,s.l/2,s.w,.436,s.l)
  for (let j=0; j<rows; ++j) {
    let last = -s.w/2, depth = j * D
    const offset = (j%2) * .41
    for (let i=0; i<cols+offset; ++i) {
      const jitter=.109*Math.cos(i*4.74+3.9*j)*Math.sin(i*.35+j*5.29)
      let next = i+1>=cols+offset?s.w/2:-s.w/2+(i+1-offset+jitter)*W
      const edge = .006+b.random()*.0045
      const L = last+edge, R = next-edge, Z = depth+edge, E = depth+D-edge
      const shadeFactor = (.74+b.random()*.433) * (.68+.32*clamp((s.w/2-Math.abs((L+R)/2))/1.5))
      let c = shade(base, shadeFactor)
      if (i===0 || i===cols+Math.ceil(offset)-1) c = shade(c,.77)
      b.quad('paving', c, [L,0,Z],[R,0,Z],[R,0,E],[L,0,E],[R-L,E-Z,b.random()*10,b.random()*10])
      b.quad('dark',shade(c,.282),[L,0,Z],[R,0,Z],[R,-.01,depth],[L,-.01,depth])
      b.quad('dark',shade(c,.29),[L,0,Z],[L,0,E],[last,-.009,E],[last,-.009,Z])
      b.quad('dark',shade(c,.21),[L,0,E],[R,0,E],[R,-.01,depth+D],[L,-.01,depth+D])
      b.quad('dark',shade(c,.375),[R,0,Z],[R,0,E],[next,-.009,E],[next,-.009,Z])
      last = next
    }
  }
}

// Bronze inlay at the threshold, repeated on the final dais.
function pavementBand(b, x, v, w, l, c = copper) {
  b.quad('metal',c,[x-w/2,.007,v],[x+w/2,.007,v],[x+w/2,.007,v+l],[x-w/2,.007,v+l])
}
function pathBand(b,x,v,length,tint = copper) {
  pavementBand(b,x,v,.102,length,tint)
  for(const side of sides) pavementBand(b,x+side*.09,v,.018,length,BRONZE)
  for(let i=.23;i<length;i+=.72) {
    b.quad('metal',GOLD,[x-.037,.009,v+i],[x,.009,v+i-.064],[x+.037,.009,v+i],[x,.009,v+i+.064])
  }
}

// A single repeat spans the entire gold band, including its top and bottom
// key pattern. On long tie beams the pattern repeats an integer number of times.
function frieze(b,x,y,v,width,height) {
  const l=x-width/2,r=x+width/2,d=y-height/2,t=y+height/2
  b.quad('fret',0x776661,[l,d,v],[r,d,v],[r,t,v],[l,t,v],[Math.max(1,Math.round(width*.365/height)),.367,0,.316])
  for(const sign of sides)b.box('metal',copper,x,y+sign*(height*.5+.011),v,width+.02,.031,.038)
}

// A silk valance hanging between two points. The hems and body share the
// same rest curve and wind displacement, with zero motion at either pin.
function valance(b,left,right,y,z,sag,height,tint) {
  const n=Math.max(16,Math.ceil((right-left)/.13))
  const p=(u,h)=>{
    const f=Math.sin(u*PI)
    return [mix(left,right,u),y-sag*f-h*height*(.58+.42*f),
      z-(.087+.083*h)*f*Math.sin(18*PI*u)]
  }
  const bend=(u,h)=>Math.sin(u*PI)*(.027+.075*h)
  for(let i=0;i<n;i++) {
    const l=i/n,r=(i+1)/n
    for(const [lo,hi,k] of [[0,.11,'metal'],[.11,.82,'silk'],[.82,.94,'metal'],[.94,1,'silk']]) {
      const c=k==='metal'?BRONZE:tint
      b.quad(k,c,p(l,lo),p(r,lo),p(r,hi),p(l,hi),[(right-left)/n,(hi-lo)*height,(right-left)*l,lo*height],
        [bend(l,lo),bend(r,lo),bend(r,hi),bend(l,hi)])
    }
  }
}

function pennant(b,x,y,v,width,height,tint) {
  const rod=width*.64
  b.rod('metal',BRONZE,[x-rod,y,v],[x+rod,y,v],.043,7)
  for(const sign of sides) {
    b.ball('metal',GOLD,x+sign*rod,y,v,.083,.067,.067,7,4)
    b.rod('metal',copper,[x+sign*width*.423,y,v],[x+sign*width*.423,y,v+.37],.044,6)
  }
  const rows=[0,.102,.156,.385,.59,.726,.807,.919,.956,1]
  const point=(u,h)=>{
    const crease=Math.sin(u*PI*6+h*.837)
    return [x+width*(u-.5),y-h*height+Math.sin(u*PI)*.214*h**4,v-.12*h+.047*crease]
  }
  const flex=(u,h)=>.109*h*h*(.7+.13*Math.sin(PI*u*3.))
  for(let i=0;i<17;i++)for(let j=0;j<rows.length-1;j++) {
    const l=i/17,r=(i+1)/17,t=rows[j],d=rows[j+1]
    const k=i===0||i===16||j===1||j===7?'metal':j===6?'fret':'silk'
    const c=k==='metal'?0xb97938:k==='fret'?0x89674a:tint
    const uv=k==='fret'?[1.9/17,.369,l*1.9,.32]:[width/17,(d-t)*height,l*width,t*height]
    b.quad(k,c,point(l,t),point(r,t),point(r,d),point(l,d),uv,[flex(l,t),flex(r,t),flex(r,d),flex(l,d)])
  }
}

function balcony(b,x,start,span,tint,granite=false) {
  let count = Math.ceil(span/2.15)
  let size = span/count
  b.box('stone',0x635757,x,.063,start+span/2,.38,.128,span)
  for (let i=0;i<=count;i++) {
    const v=start+size*i
    b.box('wood',tint,x,.559,v,.179,1.1,.179)
    b.box('wood',garnet,x,1.122,v,.21,.093,.21)
    b.box(granite?'wood':'metal',granite?0x633824:BRONZE,x,1.168,v,.24,.048,.24)
    b.lathe(granite?'stone':'metal',granite?0x7d7467:BRONZE,x,1.186,v,[[0,.108],[.072,.11],[.117,.074],[.165,.022]],8)
    if(i===count) continue
    for(const sign of sides){
      const z=v+size/2
      for(const [dist,y,h] of [[.421,.516,.56],[.151,.516,.56],[.28,.516,.216]]) {
        b.box('wood',tint,x,y,z+sign*dist*size,.057,h,.041)
      }
      for(const h of [.4,.634]) b.box('wood',tint,x,h,z+sign*.283*size,.056,.042,size*.271)
    }
    b.box('wood',tint,x,.516,v+size/2,.065,.59,.076)
    b.box(granite?'wood':'metal',granite?0x77492f:BRONZE,x,.516,v+size/2,.082,.078,.086)
  }
  for(const [h,w] of [[.225,.057],[.81,.059],[1.014,.103]]) {
    b.box('wood',tint,x,h,start+span/2,w*1.52,w,span)
  }
  b.box('wood',granite?0x7e392a:0xbf5f3c,x,1.068,start+span/2,.136,.013,span)
}

function cornice(b,x,y,z,side,scale=1) {
  b.frame(x,y,z,0,()=>{
    // Successively wider bracket blocks transfer the load to the pillar.
    for(let tier=0;tier<3;tier++){
      let w=.71+tier*.39,h=.17*tier
      b.box('wood',tier%2?0xbe4626:garnet,0,h,0,w,.14,.39)
      b.box('wood',tier%2?garnet:VERMILION,0,h+.085,0,.35,.13,w*.91)
      for(const sign of sides) {
        b.box('wood',cinnabar,0,h+.117,sign*(w*.455-.113),.39,.168,.26)
        b.box('metal',copper,sign*(w*.5-.056),h+.009,0,.045,.18,.44)
      }
    }
    for(const sign of sides){
      b.beam('wood',garnet,[0,-.47,sign*.08],[0,.18,sign*1.04],.172,.115)
      b.beam('wood',RUST,[side*.05,-.27,sign*.14],[side*.69,.42,sign*.39],.132,.105)
    }
  },scale)
}

function lampPaper(mats) {
  return new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,
    uniforms:{...mats.frame,cloth:mats.silk.uniforms.albedo},
    vertexShader:`
      varying vec2 st;
      varying vec3 dye;
      varying float distanceToLamp,face;
      void main() {
        vec4 w=modelMatrix*vec4(position,1.);
        vec3 d=cameraPosition-w.xyz;
        distanceToLamp=length(d);
        face=abs(dot(normalize(d),mat3(modelMatrix)*normal));
        dye=color;
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`
      uniform float clock,haze;
      uniform sampler2D cloth;
      uniform vec3 mist;
      varying vec2 st;
      varying vec3 dye;
      varying float distanceToLamp,face;
      float rib(float cycles) {
        float w=max(.054,fwidth(cycles)*.5);
        float edge=abs(fract(cycles+.5)-.5);
        return (1.-smoothstep(.038,.038+w,edge))*(1.-smoothstep(.09,.81,w));
      }
      void main(){
        float print=texture2D(cloth,st*vec2(2.31,1.137)).r;
        float fiber=clamp(.79+.72*print,.63,1.19);
        float wire=.4*rib(st.x*16.)+.235*rib(st.y*12.);
        float crest=1.-smoothstep(.16,.5,abs(st.y-.5));
        vec3 c=dye*(1.-wire)*fiber*(.87+.27*face);
        c+=vec3(.081,.047,.003)*crest*face*(1.-wire);
        c*=1.02+.044*sin(clock*3.47+st.y*.74);
        float fog=1.-exp(-max(0.,distanceToLamp-10.)*haze*.78);
        gl_FragColor=vec4(mix(c,mist,fog),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
}

// A fluted shade with crushed-red silk at the ribs and warm paper between them.
function silkLamp(b,x,y,z,r,amber=false,tall=false,tasselScale=1) {
  b.mats.paper ??= lampPaper(b.mats)
  const a = amber ? [0x782904,0xd25d0e,0xffa12a,0xffd664] : [0x550203,0xac0e04,0xeb2408,0xff420e]
  const h = r * (tall?1.22:.83)
  const profile=[
    [-h,.43*r,a[0]],[-h*.83,.76*r,a[1]],[-h*.53,.942*r,a[2]],
    [0,r,a[3]],[h*.57,.935*r,a[2]],[h*.87,.713*r,a[1]],[h,.43*r,a[0]]
  ]
  const uv=b.group('paper').uv
  let k=uv.length
  b.lathe('paper',a[2],x,y,z,profile,32,1,-.042)
  for(let i=0;i<profile.length-1;i++) {
    const t=.5+.5*profile[i][0]/h,u=.5+.5*profile[i+1][0]/h
    for(let j=0;j<32;j++) {
      const l=j/32,r=(j+1)/32
      uv[k++]=l;uv[k++]=t;uv[k++]=r;uv[k++]=t
      uv[k++]=r;uv[k++]=u;uv[k++]=l;uv[k++]=u
    }
  }
  for(const sign of sides) b.lathe('metal',BRONZE,x,y+sign*h,z,[[-.13*r,.29*r],[0,.458*r],[.094*r,.43*r]],10)
  b.rod('wood',DARK,[x,y+h,z],[x,y+h+r*1.01,z],r*.032,4,r*.032,false)
  const t=r*tasselScale
  b.lathe('silk',VERMILION,x,y-h,z,[
    [-1.2*t,.086*r,0x941103],[-.55*t,.052*r,0xc51c07],[-.47*t,.092*r,0xeca53c],
    [-.378*t,.033*r,0x7a2209],[0,.047*r,0xad3925]
  ],6)
  for(let j=0;j<4;j++) {
    const a=j*TAU/4
    const p=[x+r*.058*Math.cos(a),y-h-t*.56,z+r*.058*Math.sin(a)]
    const q=[x+r*.101*Math.cos(a),y-h-t*(1.185+.129*Math.cos(j*3.12)),z+r*.105*Math.sin(a)]
    const d=[r*.031,0,-r*.021]
    const wind=.047*tasselScale
    b.quad('silk',j%2?0x911806:0xfa3d0e,p,add(p,d),add(q,d),q,null,[0,0,wind,wind])
  }
  b.glow(x,y,z,r*7.63,amber?0xff8420:0xff2d0f,amber?.74:.53)
  b.light(x,y,z,r*8.51,amber?1.61:.91)
}

function foundation(b,s,bridge=false) {
  const x=s.w/2
  b.box('dark',ink,0,-.7,s.l/2,s.w-.092,.8,s.l-.08)
  for(const side of sides){
    b.box('wood',RUST,side*(x-.16),-.37,s.l/2,.42,.37,s.l)
    b.box('metal',copper,side*(x+.057),-.28,s.l/2,.062,.047,s.l)
    b.box('wood',cinnabar,side*(x-.045),-.87,s.l/2,.27,.14,s.l)
    for(let j=1;j<s.l;j+=1.22){
      b.box('wood',garnet,side*(x-.073),-.622,j,.352,.472,.17)
      b.box('metal',BRONZE,side*(x+.113),-.679,j,.041,.111,.111)
    }
  }
  if(!bridge) {
    b.box('hill',0x3f4142,0,-5.16,s.l*.52,s.w-1.43,8.44,s.l*.93)
    for(let side of sides) {
      for(let j=0;j<7;j++){
        let x=(s.w/2-1.47)*side
        let v=1.84+(s.l-3.42)*j/6
        b.rod('hill',shade(0x364049,.81+b.random()*.39),[x*.67,-24-21*b.random(),v],[x,-.93,v],3.8,7,1.46)
      }
    }
    return
  }
  // Side-view silhouette. Two interleaved timber arches support the flat roadway.
  for(const side of sides) {
    let x=side*(s.w/2-.64)
    for(let bank=0;bank<2;bank++){
      const n=10
      const arch=t=>-4.67+3.23*Math.sin(t*PI)-.27*bank
      for(let j=0;j<n;j++){
        const a=clamp((j-bank*.45)/n),c=clamp((j+1-bank*.45)/n)
        let u=x+side*bank*.24
        b.beam('wood',bank?RUST:garnet,[u,arch(a),s.l*a],[u,arch(c),s.l*c],.31,.33)
        b.beam('wood',RUST,[u,arch(a),s.l*a],[u,-.9,s.l*a],.26,.28)
        b.beam('wood',0x49231e,[u,arch(a),s.l*a],[u,-.92,s.l*c],.178,.157)
      }
    }
    b.box('wood',garnet,x,-2.86,s.l-.21,.5,4.281,.34)
  }
}

export function buildGallery(mats,s) {
  const b = new Batch(mats, 25121+s.id)
  const x=s.w/2, L=s.l, span=L-11.64, bays=Math.max(2,Math.round(span/4.2))
  const start=10.99, width=span/bays, high=s.district===3
  const lamps = [[x-.78,2.64,2.12,1.05],[x-.78,2.64,7.06,1.05]]
  for(let i=0;i<bays;i++) lamps.push([x-.49,3.11,start+width*(i+.5),1.10])
  floor(b,s,lamps,0x55515b,.93)
  foundation(b,s,true)
  for(const side of sides) {
    balcony(b,side*(x-.089),0,L,RUST)
    pathBand(b,side*(x-1.57),0,L,0x754d34)
    for (const v of [2.12,7.06]) {
      const a=side*(x-.114)
      column(b,a,0,v,3.57,.098,RUST)
      b.box('wood',cinnabar,a-side*.296,3.47,v,1.32,.11,.13)
      b.beam('wood',RUST,[a,3.02,v],[a-side*.48,3.45,v],.093,.095)
      silkLamp(b,a-side*.67,2.786,v,.309,high)
      b.rod('wood',DARK,[a-side*.67,3.42,v],[a-side*.67,3.04,v],.017,5)
      b.light(a-side*.6,1.58,v,4.01,.68)
    }
    let a=side*(x-.18)
    b.box('wood',garnet,a,4.575,start+span/2,.425,.359,span+1.26)
    b.box('wood',cinnabar,a,4.308,start+span/2,.308,.171,span+1.07)
    b.box('metal',copper,a,4.336,start+span/2,.345,.044,span+1.09)
    for(let i=0;i<=bays;i++){
      const v=start+width*i
      column(b,a,0,v,3.987,.225,garnet)
      cornice(b,a,3.992,v,side)
      if(i===bays) continue
      for(let j=0;j<3;j++){
        const z=v+width*(j+.5)/3
        silkLamp(b,side*(x-.442),3.452,z,.324,high&&j!==1)
        b.rod('wood',DARK,[side*(x-.442),3.711,z],[side*(x-.442),4.35,z],.019,5)
        b.light(side*(x-.66),1.97,z,3.85,.24)
      }
    }
    for(const v of [start,L-.65]) {
      b.box('wood',RUST,side*x,4.674,v,1.946,.17,.189)
      string(b,side*(x+.863),4.11,v,5,.223)
    }
  }
  // The first ten metres remain clear for high or late landings.
  b.frame(0,6.98,10.728,0,()=>roof(b,{w:s.w+2.32,l:L-10.728,fold:2.07},1,tile))
  for(let i=0;i<=bays;i++) {
    const v=start+width*i
    b.box('wood',garnet,0,4.789,v,s.w+.63,.428,.406)
    b.box('metal',copper,0,4.594,v,s.w-.42,.038,.444)
    b.box('wood',0x2a5444,0,4.765,v,s.w-1.67,.173,.418)
    for(const sign of sides)frieze(b,0,4.784,v+sign*.217,s.w-1.63,.25)
    for (const side of sides) {
      b.beam('wood',garnet,[side*(x-.309),4.67,v],[0,6.31,v],.227,.24)
      b.beam('wood',cinnabar,[side*(x-.205),3.96,v],[side*(x-1.428),4.751,v],.159,.142)
      b.box('wood',RUST,side*(x-1.42),5.082,v,.198,.557,.233)
    }
    if(i===0 || i===bays) {
      // A full jump places the camera at 3.83 m under these two beams.
      // Keep even the free ends of the tassels above 4 m.
      for(let j=-3;j<=3;j++) {
        const u=j*1.158
        silkLamp(b,u,4.353,v-.26,.239,high,false,.418)
      }
      if(high)for(const sign of sides) {
        const mid=sign*2.207
        valance(b,mid-2.143,mid+2.143,4.662,v-.113,.348,.239,0xdcc098)
      }
    }
  }
  b.box('wood',RUST,0,6.376,start+span/2,.293,.291,span+1.25)
  for (const side of sides) {
    for(let k=0;k<4;k++) {
      const f=(k+.65)/4
      b.box('wood',RUST,side*f*x,6.45-1.8*f,start+span/2,.115,.11,span+1.038)
    }
  }
  // A projecting skirt of tiles hides the joists from high swing angles.
  for(const side of sides) {
    for(let j=0;j<66;j++) {
      const z0=s.l*j/66,z1=s.l*(j+1)/66
      const height=t=>-1.14+.21*Math.pow(Math.abs(2*t/s.l-1),10)
      const color=shade(tile,.57+b.random()*.49)
      b.quad('jade',color,[side*(x-.71),-.63,z0],[side*(x-.71),-.63,z1],[side*(x+.58),height(z1),z1],[side*(x+.58),height(z0),z0])
      b.rod('jade',color,[side*(x-.68),-.634,z0],[side*(x+.615),height(z0),z0],.073,5,.08,false)
    }
    b.box('wood',garnet,side*(x+.021),-1.138,L/2,.43,.186,L)
    for(let i=0;i<8;i++) string(b,side*(x+.25),-1.38,1.08+i*(L-2.16)/7,3,.159,true)
  }
  return fitReflection(b.finish('Gallery of the moon'),s)
}

function medallion(b, v, r, count, bright=false) {
  const brass=bright?0xe7a14d:0x91663c
  const inner=bright?0xc77c32:0x78553a
  const p=(a,rad,h=.012)=>[r*rad*Math.cos(a),h,v+r*rad*Math.sin(a)]
  const steps=count*14
  for(let i=0;i<steps;i++) {
    const a0=i*TAU/steps,a1=(i+1)*TAU/steps
    for(const [size,width,c] of [[1,.015,brass],[.949,.006,inner],[.339,.013,brass],[.379,.008,inner]]) {
      b.quad('metal',c,p(a0,size),p(a1,size),p(a1,size-width),p(a0,size-width))
    }
  }
  for(let i=0;i<count;i++) {
    let axis=i*TAU/count
    for(let sign of sides) {
      const q=(j,t)=>{
        const a=axis+sign*(Math.sin(PI*j)*.69+t)*PI/count
        return p(a,.376+.499*j)
      }
      for(let j=0;j<20;j++) {
        b.quad('metal',inner,q(j/20,0),q((j+1)/20,0),q((j+1)/20,.043),q(j/20,.043))
      }
    }
    b.quad('metal',brass,p(axis,.884),p(axis-.031,.91),p(axis,.94),p(axis+.031,.91))
    b.quad('metal',[brass,inner,brass,shade(brass,1.38)],p(axis,.041),p(axis-.086,.23),p(axis,.308),p(axis+.086,.23))
  }
}

// The long edge of this tiled coping follows the curved wall profile, while
// the drip tiles turn perpendicularly towards the front and rear of the gate.
function coping(b,start,end,v,height,halfDepth,crest,color=tile) {
  const n=Math.ceil((end-start)/.268)
  for(const side of sides) {
    let edge=v+halfDepth*side
    for(let j=0;j<n;j++) {
      const l=mix(start,end,j/n),r=mix(start,end,(j+1)/n)
      const p=(x,t,up=0)=>[x,height(x)+crest*clamp(1-t)**1.53+up,v+(edge-v)*t]
      b.quad('wood',garnet,p(l,1,-.235),p(r,1,-.235),p(r,1),p(l,1))
      b.quad('wood',DARK,p(l,1,-.239),p(r,1,-.239),p(r,0,-.239),p(l,0,-.239))
      const hue=shade(color,.68+b.random()*.55)
      for(let k=0;k<3;k++) {
        let t=k/3,u=(k+1)/3
        b.quad('jade',hue,p(l,t),p(r,t),p(r,u),p(l,u))
        b.rod('jade',hue,p(l,t,.036),p(l,u,.036),.071,6,.078,false)
      }
      b.rod('metal',BRONZE,p(l,1,.036),p(l,1.057,.036),.074,7,.077)
      b.beam('wood',VERMILION,p(l,1,-.166),p(r,1,-.166),.067,.077)
      if(side>0) b.rod('jade',color,p(l,0,.079),p(r,0,.079),.109,8,.112,false)
    }
  }
  for(let endPoint of [start,end]) {
    let z=height(endPoint)+crest+.119
    b.rod('jade',color,[endPoint,z,v],[endPoint+(endPoint===start?-.28:.28),z+.237,v],.148,8,.067)
  }
}

function brazier(b,x,v,scale=1) {
  b.frame(x,0,v,0,()=>{
    brazierStand(b)
    fireBowl(b)
    b.light(0,1.91,0,4.28,2.56)
  },scale)
}

export function buildCourt(mats,s) {
  const b=new Batch(mats,9990+s.id)
  const h=s.w*.5, L=s.l, flavor=clamp(s.tree??((s.duel||1)-1),0,3)
  const lamps=[[hearthX,1.59,L-hearthInset,3.53],[h-1.32,3.83,L*.66,1.16],[h-.67,3.33,L*.3,.83]]
  floor(b,s,lamps,[0x64625e,0x716162,0x616164,0x655d59][flavor],1.29)
  foundation(b,s)
  courtFinishes(b)
  const trees=garden(b,s,flavor,silkLamp)
  for(const sign of sides){
    balcony(b,sign*(h+.079),-.197,L-.943,0x6d2118,true)
    b.box('stone',blueStone,sign*(h+5.24)*.5,-.089,-.173,h-5.24,.17,.386)
    b.frame(sign*5.24,0,-.197,sign*PI/2,()=>balcony(b,0,0,h-5.24,0x6d2118,true))
    brazier(b,sign*hearthX,L-hearthInset)
  }
  courtInlay(b,s)
  moonGate(b,s)
  const group=b.finish('Court and moon gate')
  shadeHearths(group,hearthX,L-hearthInset)
  group.add(...trees)
  return fitReflection(group,s)
}

// A four-sided swept roof, built in courses from eave to crest. The upturn
// belongs to the corner rafters and carries through both adjacent faces.
function pavilionRoof(b,w,d,rise,ratio,color,detail=true) {
  const lift=rise*.56
  for(let i=0;i<4;i++) {
    const width=i%2?d:w,depth=i%2?w:d
    b.frame(0,0,0,i*PI/2,()=>{
      const n=Math.ceil(2*width/(detail?.315:.562))
      const point=(a,t,h=0)=>[
        width*a*mix(1,ratio,t),
        rise*t*(.398+.602*t)+lift*Math.pow(Math.abs(a),6)*(1-t)**2+h,
        -depth*mix(1,ratio,t)
      ]
      const steps=detail?5:3
      for(let j=0;j<n;j++){
        let a=mix(-1,1,j/n),c=mix(-1,1,(j+1)/n)
        const hue=shade(color,.72+b.random()*.52)
        for(let m=0;m<steps;m++) {
          const t=m/steps,u=(m+1)/steps
          b.quad('jade',hue,point(a,t),point(c,t),point(c,u),point(a,u))
          if (detail) {
            const radius=mix(.078,.025,t)
            b.rod('jade',shade(hue,1.26),point(a,t,.021),point(a,u,.021),radius,4,mix(.078,.025,u),false)
          }
        }
        const p=point(a,0),q=point(c,0)
        const overhang=point(a,.326,-.36),next=point(c,.326,-.36)
        b.quad('wood',garnet,p,q,point(c,0,-.237),point(a,0,-.237))
        b.quad('dark',ink,point(a,0,-.236),point(c,0,-.236),next,overhang)
        if(detail) {
          b.beam('metal',BRONZE,point(a,0,-.205),point(c,0,-.205),.052)
          b.beam('wood',RUST,point(a,0,-.263),overhang,.088,.081)
          b.rod('metal',copper,point(a,0,.018),add(p,[0,.018,-.127]),.077,6,.079)
        }
      }
      for(let m=0;m<steps;m++){
        const p=point(-1,m/steps,.119),q=point(-1,(m+1)/steps,.119)
        b.rod('jade',0x086653,p,q,.139,7,.136,false)
        b.rod('metal',BRONZE,add(p,[0,.137,0]),add(q,[0,.137,0]),.038,5,.038,false)
      }
      const tip=point(-1,0,.13)
      const hook=add(tip,[-.26,.48,-.26])
      b.rod('jade',0x075645,tip,hook,.187,9,.086)
      b.ball('metal',BRONZE,...hook,.075,.125,.075,6,4)
    })
  }
  b.box('dark',ink,0,rise-.09,0,w*2*ratio,.16,d*2*ratio)
}

function loft(b,w,d,h,detail) {
  // The floor and ceiling close the attic. On all four walls the paper,
  // cedar and crossbars share edges so the depth pass sees one surface.
  for(const y of [h*.01,h*1.01])
    b.quad('wood',garnet,[-w,y,-d],[w,y,-d],[w,y,d],[-w,y,d])
  for(let j=0;j<4;j++) {
    const span=j%2?d:w, z=-(j%2?w:d)
    b.frame(0,0,0,j*PI/2,()=>{
      const bays=Math.max(3,Math.floor(span*.89))
      const lo=h*.3985,hi=h*.7615,sill=h*.355,head=h*.805
      const band=(key,c,l,r,u,v)=>b.quad(key,c,[l,u,z],[r,u,z],[r,v,z],[l,v,z])
      band('wood',garnet,-span,span,h*.01,sill)
      band('wood',garnet,-span,span,head,h*1.01)
      for(let i=0;i<bays;i++) {
        const x=mix(-span,span,(i+.5)/bays)
        const width=span/bays*1.39,left=x-width/2,right=x+width/2
        const paper=shade(0xff7d27,.34+b.random()*.37),cedar=0x352221
        band('wood',garnet,mix(-span,span,i/bays),left-.0755,sill,head)
        band('wood',garnet,right+.0755,mix(-span,span,(i+1)/bays),sill,head)
        band('wood',cedar,left-.0755,left,sill,head)
        band('wood',cedar,right,right+.0755,sill,head)
        band('wood',cedar,left,right,sill,lo)
        band('wood',cedar,left,right,hi,head)
        const pane=(l,r)=>{
          if(detail) {
            band('light',paper,l,r,lo,h*.65-.032)
            band('wood',garnet,l,r,h*.65-.032,h*.65+.032)
            band('light',paper,l,r,h*.65+.032,hi)
          }else band('light',paper,l,r,lo,hi)
        }
        let edge=left
        for(let k=-1;k<=1;k++){
          const post=x+k*width*.277
          pane(edge,post-.0295)
          band('dark',ink,post-.0295,post+.0295,lo,hi)
          edge=post+.0295
        }
        pane(edge,right)
      }
      b.box('wood',RUST,0,h*.87,z,span*2+.48,.218,.27)
      b.box('metal',BRONZE,0,h*.832,z,span*2+.51,.038,.32)
      for(let k=0;k<=bays;k++) {
        let x=mix(-span,span,k/bays)
        b.rod('wood',cinnabar,[x,0,z],[x,h,z],.13,7,.11,false)
        if(detail)b.box('wood',garnet,x,h*.92,z,.54,.2,.56)
      }
    })
  }
}

function finial(b) {
  b.lathe('metal',BRONZE,0,0,0,[
    [-.16,.46],[.048,.476],[.21,.287],[.242,.357],[.376,.366],
    [.457,.169],[.68,.248],[.864,.122],[.962,.211],[1.36,.061],[1.657,.009]
  ],10)
  b.ball('metal',GOLD,0,1.402,0,.104,.128,.104,8,5)
}

function shrine(b,c) {
  // The south face is open below its curved gable. The crossbeam meets the
  // original Blender bell at the two loops on the crown.
  const span=5.194
  for(const side of sides) {
    const x=side*span
    for(const offset of [-3.41,3.42]) {
      const z=c+offset
      column(b,x,0,z,7.81,.412,0x90261b)
      cornice(b,x,7.64,z,side,1.7)
      b.lathe('metal',BRONZE,x,1.067,z,[[-.114,.434],[0,.482],[.071,.441]],12)
      b.rod('wood',garnet,[x,6.73,z],[x-side*1.8,8.02,z],.191,7,.148,false)
      if(offset<0) {
        const ox=x-side*.833
        b.rod('wood',ink,[ox,5.07,z-.41],[ox,7.53,z-.41],.03,6)
        silkLamp(b,ox,4.706,z-.41,.436,true,true)
        silkLamp(b,ox,3.16,z-.41,.416,true,true)
        b.rod('wood',ink,[ox,3.63,z-.41],[ox,4.3,z-.41],.031,6)
      }
    }
    b.box('wood',garnet,x,8.114,c,.59,.759,8.73)
    b.box('metal',BRONZE,x,7.804,c,.644,.066,8.91)
    b.beam('wood',cinnabar,[x,6.39,c-3.41],[x,7.99,c-.86],.229,.257)
    b.beam('wood',cinnabar,[x,6.39,c+3.42],[x,7.99,c+.86],.229,.257)
  }
  b.box('wood',garnet,0,8.069,c,span*2+.439,.788,.611)
  b.box('metal',copper,0,7.735,c,span*2+.51,.075,.71)
  b.box('metal',copper,0,8.043,c,1.048,.825,.723)
  for(const z of [c-3.42,c+3.42]) {
    b.box('wood',RUST,0,8.451,z,span*2+1.442,.711,.491)
    b.box('metal',BRONZE,0,8.199,z,span*2+1.45,.063,.599)
    frieze(b,0,8.45,z-.263,span*2-.661,.381)
  }
  for(const sign of sides) {
    const x=sign*2.587
    valance(b,x-2.52,x+2.52,8.127,c-3.705,.697,.518,0x971519)
    pennant(b,sign*5.89,7.94,c-3.561,.86,3.31,0x8b241b)
  }
  const crown=x=>8.86+.56*Math.cos(1.123*Math.abs(x))+.082*Math.abs(x)
  const z=c-5.783
  for(let i=0;i<32;i++) {
    const a=mix(-3.49,3.49,i/32),e=mix(-3.49,3.49,(i+1)/32)
    const p=[a,crown(a),z],q=[e,crown(e),z]
    b.quad('wood',shade(garnet,.86+.33*b.random()),p,q,add(q,[0,-.984,.193]),add(p,[0,-.984,.193]))
    b.beam('metal',copper,add(p,[0,-.97,.19]),add(q,[0,-.97,.19]),.094,.062)
    b.beam('wood',cinnabar,add(p,[0,-.73,.121]),add(q,[0,-.73,.121]),.084,.105)
  }
  coping(b,-3.55,3.55,z,crown,.908,.32,0x14493e)
  b.box('dark',ink,0,8.511,c,12.312,.248,9.328)
  b.frame(0,8.671,c,0,()=>pavilionRoof(b,8.474,6.426,2.554,.492,0x0b584b))
  b.frame(0,10.931,c,0,()=>loft(b,4.471,3.555,1.77,true))
  b.frame(0,12.614,c,0,()=>pavilionRoof(b,6.652,5.621,2.054,.493,0x0e554b))
  b.frame(0,14.341,c,0,()=>loft(b,3.529,2.982,1.645,true))
  b.frame(0,15.851,c,0,()=>pavilionRoof(b,5.32,4.658,2.721,.107,0x105547))
  b.frame(0,18.537,c,0,()=>finial(b))
}

function watchTower(b) {
  b.rod('hill',0x384443,[0,-31,0],[0,-1.26,0],6.92,11,4.51)
  b.box('stone',blueStone,0,-.81,0,8.82,1.514,8.82)
  b.box('stone',0x686364,0,-.094,0,9.22,.171,9.22)
  for(let i=0;i<4;i++) b.frame(0,0,0,i*PI/2,()=>{
    column(b,-2.717,0,-2.717,3.742,.213,garnet)
    b.box('wood',garnet,0,3.757,-2.717,6.531,.417,.324)
    rail(b,4.023,0,-4.023,8.046,1.12,0)
    lantern(b,-2.117,3.097,-2.717,.189,{far:true})
  })
  b.frame(0,4.034,0,0,()=>pavilionRoof(b,5.026,5.026,1.823,.465,tile,false))
  b.frame(0,5.847,0,0,()=>loft(b,2.386,2.386,1.73,false))
  b.frame(0,7.437,0,0,()=>pavilionRoof(b,3.918,3.918,2.29,.074,tile,false))
  b.frame(0,9.674,0,0,()=>finial(b),.676)
}

function approachLanterns(b,x,z,sign,twin) {
  const y=twin?4.575:3.756
  const hook=x-sign*1.063
  column(b,x,0,z,y+.219,.119,garnet)
  b.box('wood',cinnabar,x-sign*.516,y,z,2.113,.148,.173)
  b.box('metal',BRONZE,x-sign*1.583,y,z,.117,.172,.256)
  b.beam('wood',RUST,[x,y-.718,z],[x-sign*.753,y,z],.128,.132)
  b.rod('wood',DARK,[hook,y,z],[hook,y-(twin?1.684:.647),z],.028,5)
  silkLamp(b,hook,y-.872,z,.381,false,true)
  if(twin)silkLamp(b,hook,y-2.078,z,.351,false,true)
  b.light(hook,1.54,z,4.68,1.02)
}

// The exported bell has four separate alloys and no UV layer. Derive a
// continuous cylindrical coordinate on the clone, with a mirrored rear.
// All four pieces retain the Blender hierarchy and the same swing pivot.
function ageBronze(bell,mats) {
  bell.traverse(o=>{
    if(!o.isMesh)return
    const g=o.geometry=o.geometry.clone()
    const p=g.attributes.position
    const uv=new Float32Array(p.count*2),tint=new Float32Array(p.count*3)
    const mat=o.material=o.material.clone()
    const gold=mat.name==='Gilding'
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const a=Math.atan2(x,Math.abs(z)+.003)
      uv[2*i]=a*.9
      uv[2*i+1]=y*.543
      const pores=Math.cos(a*16.34+y*3.72)*Math.sin(a*18.42-y*3.8)
      const oxide=clamp((pores-.41)*1.46)*(gold?.19:.61)
      const c=(.68+.32*clamp((5.88-y)/1.65))*(.81+.19*clamp(y/.344))
      tint[3*i]=c*(1.-oxide)
      tint[3*i+1]=c*(1.-oxide*.37)
      tint[3*i+2]=c*(1.+oxide*.76)
    }
    g.setAttribute('uv',new T.BufferAttribute(uv,2))
    g.setAttribute('color',new T.BufferAttribute(tint,3))
    mat.vertexColors=true
    mat.map=mat.emissiveMap=mats.stone.uniforms.albedo.value
    mat.bumpMap=mat.roughnessMap=mats.stone.uniforms.atlas.value
    mat.roughness=Math.min(1.,mat.roughness*1.97)
    mat.bumpScale=gold?.013:.031
    mat.emissiveIntensity=gold?4.87:3.47
    mat.color.multiplyScalar(gold?4.92:4.33)
  })
}

export function buildBelfry(mats,s,relics) {
  const b=new Batch(mats,178944+s.id)
  const half=s.w/2, bellV=s.l-4, target=s.l-8
  const posts=[1.75,7.563,13.374,19.185].filter(t=>t<target-2.65)
  const sources=posts.map((v,i)=>[half-1.12,i%2?3.06:2.89,v,1.72])
  sources.push([4.39,3.84,bellV-3.82,1.32],[3.604,1.65,bellV+2.824,2.01])
  floor(b,s,sources,0x414957,1.106)
  courtFinishes(b)
  for(const sign of sides) {
    const x=sign*(half-.074)
    balcony(b,x,.06,s.l-.155,0x71271d)
    pathBand(b,sign*(half-1.524),.1,s.l-.22)
    for(let i=0;i<posts.length;i++) approachLanterns(b,x,posts[i],sign,i%2===0)
    brazier(b,sign*3.586,bellV+2.824)
    b.frame(sign*17.84,-.64,bellV-1.05,sign*.129,()=>watchTower(b))
  }
  foundation(b,s,true)
  b.frame(0,0,s.l-.089,PI/2,()=>balcony(b,0,-half,s.w,garnet))
  medallion(b,target,2.36,8,true)
  shrine(b,bellV)
  const group=b.finish('The last bell')
  shadeHearths(group,3.586,bellV+2.824)
  const bell=relics.getObjectByName('DawnBell').clone()
  ageBronze(bell,mats)
  bell.name='Bell'
  bell.position.set(0,2,-bellV)
  group.add(bell)
  return fitReflection(group,s)
}
