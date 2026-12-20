import {add,blend,shade,colMix} from './batch.js'
import {BLACK,VERMILION,BLOOD,DARK,JADE,OXIDE,BRONZE,GOLD,lantern} from './kit.js'

// From the opposite ridge only the eaves, brackets and lit screens survive
// at pixel scale. Make the windows as open latticework over paper panes.
// The return wall against the rock stays dark.
function facade(b,x,v,length,sign,detail){
  const n=Math.max(2,Math.round(length/2.4))
  const w=length/n
  const under=0x3d160e
  const band=(k,tint,a,end,lo,hi,off=0)=>{
    const u=x+sign*off
    b.quad(k,tint,[u,lo,a],[u,lo,end],[u,hi,end],[u,hi,a])
  }
  // Timber, paper and muntins tile one face. Layers even 20 mm apart can
  // exchange depth on the long approach to the gorge. Keep the projecting
  // balcony and corbels distinct from this plane.
  band('wood',under,v,v+length,.113,.61)
  band('wood',BLOOD,v,v+length,.61,.743)
  band('wood',BLOOD,v,v+length,2.262,2.41)
  band('metal',BRONZE,v,v+length,2.41,2.46)
  band('wood',BLOOD,v,v+length,2.46,2.48)
  const rails=detail?[.93,1.81,2.05]:[1.93]
  for(let i=0;i<n;i++){
    const center=v+w*(i+.5),edge=w*.366,z=center-edge,t=center+edge
    const lit=b.random()>.23||i===0
    const c=lit?colMix(0xdb5619,0xffbe51,b.random()):0x142130
    const lum=.64+b.random()*.36
    const left=shade(c,lum*.61),hot=shade(c,lum*1.32)
    const cols=detail?6:4
    band('wood',BLOOD,v+w*i,z-.07,.743,2.262)
    band('wood',BLOOD,t+.07,v+w*(i+1),.743,2.262)
    band('wood',BLACK,z-.07,t+.07,.743,.825)
    band('wood',BLACK,z-.07,t+.07,2.18,2.262)
    let previous=z-.07
    for(let j=0;j<cols;j++){
      const a=z+(t-z)*j/cols+(j===cols/2?.049:.017)
      const e=z+(t-z)*(j+1)/cols-.019
      const swatch=j===0||j===cols-1?shade(c,lum*.82):hot
      band('wood',BLOOD,previous,a,.825,2.18)
      previous=e
      const tint=y=>blend(left,swatch,(y-.82)/1.37)
      const pane=(lo,hi)=>{
        const low=tint(lo),high=tint(hi)
        band('light',[low,low,high,high],a,e,lo,hi)
      }
      let bottom=.825
      for(const y of rails){
        pane(bottom,y)
        band('wood',DARK,a,e,y,y+.035)
        bottom=y+.035
      }
      pane(bottom,2.18)
    }
    band('wood',BLOOD,previous,t+.07,.825,2.18)
    if(lit){
      b.glow(x+sign*.06,1.57,center,2.77,0xff5d18,.32)
      b.light(x+sign*.26,1.55,center,3,.68)
    }
    const col=v+w*i
    band('wood',VERMILION,col-.111,col+.11,.113,2.48,.117)
    band('wood',DARK,col-.26,col+.26,2.27,2.39,.227)
  }
  // Recessed balcony rail above the first set of tiles.
  band('wood',DARK,v-.04,v+length+.04,.07,.23,.55)
  band('wood',BLOOD,v-.04,v+length+.04,.71,.804,.55)
  for(let i=0;i<=n*4;i++){
    const u=v+i*w/4,r=i%4?.025:.058
    band('wood',VERMILION,u-r,u+r,.23,.71,.55)
  }
}

function sweptRoof(b,w,l,last,detail){
  const reach=w*.5+1.35,half=l*.5+1.14
  const rise=last?1.52:.66
  // Higher corners are swept out past the gable edge and end in a thin
  // bronze finial. Continuous pan strips follow the pitch under the cap.
  for(let side of [-1,1]){
    function roof(u,t){
      const wing=t**6*u**5
      return [side*(reach*u+.18*wing),2.72+rise*(1-u)**2+t**6*(.19+.54*u**5),
              t*(half+.32*wing)]
    }
    const path=(u,t,offset)=>add(roof(u,t),[0,offset,0])
    const strips=detail&&last?16:10
    for(let j=0;j<strips;j++){
      const t=j*2/strips-1,T=t+2/strips
      const glaze=shade(JADE,.73+b.random()*.48)
      for(let i=0;i<4;i++){
        const u=i/4,U=(i+1)/4
        b.quad('jade',glaze,roof(u,t),roof(u,T),roof(U,T),roof(U,t),[.49,reach*.25,j*.49,u*reach])
        if(detail){
          b.quad('jade',OXIDE,path(u,t,.012),path(u,t+.018,.036),path(U,t+.018,.036),path(U,t,.012))
        }
      }
      b.quad('wood',DARK,path(1,t,-.19),path(1,T,-.19),roof(1,T),roof(1,t))
      const edge=[side*.012,0,0]
      b.quad('metal',BRONZE,add(path(1,t,-.055),edge),add(path(1,T,-.055),edge),
             add(path(1,T,-.01),edge),add(path(1,t,-.01),edge))
      if(last&&side<0)b.rod('jade',OXIDE,roof(0,t),roof(0,T),.152,5,.152,false)
    }
    for(let t of [-1,1]){
      for(let j=0;j<7;j++){
        const u=j/7,U=(j+1)/7
        const r=roof(u,t),s=roof(U,t)
        b.quad('wood',BLOOD,path(u,t,-.29),path(U,t,-.29),s,r)
        b.quad('jade',OXIDE,r,s,path(U,t,.13),path(u,t,.13))
        b.quad('metal',BRONZE,path(u,t,.13),path(U,t,.13),path(U,t,.174),path(u,t,.174))
      }
      const lip=roof(1,t),finial=add(lip,[side*.25,.37,t*.3])
      b.rod('jade',OXIDE,lip,finial,.12,6,.044,false)
      b.rod('metal',BRONZE,finial,add(finial,[.031*side,.15,t*.08]),.089,5,.017,false)
      if(side<0){
        const p=add(lip,[.34,-.81,t*-.53])
        lantern(b,...p,.202,{far:true})
        b.rod('dark',DARK,p,add(p,[0,.65,0]),.016,3,.016,false)
        b.light(...p,2.65,1.22)
      }
    }
  }
}

function bronzeBell(b,w,l){
  const midX=-w*.23
  for(const x of [-1,1])for(const v of [-1,1]){
    const u=w*x*.48,z=l*v*.46
    b.rod('wood',VERMILION,[u,.18,z],[u,2.65,z],.15,6,.12,false)
    b.box('metal',BRONZE,u,.22,z,.33,.17,.33)
    b.box('wood',BLOOD,u,2.42,z,.56,.28,.56)
  }
  b.box('wood',DARK,midX,2.43,0,.19,.24,l+.39)
  b.rod('metal',GOLD,[midX,2.43,0],[midX,2.04,0],.072,6,.058,false)
  b.lathe('metal',BRONZE,midX,0,0,[
    [.47,.81,BRONZE],[.56,.87,GOLD],[.69,.74,BRONZE],[1.41,.55,0x855323],
    [1.46,.58,GOLD],[1.55,.54,BRONZE],[1.91,.42,BRONZE],[2.09,.099,GOLD]
  ],10)
  b.light(-w*.41,.91,.88,3.46,1.53)
  for(const z of [-1,1])lantern(b,-w*.44,1.88,z*l*.29,.183,{far:true,paper:true})
}

// The pole is rigid. Flex grows quickly beyond the seam, and the tail lifts
// in the same breeze as the market awnings and ropes.
function streamer(b,x,z,h){
  b.rod('metal',BRONZE,[x-.08,.45,z-.47],[x-.08,.45,z+.47],.056,5,.048,false)
  const hem=(u,t)=>[x-.08-.81*t*t+.12*Math.sin(u*9+t*7),.42-h*t-.17*t*Math.sin(u*3.1),z+(u-.5)*.79+.32*t]
  for(let j=0;j<10;j++){
    const t=j*.1,T=t+.1
    const stripe=[0,.09,.46,.54,.91,1]
    for(let k=0;k<5;k++){
      const a=stripe[k],c=stripe[k+1]
      const tint=j===8||!k||k===4?GOLD:k===2?0x881621:0xca2313
      b.quad('silk',tint,hem(a,t),hem(c,t),hem(c,T),hem(a,T),[c-a,.1,a,t],[t*.52,t*.52,T*.52,T*.52])
    }
  }
}
export function cliffHouse(b,w,l,levels,detail,style){
  for(let f=0;f<levels;f++){
    const W=w-f*w*.075,L=l-f*l*.064
    b.frame(0,f*3.06,0,0,()=>{
      b.box('dark',BLACK,0,.05,0,W+1.17,.126,L+1.16)
      b.box('wood',VERMILION,0,2.65,0,W+.74,.34,L+.69)
      if(style==='bell'&&f===levels-1)bronzeBell(b,W,L)
      else{
        // The boxed floor and soffit above close the room. Fit the walls
        // between them so a second pair of caps cannot show through.
        const u=W*.5,z=L*.5
        b.quad('wood',BLOOD,[u,.113,-z],[u,.113,z],[u,2.48,z],[u,2.48,-z])
        facade(b,-W*.5,-L*.5,L,-1,detail)
        b.frame(0,0,0,Math.PI*.5,()=>{
          for(const sign of [-1,1])facade(b,sign*L*.5,-W*.5,W,sign,detail)
        })
        for(const sign of [-1,1])b.box('wood',VERMILION,-W*.5-.065,1.42,sign*L*.5,.196,2.83,.198)
      }
      sweptRoof(b,W,L,f===levels-1,detail)
    })
  }
  if(style==='banners')for(const sign of [-1,1])streamer(b,-w*.5-.99,sign*l*.35,sign<0?5.1:5.64)
  b.light(-w*.5-.16,.65,0,5.23,.58)
}
