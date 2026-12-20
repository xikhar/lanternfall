import * as T from 'three'
import {world} from './route.js'
import {skyLook} from './tune/sky.js'

// Three's WebGLUniforms.upload reads each value even on a paused draw.
// Convert the picker's sRGB hex to linear only when it changes.
// https://threejs.org/manual/en/color-management.html
export const skyScalar=key=>({get value(){return skyLook[key]}})
export function skyColor(key){
  const tint=new T.Color()
  let hex
  return {get value(){
    if(hex!==skyLook[key])tint.set(hex=skyLook[key])
    return tint
  }}
}

// Lens-matched bearings, relative to the gate. Per court, the first four
// values frame the far range and midground. Then come the west saddle,
// near ridge, density of mist across the pass, and outer peak spacing.
// The final two terms control the altitude of the western ridge and the
// fraction of moonlight reaching the crags through the clouds.
const ranges=[
  [-.065,.48, 1.45,-.198,   0,  -.066,.82,.048, 0,    1.00],
  [-.126,.59, 1.42,-.149,   .756,-.099,.36,.048, .365, 1.05],
  [-.008,.643,1.32,-.117,   .65, -.029,.85,.061, .432, .88],
  [ .062,.703,1.12, .075,   0,    .060,.94,.102, 0,    1.23]
]
const skies=new WeakMap()
const aligned=new WeakMap()
export function courtAir(mats){
  if(!skies.has(mats))skies.set(mats,{
    courtRidge:{value:null},rangeFrame:{value:new T.Vector4().fromArray(ranges[0])},
    rangeDetail:{value:new T.Vector4().fromArray(ranges[0],4)},ridgeLight:{value:new T.Vector2().fromArray(ranges[0],8)},
    cloudBank:{value:null},courtAnchor:{value:new T.Vector3()},courtRight:{value:new T.Vector2(1,0)},
    skyTint:skyColor('skyTint'),skyIntensity:skyScalar('skyIntensity'),skySaturation:skyScalar('skySaturation'),
    ridgeMist:skyScalar('ridgeMist'),valleyMist:skyScalar('valleyMist'),duelClouds:skyScalar('duelClouds'),
    // An absolute sample time keeps resets reproducible after a replay or seek.
    cloudTime:{get value(){return mats.frame.clock.value*skyLook.cloudMotion+skyLook.cloudOffset}}
  })
  return skies.get(mats)
}

// The court's north follows its gate. Keep the last coordinate frame during
// the recovery blend, including when the player has already left the room.
export function alignCourt(mats,s){
  if(s?.kind!=='court'||aligned.get(mats)===s)return
  aligned.set(mats,s)
  const {courtAnchor,courtRight,rangeFrame,rangeDetail,ridgeLight}=courtAir(mats)
  const row=ranges[s.duel-1]||ranges[0]
  rangeFrame.value.fromArray(row)
  rangeDetail.value.fromArray(row,4)
  ridgeLight.value.fromArray(row,8)
  courtRight.value.set(s.cos,s.sin)
  courtAnchor.value.copy(world(s,-4.50,13.41,0,1.45))
}

export const courtHorizon=`
      uniform sampler2D cloudBank, courtRidge;
      uniform vec4 rangeFrame,rangeDetail;
      uniform vec3 courtAnchor;
      uniform vec2 courtRight,ridgeLight;
      uniform float duel, duelClouds, cloudTime, ridgeMist, valleyMist;
      uniform float skyIntensity, skySaturation;
      uniform vec3 skyTint;

      // Grade both the sky and the city pixels that fade into its horizon.
      vec3 skyGrade(vec3 air){
        vec3 shade=air*skyTint*skyIntensity;
        float luma=dot(shade,vec3(.2126,.7152,.0722));
        return max(vec3(0.),shade+(skySaturation-1.)*(shade-luma));
      }

      // Map the 45 degree shot onto a continuous horizon. Subsequent valleys
      // vary in width and height around the compass. Feather the ink at seams.
      vec3 courtPlate(float u,float y){
        const float span=.84;
        float x=.08+span*fract((u-.08)/span);
        float bias=level>.5?.64:1.16;
        vec3 tint=textureLod(cloudBank,vec2(x,y),bias).rgb;
        if(x<.16)tint=mix(textureLod(cloudBank,vec2(x+span,y),bias).rgb,tint,smoothstep(0.,.16,x));
        else if(x>span)tint=mix(tint,textureLod(cloudBank,vec2(x-span,y),bias).rgb,smoothstep(span,1.,x));
        return tint;
      }
      float courtWeight(float h){
        return duel*duelClouds*smoothstep(-.35,-.17,h)*(1.-smoothstep(.86,1.19,h));
      }
      // Fixed summit, nearer weather and forest. The three ranks have their
      // own angular extents and distances. A court faces a different saddle
      // every time the path crosses the gorge.
      vec3 gateRange(float x,float y,float bearing,float height,float vapor,vec3 v){
        float storm=smoothstep(.84,.97,y);
        vec2 drift=vec2(.008*sin(.025*cloudTime),.003*vapor)*storm;
        vec3 face=textureLod(courtRidge,vec2(x,y)+drift,level>.5?1.06:1.47).rgb;
        float center=1.-smoothstep(.095,.281,abs(bearing));
        float haze=1.-smoothstep(.042,.202,height);
        vec3 cold=face*vec3(.375,.32,.313);
        cold*=1.-.27*center;
        cold+=vec3(.002,.007,.010)*(.8+.43*haze);
        cold+=vec3(.0014,.0062,.0094)*smoothstep(.6,.87,y);
        float veil=1.-smoothstep(.08,.35,height);
        cold+=vec3(.004,.020,.042)*center*(veil+.18)*(.90+vapor);
        if(height<.28){
          float ridge=bearing+rangeFrame.w;
          float spur=abs(ridge);
          vec2 rough=textureLod(noiseMap,vec2(bearing*3.01,.462),.37).rg-.5;
          float rim=max(.232-1.18*abs(ridge-.026),.25-1.39*spur);
          rim=max(.172-.30*spur,rim)+dot(rough,vec2(.028,.039));
          float front=(1.-smoothstep(.187,.423,spur))*(1.-smoothstep(rim-.002,rim+.003,height));
          if(front>.001){
            vec2 st=vec2(.498+.48*ridge,.404+(height-.25)*.71);
            vec3 pines=textureLod(courtRidge,st,1.14).rgb;
            pines=pines*vec3(.085,.086,.09)+vec3(.003,.014,.031);
            cold=mix(cold,pines,front);
          }
          // Low crosswind at a finite distance. Cross the wind shear along
          // the shelf instead of panning the trees with the upper clouds.
          if(height<.18){
            vec3 p=cameraPosition-courtAnchor+v*134.;
            vec2 sheet=vec2(dot(p.xz,courtRight)*.007,p.y*.016);
            vec2 tide=textureLod(noiseMap,sheet+vec2(.0021,.00032)*cloudTime,.6).rg-.5;
            float belt=height-.009+.032*vapor+.038*tide.x;
            float fog=1.-smoothstep(.009,.112,abs(belt));
            float wash=max(.1,.88+vapor+.64*tide.x+.32*tide.y);
            cold+=ridgeMist*vec3(.027,.094,.168)*fog*wash*(.16+rangeDetail.z*center);
          }
          float headland=bearing+rangeDetail.y;
          if(height<.06&&abs(headland)<.43){
            vec2 st=vec2(.496+.70*headland,.36+height*1.27);
            vec3 grove=textureLod(courtRidge,st,.62).rgb;
            float silhouette=max(.037-.48*abs(headland),-.022-.083*abs(headland));
            float mask=1.-smoothstep(silhouette-.018,silhouette+.023,height);
            cold=mix(cold,grove*vec3(.37,.307,.288),mask*(1.-smoothstep(.137,.43,abs(headland))));
          }
        }
        #ifdef COURT_STARS
          // Occlude the stars with the two large peaks and the central spur.
          float rim=max(.706,max(.84-.9*abs(x-.252),.866-.92*abs(x-.714)));
          if(y>rim)cold+=vec3(.0025,.0037,.005)*stars(v)*smoothstep(rim,rim+.038,y);
        #endif
        return cold*(1.+vapor*(.22*haze+.18*storm));
      }
      vec3 courtMist(vec3 air,vec3 v,float h,float weight){
        if(weight<.0001)return skyGrade(air);
        // The distant clouds stay fixed through a dolly. The wooded shelves
        // and lower mist each respond at their own distance.
        vec3 delta=cameraPosition-courtAnchor;
        float depth=.00015+.00139*(1.-smoothstep(.025,.26,h))+.0023*(1.-smoothstep(-.12,.07,h));
        vec3 ray=normalize(v+delta*depth);
        vec2 sight=vec2(dot(ray.xz,courtRight),dot(ray.xz,vec2(-courtRight.y,courtRight.x)));
        float az=atan(sight.y-.039*sight.x,sight.x+.039*sight.y);
        float f=cos(az);
        float halo=smoothstep(.41,.956,f);
        float band=1.-smoothstep(.60,.979,f);
        float u=.5+az*(3.36/tau)+.149*sin(az)+band*(.029*cos(2.*az)+.013*sin(3.*az));
        float y=.5+1.207*(ray.y-.0595)/max(.76,1.-halo*(1.-f));
        y+=band*(.037+.036*cos(3.*az-.63)+.014*sin(5.*az));

        // Crosswind rises in front of the peaks at the bottom. Only the high
        // cloud layer advects with the upper air, leaving cliff faces stable.
        vec2 p=vec2(az/tau*6.,ray.y*1.39);
        vec2 wind=vec2(.00137,.00051)*cloudTime;
        vec3 billow=textureLod(noiseMap,p+wind,.13).rgb;
        vec3 fleck=level>.5?textureLod(noiseMap,p*2.+.113*billow.rb-wind,.38).rgb:vec3(.5);
        float vapor=dot(billow.rg+fleck.rb,vec2(.33,.17))-.5;
        float bearing=atan(sight.x,-sight.y);
        float offset=bearing+rangeFrame.x;
        float edge=rangeFrame.y*offset+rangeDetail.w*sin(6.4*offset)/(1.+6.*offset*offset);
        float plane=.394+ray.y*rangeFrame.z;
        float gate=(1.-smoothstep(.389,.498,abs(edge)))*(1.-smoothstep(.866,.998,plane));
        gate*=smoothstep(-.01,.07,plane);
        vec3 rangeInk=vec3(0.);
        if(gate>.0001)rangeInk=gateRange(.5+edge,plane,bearing,ray.y,vapor,v)*ridgeLight.y;
        float west=bearing+rangeDetail.x;
        if(rangeDetail.x>0.&&abs(west)<.29&&ray.y<.36){
          vec2 st=vec2(.279+.49*west,ridgeLight.x+1.19*ray.y);
          vec3 shoulder=textureLod(peaks,st,.72).rgb*vec3(.46,.572,.589);
          shoulder+=vec3(.002,.004,.006)*(.81+vapor);
          float rise=(1.-smoothstep(.067,.29,abs(west)))*smoothstep(-.076,.102,ray.y);
          rise*=.96*(1.-smoothstep(.207,.36,ray.y));
          gate+=rise*(1.-gate);
          rangeInk=mix(rangeInk,shoulder,rise/max(.00001,gate));
        }
        // The court reads through a cool, denser column than the mist over
        // town. Keep the cloud break on the leap side neutral.
        rangeInk*=vec3(.48,1.02,1.148);
        if(gate>.9999)return skyGrade(mix(air,rangeInk,weight));
        float high=smoothstep(.63,.86,y);
        vec2 drift=high*vec2(.016*sin(.035*cloudTime)+.008*vapor,.004*vapor);
        vec3 bank=courtPlate(u+drift.x,clamp(y+drift.y,0.,1.));
        // On a free-angle parry the leap can finish well to either side of
        // the opening. Continue the upper bank out above the fixed spurs.
        float spread=smoothstep(.17,.48,abs(az))*(1.-smoothstep(.56,1.13,abs(az)));
        if(spread>.001&&high>.001){
          vec2 uv=vec2(.5+az*.321,y+.022)+drift;
          vec3 edgeCloud=textureLod(cloudBank,uv,.93).rgb;
          bank=mix(bank,edgeCloud,spread*high*.69);
        }
        float silver=smoothstep(.6,.95,y);
        float bowl=1.-smoothstep(.11,.34,abs(az));
        bank*=mix(vec3(.84,.79,.84),vec3(.422,.459,.53),bowl*(1.-silver));
        bank*=1.+vec3(.237,.248,.155)*smoothstep(.47,.67,y)*smoothstep(.89,.991,f);
        bank*=mix(vec3(1.),vec3(.67,.68,.76),silver);
        bank*=1.-band*(.31+.38*smoothstep(.4,.88,y));
        float sheet=1.-smoothstep(.39,.68,y);
        bank+=vec3(.0029,.006,.011)*sheet*(.56+vapor);
        bank*=1.+vapor*(.36*sheet+.13*high);
        if(f<-.12){
          vec2 uv=vec2(.22+.19*sin(az),.422+.514*ray.y);
          vec3 crest=textureLod(peaks,uv,.63).rgb*vec3(.76,.56,.63);
          crest+=vec3(.003,.009,.015)*(.71+vapor);
          bank=mix(bank,crest,.77*smoothstep(.12,.76,-f)*smoothstep(-.136,.06,ray.y));
        }
        // Continue the silver lining beyond the plate into the high sky.
        vec3 lum=vec3(.009,.022,.048)+vec3(.027,.067,.117)*halo;
        float distance2=az*az*(1.-.62*spread)+(ray.y-.443)*(ray.y-.443);
        lum+=vec3(.208,.306,.354)*exp(-distance2*22.);
        lum*=(1.+vapor*.87)*(1.-.92*smoothstep(.409,.837,ray.y));
        bank=mix(bank,lum,smoothstep(.899,1.014,y));
        bank=mix(bank,rangeInk,gate);
        return skyGrade(mix(air,bank,weight));
      }
`
