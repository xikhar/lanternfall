import * as T from 'three'
import {seed,mix,TAU} from './route.js'

// The first sweep of the grapple reveals several parallel silk lines descending
// out of the foothills. Amber beads stay on the cords. The lighter sky lanterns
// travel independently, lifting from the towns below and fading as they escape.
export function festival(group,frame,reach){
  const r=seed(715539),wires=[],lights=[],details=[]
  const dots=new T.BufferGeometry()
  function mooring([x,y,z],rooftops){
    let best,score=Infinity
    for(const point of rooftops){
      const trial=(point[0]-x)**2+(point[2]-z)**2+2*(point[1]-y)**2
      if(trial<score){score=trial;best=point}
    }
    return best
  }
  function bead(x,y,z,diameter,style=0){
    lights.push(x,y,z)
    details.push(diameter,style,r(),r())
  }
  function sweep(a,b,fall,width,count,intensity=1){
    const dx=b[0]-a[0],dz=b[2]-a[2]
    const length=Math.hypot(dx,dz)
    const ux=dz/length,uz=-dx/length
    for(let i=0;i<count;i++){
      const offset=(i-count*.5+.5)*width
      const a0=r()*.8,skew=(r()-.5)*width,dip=fall*(.56+.7*r())
      const phase=TAU*r()
      const at=t=>{
        const bow=4*t*(1-t)
        const shift=offset*(.19+bow*(.89-.27*Math.cos(t*5.)))+skew*bow
        const flutter=Math.sin(11*t+phase)*.27*bow
        return [a[0]+t*dx+ux*shift,
          mix(a[1],b[1],t)-dip*bow+flutter+a0+offset*.195,
          a[2]+t*dz+uz*shift]
      }
      let prev=at(0)
      for(let j=1;j<=32;j++){
        const next=at(j/32)
        wires.push(...prev,...next)
        prev=next
      }
      const steps=Math.ceil(length/2.4)
      for(let j=0;j<steps;j++){
        if(r()<.13)continue
        const p=at((j+r()*.46)/steps)
        bead(...p,(.49+.96*r())*intensity,1)
      }
    }
  }
  function finish(rooftops){
    const arch=(a,b,...profile)=>sweep(mooring(a,rooftops),mooring(b,rooftops),...profile)
    const left=mooring([-22,-17,-60],rooftops),right=mooring([21,-17,-60],rooftops)
    let prev=left
    for(let j=1;j<=28;j++){
      const t=j/28
      const at=[mix(left[0],right[0],t),mix(left[1],right[1],t)-23.6*t*(1-t),mix(left[2],right[2],t)]
      wires.push(...prev,...at)
      if(j<28)bead(at[0],at[1]-.27,at[2],1.74)
      prev=at
    }
    arch([-47,-25,-163],[53,-20,-34],7.7,2.7,6,1.14)
    arch([-82,-29,-83],[-204,-36,43],10,3.5,4)
    arch([-310,-34,-66],[-197,-37,-182],13,3,5)
    arch([-201,-29,-244],[-73,-37,-139],14.8,2.1,4)
    arch([5,-30,-132],[156,-30,-208],11,2.9,5)
    arch([18,-23,-324],[180,-33,-275],13.5,4.3,4)
    arch([28,-33,-341],[-121,-20,-461],9,2.8,6)
    arch([-114,-24,-459],[-208,-30,-336],10.1,2.48,3)
    const material=(line=false)=>new T.ShaderMaterial({
      uniforms:{...frame,reach},defines:line?{THREAD:1}:{},
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:`
        uniform float clock,reach,resolutionY,level,duel;
        varying vec3 warmth;
        varying float opacity;
        #ifndef THREAD
          attribute vec4 note;
          varying float lantern;
        #endif
        void main(){
          vec3 p=position;
          #ifndef THREAD
            float floaters=step(1.5,note.y);
            lantern=floaters;
            float phase=note.z*6.283;
            float t=fract(clock*(.015+note.w*.01)+note.z);
            float drift=sin(clock*.19+phase+position.z*.035);
            p.x+=floaters*(6.*t+1.5*drift);
            p.z+=floaters*1.8*cos(phase+clock*.14);
            p.y+=floaters*(min(-p.y-11.,32.)*t+.55*drift);
          #endif
          float d=length(cameraPosition-p);
          float near=1.-smoothstep(reach-64.,reach,d);
          float wave=pow(max(0.,sin(clock*.72+dot(p.xz,vec2(.117,.064)))),12.);
          vec4 mv=modelViewMatrix*vec4(p,1.);
          #ifdef THREAD
            opacity=near*(.176+.082*wave)*exp(-d*.003);
            warmth=vec3(1.,.154,.046);
          #else
            float diameter=note.x;
            float size=clamp(diameter*resolutionY*.5*projectionMatrix[1][1]/max(.1,-mv.z),.15,80.);
            gl_PointSize=max(4.,size);
            float flare=.86+.112*cos(clock*(.84+note.z*.34)+phase+position.x*.11);
            float phaseIn=smoothstep(.04,.29,t)*(1.-smoothstep(.83,1.,t));
            float strength=note.y<.5?1.14:note.y<1.5?.69+.26*wave:.84;
            opacity=near*exp(-max(0.,d-39.)*.00528)*min(1.,size*.32)*
              flare*strength*mix(1.,phaseIn,floaters)*(.46+.7*note.w);
            warmth=note.y<.5?vec3(1.42,.019,.006):mix(vec3(1.36,.17,.027),vec3(1.76,.53,.117),note.w);
            if(floaters>.5)warmth=mix(vec3(1.87,.091,.007),vec3(1.32,.31,.035),note.z);
            if(d>reach||mv.z>=0.||level<.5&&note.w<.3){
              gl_Position=vec4(2.,2.,2.,1.);
              return;
            }
          #endif
          // Seen through the gorge, the distant threads are fine points of
          // warm light. The city haze contributes the blue channel beneath.
          float trail=1.-smoothstep(0.,.98,duel);
          opacity*=1.-trail*(.42+.18*smoothstep(37.,120.,d));
          warmth.g+=trail*warmth.r*.068;
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        varying vec3 warmth;
        varying float opacity;
        #ifndef THREAD
          varying float lantern;
        #endif
        void main(){
          float alpha=opacity;
          #ifndef THREAD
            vec2 v=gl_PointCoord*2.-1.;
            float r=dot(v,v);
            float core=mix(r,max(v.x*v.x*1.45,v.y*v.y*.89),lantern);
            alpha*=.83*(1.-smoothstep(.006,.073,core))+.36*exp(-6.*r);
          #endif
          gl_FragColor=vec4(warmth,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    })
    const threads=new T.BufferGeometry()
    dots.setAttribute('position',new T.Float32BufferAttribute(lights,3))
    dots.setAttribute('note',new T.Float32BufferAttribute(details,4))
    const list=lights.length/3<65536?Uint16Array:Uint32Array
    dots.setIndex(new T.BufferAttribute(new list(lights.length/3),1).setUsage(T.DynamicDrawUsage))
    dots.computeBoundingSphere()
    threads.setAttribute('position',new T.Float32BufferAttribute(wires,3))
    const points=new T.Points(dots,material()),cords=new T.LineSegments(threads,material(true))
    points.name='Lantern processions';cords.name='Silk roads'
    points.renderOrder=3;cords.renderOrder=2
    group.add(cords,points)
  }
  function select(x,z,reach){
    const index=dots.index,limit=(reach+26)**2
    let n=0
    for(let i=0;i<lights.length;i+=3){
      if((lights[i]-x)**2+(lights[i+2]-z)**2<=limit)index.array[n++]=i/3
    }
    index.clearUpdateRanges()
    if(n)index.addUpdateRange(0,n)
    index.needsUpdate=true
    dots.setDrawRange(0,n)
  }
  return {bead,finish,select}
}
