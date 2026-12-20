import * as T from 'three'
import {clamp,curve} from './route.js'

// Each face uses the same four corners for its physical pull and its shading.
// Tall folds narrow into the eyelets, then flatten as the weight spreads out.
const ripple=x=>x/(1+x*x*x*x)
function pull(x,y,k){
  const u=x+.32*y,v=y+.13*x
  const reach=clamp(1.-1.43*u)
  const bend=x*x*(k*.93-.36)
  const drape=ripple((v-(.72+k*.33)*u-bend)/(.041+.117*u))
  const pinch=ripple((v-.39*u)/(.019+.074*u))
  const bias=ripple((y-(1.21+k*.46)*x+.32*bend)/(.043+.17*v))
  return reach*(.62*pinch-1.1*drape+.73*bias)
}
export function pucker(u,v){
  const gathered=pull(u,v,.04)+pull(1-u,v,.83)+pull(u,1-v,.56)+pull(1-u,1-v,.25)
  return gathered+.13*Math.sin(12*v+2.47*Math.sin(4.*u))+.08*Math.sin(24*v-3.8*u+2.*Math.sin(7.*u+3.*v))
}

// One shared 256 x 160 linear relief map, made once. Evaluating the crease
// field per fragment instead would cost sixteen divisions even in the distance.
let wrinkles
function reliefMap(){
  if(wrinkles)return wrinkles
  const w=256,h=160,field=new Float32Array(w*h),data=new Uint8Array(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/(w-1),v=y/(h-1)
    const fold=pucker(u,v)
    const selvedge=Math.min(u,1-u,v*.52,(1-v)*.52)
    const hem=(1.-curve((selvedge-.006)/.008))-.55*(1.-curve((selvedge-.014)/.006))
    field[y*w+x]=fold+.52*hem+.019*Math.sin(80*u+103*v+3.*fold)*Math.sin(67*v-3.*fold)
  }
  const pack=x=>Math.round(255*clamp(.5+x))
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    const u=x/(w-1),v=y/(h-1)
    const d=Math.min(u,1-u,v*.52,(1-v)*.52)
    const tied=curve(1.-Math.min(u,1-u)*8.-Math.min(v,1-v)*3.)
    data[i*4]=pack(field[i]*.63)
    data[i*4+1]=pack(2.5*(field[i+(x===w-1?0:1)]-field[i-(x===0?0:1)]))
    data[i*4+2]=pack(3.*(field[i+(y===h-1?0:w)]-field[i-(y===0?0:w)]))
    data[i*4+3]=Math.round(255*(1.-.65*tied)*(.39+.61*curve(d/.009)))
  }
  wrinkles=new T.DataTexture(data,w,h)
  wrinkles.name='Four tied corners'
  wrinkles.magFilter=T.LinearFilter
  wrinkles.minFilter=T.LinearMipmapLinearFilter
  wrinkles.generateMipmaps=true
  wrinkles.anisotropy=4
  wrinkles.needsUpdate=true
  return wrinkles
}

// The ordinary damask UVs stay intact on banners, rugs, parcels and borders.
// The UV island at (16,16) on this ship's silk batch carries one whole sail.
export function panelUV(i,j,n,m){
  return [1/n,1/m,16+i/n,16+j/m]
}

const finish=`
  // Reduce the specular contrast on old lacquer below the stalls. Let the
  // lanterns rake across the grain instead of lighting the whole aisle.
  float station=-rest.z;
  float inside=smoothstep(4.,8.,station)*(1.-smoothstep(KEEL-7.,KEEL-3.,station));
  float coverage=inside*smoothstep(-.12,.03,rest.y);
  float center=1.-smoothstep(1.47,2.64,abs(rest.x));
  float floorP=1.-smoothstep(.09,.24,abs(rest.y));
  float high=smoothstep(.15,.95,n.y);
  float pool=.5+.5*cos(station*1.618+.57*sin(rest.x*1.3+station*.7)+.69);
  float shadeCanopy=.82+.18*cos(1.17*station+rest.x*.83);
  vec3 lane=vec3(.79,.48,.34)*(.48+.74*pool);
  vec3 front=vec3(.111,.050,.054);
  vec3 counter=vec3(.418,.239,.134);
  vec3 cover=mix(front,counter,high*(.34+.68*pool)*smoothstep(.05,.92,rest.y))*shadeCanopy;
  cover=mix(cover,lane,center*floorP);
  cover=mix(cover,vec3(.365,.23,.165),smoothstep(2.67,3.16,rest.y));
  col*=mix(vec3(.86,.82,.88),cover,coverage);
  if(brass>.5){
    // Convex edges keep their moon flashes, flats take a dark rubbed patina.
    float groove=clamp(.42+.94*texel.r+.18*variation.g,.43,1.23);
    vec3 tarnish=mix(vec3(.29,.46,.44),vec3(.78,.68,.52),smoothstep(.69,1.24,groove));
    col=col*tarnish*groove+glint*vec3(.56,.46,.27);
  }
  #ifdef AWNING
    if(tex.x>15.5){
      vec2 uvPanel=clamp(tex-16.,0.,1.);
      vec4 fold=texture2D(gatherMap,uvPanel);
      float top=smoothstep(-.12,.2,n.y);
      // A mottled dye lies behind a smaller-scale woven cloud pattern.
      float wear=texture2D(marble,rest.xz*.204+vec2(.032*fold.r,.009*fold.g)).r;
      float loft=fold.r-.5;
      float rib=fold.g-fold.b*.62-.19;
      float shine=.12+max(0.,rib-.08);
      float weather=clamp((wear-.036)*6.7,-.248,.239);
      float weaving=(variation.g-1.)*.127+(texel.r-.5)*.37;
      float weft=.91+weather+weaving;
      float flameFall=clamp(local*.46,0.,1.);
      float cut=clamp(.95+loft*.92+.81*rib,.32,1.69)*fold.a*weft;
      float paper=smoothstep(.11,.46,c.b);
      vec3 daylight=vec3(.37,.51,.54)*(.77+.36*L*sun)+vec3(.025,.022,.034);
      vec3 transmitted=vec3(1.02,.382,.174)*(.22+flameFall*.88)*(.57+.43*shadeCanopy);
      vec3 bleed=vec3(.31,.093,.045)*(.67+.33*paper)*flameFall;
      vec3 sheen=vec3(.062,.058,.074)*shine*(.39+.61*fres);
      col=cut*(max(c,vec3(0.))*mix(transmitted,daylight+bleed,top)*power+sheen*top);
    }
  #endif
`

// specific() allocates a separate material per barge. Keep its frame
// uniforms live and leave other modules, distant ferries and props untouched.
export function dressBarge(mats){
  for(const key of ['wood','dark','metal','silk','jade']){
    const m=mats[key]
    if(!m?.defines?.VESSEL)continue
    const {VESSEL:length,...rest}=m.defines
    m.defines={...rest,KEEL:length}
    const cloth=key==='silk'
    if(cloth)m.defines.AWNING=1
    const timber=key==='wood'||key==='dark'
    m.uniforms={...m.uniforms,brass:{value:key==='metal'?1:0},grain:{value:timber?.53:1}}
    if(cloth){
      m.uniforms.gatherMap={value:reliefMap()}
      m.uniforms.marble=mats.jade.uniforms.albedo
      m.fragmentShader=m.fragmentShader.replace('vec2 st=tex*size;', 'vec2 st=tex.x>15.5?rest.xz*.72:tex*size;')
    }
    const intro='uniform float brass,grain;\n'+(cloth?'uniform sampler2D gatherMap,marble;\n':'')
    m.fragmentShader=intro+m.fragmentShader
      .replace('min(1.49,richness)','min(1.49,richness*grain)')
      .replace('// SURFACE_LIGHTING',finish)
  }
}
