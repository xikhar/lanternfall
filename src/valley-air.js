import * as T from 'three'
import {seed} from './route.js'
import {courtAir,courtHorizon,skyColor,skyScalar} from './valley-court.js'
import {skyLook} from './tune/sky.js'

// Periodic value noise with four independent bands. All the haze, moon grain,
// cliff contours and cloud drift can sample the same small linear texture.
let pattern
export function blueAir(){
  if(pattern)return pattern
  const rand=seed(73721),w=256
  const out=new Uint8Array(w*w*4)
  const layer=(channel,first,persistence)=>{
    const acc=new Float32Array(w*w)
    let weight=1,sum=0
    for(let n=first;n<=w;n*=2){
      const z=Float32Array.from({length:n*n},rand)
      let k=0
      const step=n/w,mask=n-1
      for(let y=0;y<w;y++){
        const j=Math.floor(step*y),row=n*j,next=n*((j+1)&mask)
        let v=y*step-j;v=v*v*(3-2*v)
        for(let x=0;x<w;x++){
          const i=Math.floor(step*x),ix=(i+1)&mask
          let u=x*step-i;u=u*u*(3-2*u)
          const a=z[row+i]+u*(z[row+ix]-z[row+i]),b=z[next+i]+u*(z[next+ix]-z[next+i])
          acc[k++]+=weight*(a+(b-a)*v)
        }
      }
      sum+=weight;weight*=persistence
    }
    for(let i=0;i<acc.length;i++)out[i*4+channel]=Math.min(255,Math.max(0,Math.round(127.5+354*(acc[i]/sum-.5))))
  }
  layer(0,4,.61);layer(1,16,.68);layer(2,8,.56);layer(3,256,.5)
  pattern=new T.DataTexture(out,w,w)
  pattern.wrapS=pattern.wrapT=T.RepeatWrapping
  pattern.magFilter=T.LinearFilter;pattern.minFilter=T.LinearMipmapLinearFilter
  pattern.generateMipmaps=true;pattern.needsUpdate=true
  return pattern
}

const plates=new WeakMap()
export function peaks(mats){
  if(!plates.has(mats))plates.set(mats,{value:null})
  return plates.get(mats)
}

// Shared by the skydome and distant surfaces for a continuous transition to
// the painted mountains and fog floor at every angle, including straight down.
export const horizon=`
      uniform sampler2D peaks, noiseMap;
      uniform vec3 mist;
      uniform float clock, level;
      const float tau=6.283185307;
      ${courtHorizon}
      // On the open trail, haze is lit from above and dimmed by the deep
      // valley below the roofs. Leave the staged courts on their own plate.
      float travelAir(){return 1.-smoothstep(0.,.98,duel);}
      vec3 valleySky(){
        return mist*vec3(.27,.504,.288);
      }
      vec3 trailHorizon(vec3 air,vec3 v,float h,float cover){
        vec3 sky=courtMist(air,v,h,cover);
        // Cold indirect light dominates in the open gorge. Keep the disc,
        // warm village lights and every court in their original colour range.
        float shadow=travelAir()*smoothstep(.013,.079,sky.b-sky.r);
        shadow*=1.-smoothstep(.013,.111,sky.r);
        sky.r*=1.-.89*shadow;
        return sky;
      }
      // The high range lies beyond the city and breaks up the shadow side of
      // the cloud bank. A different repeat around the compass keeps the two
      // silhouettes from falling into step as the courier turns.
      vec4 highRange(float a,float h,float sky){
        float phase=a*4./tau+.535+.054*sin(2.*a+.36)+.09*sin(a);
        float u=.098+.804*fract(phase);
        float v=.520+1.74*h+.043*sin(4.*a+2.);
        float alpha=smoothstep(.51,.654,v)*(1.-smoothstep(.863,.998,v));
        alpha*=smoothstep(.099,.178,u)*(1.-smoothstep(.822,.901,u));
        if(alpha<.0001)return vec4(0.);
        vec3 face=textureLod(courtRidge,vec2(u,v),1.12).rgb;
        float crest=max(.673,max(.814-.98*abs(u-.249),.844-.97*abs(u-.719)));
        vec3 high=vec3(.001,.026,.064)+vec3(.008,.353,.45)*face;
        float ridge=1.-smoothstep(crest,crest+.028,v);
        return vec4(high,alpha*(.49+.46*ridge)*sky);
      }
      // The source is a wide mountain matte. Overlap each edge across the seam
      // to avoid a reflected peak where the camera turns along a cardinal axis.
      vec4 mountains(float heading,float altitude){
        float phase=heading*3./tau+.391+.062*sin(heading)+.056*sin(2.*heading+.72)+.013*cos(4.*heading);
        float x=.098+.804*fract(phase);
        float y=.313+altitude*.647+.022*sin(3.*heading)+.016*sin(8.*heading)+.004*sin(19.*heading);
        float trail=travelAir();
        y+=trail*(.077+.415*altitude+.037*smoothstep(.041,.212,altitude));
        if(y>.834)y=mix(y,.834+.155*(1.-exp((.834-y)*6.45)),trail);
        float mip=mix(.22,level>.5?.81:1.31,trail);
        // Constant LOD avoids spurious derivatives on both sides of the azimuth wrap.
        vec3 view=textureLod(peaks,vec2(x,y),mip).rgb;
        if(x<.196)view=mix(textureLod(peaks,vec2(x+.804,y),mip).rgb,view,smoothstep(0.,.196,x));
        else if(x>.804)view=mix(view,textureLod(peaks,vec2(x-.804,y),mip).rgb,smoothstep(.804,1.,x));
        float glow=max(0.,view.r-.38*view.b);
        vec3 cold=vec3(.087,.452,.57)*view+vec3(.00045,.0038,.008);
        float lights=smoothstep(.115,.34,glow);
        cold.r=mix(cold.r,.005,smoothstep(.02,.12,glow));
        vec3 alight=mix(cold,vec3(.47,.134,.062)*glow+vec3(.004,.025,.061),lights);
        if(trail>.0001){
          vec3 blue=vec3(.004,.308,.424)*view+vec3(.0000,.008,.021);
          float gleam=smoothstep(.063,.285,glow);
          blue=mix(blue,vec3(.24,.092,.035)*glow+vec3(.006,.018,.047),gleam);
          alight=mix(alight,blue,trail);
        }
        // A soft envelope follows the plate's four high peaks. It keeps
        // twinkling stars above the skyline even with the camera in motion.
        float edge=max(.444,.646-1.53*abs(x-.278));
        edge=max(edge,.519-abs(x-.718));
        edge=max(edge,.586-1.3*abs(x-.874));
        edge=max(edge,.583-1.22*abs(x-.108));
        float clear=smoothstep(edge,edge+.042,y);
        if(trail>.0001&&clear>.0001){
          // Approximate a second, more distant sphere. The first order
          // correction is small even at the far end of the route.
          float highAz=heading-.00032*dot(cameraPosition.xz,vec2(cos(heading),sin(heading)));
          vec4 farther=highRange(highAz,altitude-cameraPosition.y*.00032,clear);
          alight=mix(alight,farther.rgb,trail*farther.a);
          clear*=1.-trail*farther.a;
        }
        float aerial=smoothstep(.087,.214,altitude)*(1.-smoothstep(.256,.473,altitude));
        alight+=trail*aerial*vec3(.00029,.014,.043);
        alight+=trail*smoothstep(.08,.207,altitude)*(1.-clear)*vec3(.00046,.018,.036);
        return vec4(alight,clear);
      }
      // The floor is a horizontal layer of moving valley mist. The world-space
      // intersection stays put during turns and makes a continuous nadir.
      vec3 gorge(vec3 v){
        float d=(cameraPosition.y+121.)/max(.02,-v.y);
        vec2 xz=cameraPosition.xz+v.xz*d;
        vec2 drift=vec2(cloudTime*.00116,cloudTime*.00031);
        vec4 a=texture2D(noiseMap,xz*.00187+drift);
        vec4 b=texture2D(noiseMap,xz*.00575+a.rb*.116-drift);
        float vapour=smoothstep(.26,1.04,a.r*.76+b.r*.32+b.g*.12);
        vec3 fog=mix(vec3(.0023,.012,.044),vec3(.031,.099,.216),vapour);
        vec3 night=valleySky()*(.46+.65*vapour)+vec3(.0008,.004,.008);
        return valleyMist*mix(mix(fog,mist*.91,smoothstep(112.,375.,d)),night,travelAir());
      }
      vec4 skyline(vec3 v,float h){
        vec4 air=vec4(0.);
        if(h>-.482){
          // The outer ridge is about two kilometres across the gorge. Only
          // the land shifts with the observer. Stars remain at infinity.
          vec3 land=normalize(v+cameraPosition*.00051);
          float bearing=dot(land.xz,land.xz)>.0000001?atan(land.x,-land.z):0.;
          air=mountains(bearing,asin(clamp(land.y,-1.,1.)));
          if(h<.41){
            // Horizontal filaments a little way in front of the painted ridge.
            // Their displacement changes as the player crosses the valley.
            vec3 p=cameraPosition+v*182.;
            vec2 wind=vec2(cloudTime*.00112,cloudTime*.00056);
            vec2 loc=p.xz*.0026+p.y*vec2(.0029,.0059);
            vec3 fine=level>.5?texture2D(noiseMap,loc*1.73-wind).rgb:vec3(.46);
            float bank=texture2D(noiseMap,loc+wind+fine.rb*.083).r;
            float film=smoothstep(.1,.96,bank*.8+fine.r*.36+fine.b*.13);
            float cover=min(1.,ridgeMist*(.076+.34*film)*(1.-smoothstep(.016,.407,h)));
            vec3 lit=mix(mist*vec3(.52,1.04,.97)*(.85+.46*film),valleySky()*(.61+.94*film),travelAir());
            air.rgb=mix(air.rgb,lit,cover);
          }
        }
        if(h<-.133)air.rgb=mix(air.rgb,gorge(v),smoothstep(.133,.482,-h));
        return air;
      }
`

function celestial(){
  // Transform the sight ray into the authored lunar frame, keeping the same
  // markings on the disc while its world azimuth and elevation are edited.
  const axis=new T.Vector3(-.155,0,-1).normalize()
  const spin=new T.Matrix4(),lift=new T.Matrix4(),ray=new T.Matrix3()
  let bearing=0,elevation=0
  return {
    moonFrame:{get value(){
      if(bearing!==skyLook.moonBearing||elevation!==skyLook.moonElevation){
        bearing=skyLook.moonBearing;elevation=skyLook.moonElevation
        spin.makeRotationY(T.MathUtils.degToRad(bearing))
        lift.makeRotationAxis(axis,-T.MathUtils.degToRad(elevation))
        ray.setFromMatrix4(lift.multiply(spin))
      }
      return ray
    }},
    moonTint:skyColor('moonTint'),moonIntensity:skyScalar('moonIntensity'),
    moonSize:skyScalar('moonSize'),moonHalo:skyScalar('moonHalo'),
    starIntensity:skyScalar('starIntensity'),starDensity:skyScalar('starDensity'),starPulse:skyScalar('starPulse')
  }
}

export async function sky(scene,mats){
  const loader=new T.TextureLoader()
  const [plate,bank,range]=await Promise.all(['blue-peaks','valley-air','court-ridge'].map(name=>loader.loadAsync('textures/'+name+'.webp')))
  plate.colorSpace=bank.colorSpace=range.colorSpace=T.SRGBColorSpace
  peaks(mats).value=plate
  courtAir(mats).cloudBank.value=bank
  courtAir(mats).courtRidge.value=range
  const mat=new T.ShaderMaterial({uniforms:{...mats.frame,...courtAir(mats),...celestial(),peaks:peaks(mats),noiseMap:{value:blueAir()}},
    // Draw at the head of the transparent queue so opaque surfaces can reject
    // hidden sky pixels. Depth-tested lantern halos and spray come afterwards.
    side:T.BackSide,depthWrite:false,transparent:true,blending:T.NoBlending,
    vertexShader:`varying vec3 D;
      void main(){
        D=position;
        vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=q.xyww;
      }`,
    fragmentShader:`
      #define COURT_STARS
      float stars(vec3 v);
      ${horizon}
      varying vec3 D;
      uniform mat3 moonFrame;
      uniform vec3 moonTint;
      uniform float moonIntensity,moonSize,moonHalo;
      uniform float starIntensity,starDensity,starPulse;
      float hash(vec3 p) {
        p=fract(p*.1031);
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      vec3 lunar(vec3 v){
        vec3 dir=normalize(vec3(-1.,.28,.155));
        float d=distance(v,dir);
        vec3 corona=moonHalo*(vec3(.091,.203,.378)*exp(-d*11.)+vec3(.157,.27,.27)*exp(-d*27.));
        // Silver, diffuse edge behind the moving red market drapes.
        corona*=mix(vec3(1.),vec3(1.31,.88,.82),travelAir());
        float r=.049*moonSize;
        if(d<r+.002){
          vec2 uv=(v.zy-dir.zy)/r;
          vec3 map=texture2D(noiseMap,uv*.32+.38).rgb;
          float patches=1.-.38*smoothstep(.3,.73,map.r+.24*map.b)-.18*map.g;
          float limb=smoothstep(.5,.96,d/r);
          vec3 ivory=vec3(.76,.88,.96)*mix(patches,.93,limb);
          corona=mix(corona,ivory,1.-smoothstep(r-.001,r+.001,d));
        }
        return corona*moonIntensity*moonTint;
      }
      float stars(vec3 v){
        vec3 u=v*218.;
        float t=hash(floor(u));
        float r=mix(.165,.34,smoothstep(.991,.9998,t));
        float activeStars=min(1.,starDensity)*smoothstep(.982,.992,t+(starDensity-1.)*.017);
        return activeStars*(1.-smoothstep(.025,r,length(fract(u)-.5)))*
          (.14+.07*starPulse*cos(720.*t+clock*1.6))*(1.+3.*smoothstep(.997,.99995,t))*starIntensity;
      }
      void main(){
        vec3 v=normalize(D);
        float h=asin(clamp(v.y,-1.,1.));
        float cover=courtWeight(h);
        vec3 air=vec3(0.);
        if(cover<.9999){
          vec4 ridge=skyline(v,h);
          air=ridge.rgb;
          if(h>.001){
            float clouds=texture2D(noiseMap,v.xz*.45+cloudTime*vec2(.00029,.0001)).r;
            vec3 top=vec3(.002,.006,.021)+vec3(.002,.005,.012)*clouds;
            float clear=ridge.a;
            float trail=travelAir();
            if(trail>.001){
              if(h>.399){
                vec2 drift=.016*vec2(sin(.033*cloudTime),cos(.016*cloudTime));
                vec2 zenith=vec2(.47,.806)+v.xz*vec2(.135,.052)/max(.297,v.y)+drift;
                vec3 overhead=textureLod(cloudBank,zenith,1.1).rgb;
                float silver=smoothstep(.133,.557,overhead.g);
                top+=overhead*vec3(.005,.047,.078)*(.29+.96*silver)*trail;
              }
              clear*=mix(1.,.149+.73*smoothstep(.197,.67,h),trail);
            }
            air=mix(air,top,mix(smoothstep(.42,.962,h),smoothstep(.399,.704,h),trail));
            air+=clear*stars(v)*vec3(.7,.89,1.);
            air+=lunar(moonFrame*v)*(.95+.05*clouds)*smoothstep(.003,.17,h);
          }
        }
        gl_FragColor=vec4(trailHorizon(air,v,h,cover),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const sky=new T.Mesh(new T.SphereGeometry(1,42,23),mat)
  sky.name='The cold sky';sky.frustumCulled=false;sky.renderOrder=-1000
  scene.add(sky)
  return sky
}
