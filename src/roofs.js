import {ShaderMaterial} from 'three'
import {TAU,PI,clamp,ridge,mix,curve} from './route.js'
import {Batch,blend,add,sub,shade} from './batch.js'
import {RUST,BLACK,VERMILION,GOLD,BRONZE,OXIDE,JADE,BLOOD,DARK,lantern,string,column,windowBay,rail,garland} from './kit.js'

// The first low chase angle looks along the rows. Roll the cover tiles over
// concave pans, with a narrow bevel and a shaded joint at each downhill lap.
// The crowns keep the same height as the other roofs and the centre coping.
function glazedCourse(b,s,pitch){
  const tiles=b.group('jade'),section=[[0,-.099,.37],[.139,-.095,.41]]
  for(let i=-4;i<=4;i++){
    const a=i*PI/8
    section.push([.5+.342*Math.sin(a),-.093+.093*Math.cos(a),.37+.82*Math.cos(a)])
  }
  section.push([.861,-.095,.41],[1,-.099,.37])
  // Smooth across each barrel, but retain a sharp break at the lap and gutter.
  const roll=section.map((_,i)=>{
    const [lo,h]=section[Math.max(0,i-1)],[hi,k]=section[Math.min(i+1,section.length-1)]
    return (k-h)/((hi-lo)*pitch)
  })
  return (u,w,z,hue)=>{
    const sign=Math.sign(w),lap=mix(u,w,.943)
    const glaze=sign>0?[hue[0]*.26,hue[1]*.73,hue[2]*.76]:[hue[0]*.43,hue[1]*3.61,hue[2]*2.89]
    let previous
    for(let i=0;i<section.length;i++){
      const [a,y,tone]=section[i],v=z+a*pitch
      const base=ridge(s,u,v),end=ridge(s,w,v)
      const x=(end-base+.026)/(w-u)
      const slope=roll[i]*1.52+(ridge(s,lap,v+.015)-ridge(s,lap,v-.015))/.03
      const scale=sign/Math.hypot(x,1,slope)
      const n=[x*scale,-scale,-slope*scale]
      const p=[u,base+y-.012,v],q=[lap,ridge(s,lap,v)+y+.014,v],r=[w,end+y+.003,v]
      const c=shade(glaze,tone),d=shade(c,.42),e=shade(c,1.24)
      // The shoulder collects a cool strip of light on opposite flanks.
      const gleam=Math.max(0,1-5.26*Math.abs(a-(sign>0?.37:.72)))**2
      e[1]*=1+gleam*1.13;e[2]*=1+gleam*1.52
      const lip=[.038+tone*.063,c[1]*.64+.013,c[2]*.33+.002]
      if(previous){
        const t=previous
        let cursor=tiles.norm.length
        const uv=[v-t.p[2],Math.abs(lap-u),t.p[2],Math.abs(u)]
        b.quad('jade',[t.d,d,e,t.e],t.p,p,q,t.q,uv)
        for(const normal of [t.n,n,n,t.n])for(let k=0;k<3;k++)tiles.norm[cursor++]=normal[k]
        b.quad('jade',[t.e,e,lip,t.lip],t.q,q,r,t.r)
        b.quad('jade',shade(c,.22),t.r,r,add(r,[0,-.015,0]),add(t.r,[0,-.015,0]))
      }
      previous={p,q,r,n,lip,d,e}
    }
  }
}

export function roof(b,s,quality=1,color=JADE){
  const W=s.w*.5,L=s.l
  const q=quality,first=q===2&&s.id===0
  const rows=Math.max(4,Math.round(L/(first ? .535 : q===2 ? .335 : q===1 ? .445 : 2.2)))
  const dr=L/rows,glaze=first?glazedCourse(b,s,dr):null
  const steps=q===2?Math.ceil(W/(first ? .755 : .51)):q===1?5:3
  const span=(W-.4)/(steps-1)
  const offset=(u,v,y)=>[u,ridge(s,u,v)+y,v]
  const cap=(v,y)=>[0,ridge(s,0,v)+y,v]
  const parts=q===2?[[0,0],[.267,.008],[.335,.058],[.426,.092],[.52,.106],[.62,.09],[.7,.06],[.768,.009],[1,0]]:
    q===1?[[0,0],[.26,.019],[.46,.093],[.73,.046],[.82,0],[1,0]]:[[0,0],[1,0]]
  // Rolled glazed pans over the concave eave. Lips overlap the next tile at each joint.
  for(const sign of [-1,1]){
    const rim=[]
    for(let i=0;i<rows;i++){
      const z=i*dr
      const strip=shade(color,.67+.46*b.random())
      for(let j=0;j<steps;j++){
        const hue=shade(strip,.81+b.random()*.35)
        if(glaze){
          glaze(j?sign*(.4+(j-1)*span):0,sign*(.4+j*span),z,hue)
          continue
        }
        const u0=sign*W*j/steps,u1=sign*W*(j+1)/steps
        const point=(a,y,u,dy)=>offset(u,z+dr*a,y+dy-.113)
        const dy=q===2?.026:0
        for(let k=1;k<parts.length;k++){
          const [a,h]=parts[k-1],[t,g]=parts[k]
          let tint=shade(hue,k===1||k===parts.length-1?.52:1)
          const P=point(a,h,u0,0),Q=point(t,g,u0,0),R=point(t,g,u1,dy),S=point(a,h,u1,dy)
          b.quad('jade',tint,P,Q,R,S,[dr*(t-a),W/steps,i*dr+a,j*W/steps])
          if(q===2)b.quad('jade',shade(hue,.61),R,S,add(S,[0,-dy-.004,0]),add(R,[0,-dy-.004,0]))
        }
      }
      let p=offset(W*sign,z,-.158),e=offset(W*sign,z+dr,-.158)
      if(q){
        b.beam('wood',DARK,p,e,.15,.157)
        const mid=offset(sign*W,z+dr*.5,first ? -.087 : -.102)
        const lip=first ? .194 : .105
        const end=add(mid,[sign*lip,0,0])
        const metal=first?(sign<0?0x745027:0xc38e47):BRONZE
        b.rod('metal',metal,add(mid,[sign*-.035,0,0]),end,first ? .102 : .099,q===2?9:5)
        if(q===2){
          const face=add(mid,[sign*(first ? .211 : .118),0,0])
          b.rod('metal',first&&sign<0?BRONZE:GOLD,end,face,first ? .079 : .062,8,first ? .074 : .065)
        }
      }
      rim.push(p)
      if(i===rows-1)rim.push(e)
    }
    b.cable('wood',RUST,rim.map(p=>add(p,[0,-.128,0])),.11,5)
    b.cable('metal',BRONZE,rim.map(p=>add(p,[0,-.205,0])),.035,4)
    for(let side of [-1,1]){
      const end=side<0?0:L
      let pts=[]
      for(let j=0;j<=10;j++){
        const t=j/10,u=sign*t*W
        const p=offset(u,end,.01+.29*t**8)
        p[2]+=side*t**6*.34
        if(j){
          const prev=pts[j-1]
          b.beam('wood',BLOOD,add(prev,[0,-.18,0]),add(p,[0,-.18,0]),.19,.37)
          b.rod('jade',color,prev,p,.133,q?8:5,.144,false)
          b.beam('metal',BRONZE,add(prev,[0,-.11,side*.099]),add(p,[0,-.11,side*.099]),.036)
        }
        pts.push(p)
      }
      let tip=pts[10],fin=add(tip,[sign*.23,.36,side*.196])
      b.rod('jade',color,tip,fin,.15,7,.067)
      b.ball('metal',GOLD,...fin,.072,.096,.072,6,4)
      if(q)lantern(b,tip[0],tip[1]-.95,tip[2]-.26*side,.27,{far:q===1})
    }
  }
  const pieces=Math.round(L/(q===2?.46:q===1?1.25:3.5))
  for(let j=0;j<pieces;j++){
    const a=cap(L*j/pieces,-.15),c=cap(L*(j+1)/pieces,-.15)
    b.rod('jade',shade(color,.93+.29*b.random()),a,c,.217,q===2?16:7,.23,false)
    if(q)b.rod('jade',OXIDE,c,add(c,[0,0,.034]),.236,12,.236,false)
  }
  for(let end of [0,L]){
    if(!end&&(s.id===5||s.id===8)){
      // A projecting finial here occupied the courier's hips on a short
      // jump. Finish the catchable end flush, with a brass work edge.
      const y=ridge(s,0,0)
      b.rod('metal',BRONZE,[0,y-.135,-.028],[0,y-.135,.016],.204,14)
      for(const side of [-1,1]){
        const next=side*W*.10
        b.beam('metal',0xb48650,[0,y+.124,-.048], [next,ridge(s,next,0)+.124,-.048],.072,.033)
      }
      continue
    }
    const p=cap(end,-.128),d=end?1:-1
    b.rod('jade',OXIDE,p,add(p,[0,.165,.43*d]),.25,9,.195)
    b.rod('metal',BRONZE,add(p,[0,.165,.425*d]),add(p,[0,.17,.465*d]),.201,9)
  }
}
export function house(b,w,h,l,floors=2,q=0,color=RUST){
  // Raised stilts, carved window frames, crossbeams and a flared roof on each storey.
  for(let f=0;f<floors;f++){
    let W=w-f*w*.064,L=l-f*l*.052
    const y=f*h
    b.box('wood',color,0,y+h*.46,0,W,h*.98,L)
    b.box('dark',BLACK,0,y+h*.13,0,W+.39,.26,L+.37)
    b.box('wood',BLOOD,0,y+h*.926,0,W+.5,.38,L+.54)
    for(let sign of [-1,1])for(let rot of [0,Math.PI/2]){
      const side=rot?L:W,wall=rot?W:L
      b.frame(0,0,0,rot,()=>{
        const n=Math.max(1,Math.floor(wall/2.47))
        for(let j=0;j<n;j++){
          const z=-wall/2+wall/n*(j+.5),x=sign*(side*.5+.02)
          const lit=b.random()>.23
          if(q){
            windowBay(b,x,y+h*.53,z,wall/n*.73,h*.42,sign,q===2,lit)
            column(b,x,y,-wall/2+wall/n*j,h*.84,.145,VERMILION,q===2)
            if(j%2===1)lantern(b,x+sign*.91,y+h*.76,z,.234,{far:q<2})
          }else if(lit){
            const c=b.random()<.42?0xffb951:0xf47726
            const paper=shade(c,.54+b.random()*.56),u=x+.112*sign,lo=y+h*.36,hi=y+h*.68
            for(const side of [-1,1]){
              const a=z+side*.037,d=z+side*wall/n*.31
              b.quad('light',paper,[u,lo,a],[u,lo,d],[u,hi,d],[u,hi,a])
            }
            b.box('wood',BLACK,u,y+h*.53,z,.14,h*.35,.074)
            b.glow(x+sign*.15,y+h*.54,z,3.66,0xff5020,.23)
          }
        }
        if(q)rail(b,sign*(side*.5+.83),y,-wall*.5,wall,.98,q===2)
      })
    }
    const rise=W*.206
    b.frame(0,y+h+rise+.045,-L*.5-1.26,0,()=>roof(b,{w:W+3.13,l:L+2.52,fold:rise},q&&f===floors-1?1:0))
  }
}
// These two garlands frame the courier in the first shot. A denser red
// paper skin catches light at the centre and keeps the bamboo ribs visible.
// Only shade the new faces and their own reflected light and halo.
function eavesLamps(b,s){
  const first=b.groups.get('light')?.col.length||0,spill=b.lights.length,glow=b.halos.length
  const r=s.w/2
  for(let sign of [-1,1]){
    garland(b,[sign*(r-.1),-s.fold+.53,s.l-1.12],[sign*(r+10),-s.fold-2.85,s.l-8],6,1.08,.26)
    string(b,sign*(r-.64),-s.fold-.84,s.l-.42,6,.218)
  }
  const dye=b.groups.get('light').col
  for(let i=first;i<dye.length;i+=3){
    const red=dye[i]
    dye[i]=.255*red*red*red
    dye[i+1]*=.14
    dye[i+2]*=.047
  }
  for(let i=spill;i<b.lights.length;i++)b.lights[i][4]*=.107
  for(let i=glow;i<b.halos.length;i++){
    const lamp=b.halos[i]
    lamp[4]*=.037;lamp[5]*=.029;lamp[6]*=.015
  }
}

// The opening roof has a narrow ceramic reflection. Read the live controls
// without mutating the material used by the rest of the city.
function openingGlaze(mats){
  const {side,vertexColors,defines,vertexShader,fragmentShader,uniforms:base}=mats.jade
  const uniforms={...base,
    gloss:{get value(){return base.gloss.value*.51}},
    specExp:{get value(){return base.specExp.value*2.36}}
  }
  const jade=new ShaderMaterial({side,vertexColors,defines,vertexShader,fragmentShader,uniforms})
  return {...mats,jade}
}

export function buildRoof(mats,s){
  const local=s.id===0&&mats.jade?.defines?.ROOF?openingGlaze(mats):mats
  const b=new Batch(local,11641+s.id)
  roof(b,s,2)
  b.box('dark',BLACK,0,-s.fold-.46,s.l/2,s.w-1.07,.75,s.l-.21)
  b.frame(0,-s.fold-14.8,s.l*.5,0,()=>house(b,s.w-3,4,s.l-3,3,1))
  if(!s.id)eavesLamps(b,s)
  return b.finish('Celadon roof')
}
