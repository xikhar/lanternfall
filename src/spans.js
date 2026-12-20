import * as T from 'three'
import {Batch,shade,blend,colMix,add,sub} from './batch.js'
import {height,fork,mix,curve,clamp,PI,TAU,seed,hazardU,cranePoint} from './route.js'
import {maskPendulum} from './clearance.js'
import {lantern,rail,garland,string,cloth,column,RUST,BLACK,BRONZE,DARK,JADE,VERMILION,BLOOD,GOLD,ROSE,CEDAR,SUN,windowBay} from './kit.js'
import {roof} from './roofs.js'
import {cliffHouse} from './gorge-temple.js'
import {haloMap} from './tether.js'
import {RAIL,WALL,vaultHalf} from './parkour.js'

function beamRope(b,start,end,r=.045,dip=.44,color=0xb67a4a){
  const n=6, points=[]
  for(let i=0;i<=n;i++){
    const t=i/n
    let q=blend(start,end,t)
    q[1]-=Math.sin(t*PI)*dip
    points.push(q)
  }
  b.cable('wood',color,points,r,5)
}
// A post and bracket, with a wind-tossed silk prayer slip below the lamp.
function bracket(b,x,y,v,side,h=3.3,big=false){
  const rough=big?1.34:1
  const z=y+h
  column(b,x,y,v,h,.124*rough,0x8a301b,1)
  b.beam('wood',DARK,[x-side*.21,z,v],[x+side*1.06,z+.16,v],.129,.15)
  b.beam('wood',DARK,[x,z-.61,v],[x+side*.64,z+.09,v],.104)
  b.beam('metal',GOLD,[x-side*.26,z+.095,v],[x+side*1.09,z+.253,v],.049)
  b.rod('metal',BRONZE,[x,z+.127,v],[x,z+.54,v],.13,7,.013)
  b.rod('dark',BLACK,[x+side*.76,z+.123,v],[x+side*.76,z-.372,v],.013,5)
  lantern(b,x+side*.76,z-.55,v,.244*rough,{paper:big,tall:big})
  let u=x+side*.167
  cloth(b,[u,z-.07,v],[u+side*.188,z-.07,v],[u+side*.196,z-.872,v+.16],[u,z-.828,v+.2],.02,big?0xd63e1b:0xc93716,2,6,.102)
}
function deckCross(b,kind,x0,x1,v0,v1,y0,y1,c,t=.18,x2=x0,x3=x1){
  const l=x0+.005,r=x1-.005,end=v1-.012,start=v0+.012
  const l1=x2+.005,r1=x3-.005
  const a=[l,y0,start],d=[l1,y1,end],q=[r,y0,start],w=[r1,y1,end]
  // Short boards break over the joists. The grain and wear vary with each
  // piece. The narrow bevel catches the lamp instead of a bright outline.
  const boards=Math.ceil((r-l)/3.57)
  const offset=boards>1&&Math.floor(v0*2.3)%2?.46:0
  const cuts=boards+offset
  b.quad('dark',shade(c,.32),...[a,q,w,d].map(p=>add(p,[0,-.019,0])))
  for(let j=0;j<cuts;j++){
    const u=Math.max(0,j-offset)/boards,v=Math.min(boards,j+1-offset)/boards
    const x=mix(l,r,u)+(j>0?.006:0),z=mix(l,r,v)-(v<1?.006:0)
    const base=shade(c,.83+.23*b.random()),grain=b.random()*1.77
    const A=[x,y0,start],B=[z,y0,start]
    const C=[mix(l1,r1,v)-(v<1?.006:0),y1,end],D=[mix(l1,r1,u)+(j>0?.006:0),y1,end]
    b.quad(kind,[shade(base,.96),base,shade(base,.9),shade(base,.87)],A,B,C,D,[z-x,end-start,grain,b.random()*2.19])
    b.quad(kind,shade(base,1.16),[x,y0-.012,start-.009],[z,y0-.012,start-.009],B,A)
  }
  const low=p=>add(p,[0,-t,0])
  const n=shade(c,.57)
  b.quad('dark',n,low(a),low(q),q,a)
  b.quad('dark',n,low(w),low(d),d,w)
  b.quad('wood',n,low(q),low(w),w,q)
  b.quad('wood',n,low(d),low(a),a,d)
  b.quad('dark',n,low(d),low(w),low(q),low(a))
}
function truss(b,start,end,last){
  const [l,y,r,v]=start,[l1,y1,r1,v1]=end
  for(const [x,u,opp] of [[l,l1,r1],[r,r1,l1]]){
    b.beam('wood',DARK,[x,y-.46,v],[u,y1-.46,v1],.245,.29)
    b.beam('wood',RUST,[x,y-1.16,v],[u,y1-1.16,v1],.177,.19)
    b.beam('wood',CEDAR,[x,y-.41,v],[opp,y1-1.15,v1],.143)
    b.beam('wood',BLOOD,[x,y-1.13,v],[u,y1-.45,v1],.115,.146)
    b.box('wood',DARK,x,y-.812,v,.23,.97,.24)
    b.box('metal',BRONZE,x,y-1.11,v,.258,.078,.269)
    if(last)b.box('wood',DARK,u,y1-.812,v1,.23,.97,.24)
  }
  b.box('wood',DARK,(l+r)*.5,y-1.15,v,r-l+.29,.217,.211)
  if(last)b.box('wood',DARK,(l1+r1)*.5,y1-1.15,v1,r1-l1+.29,.217,.211)
}
function pier(b,x,y,v,side){
  b.rod('hill',0x383235,[x,-39,v],[x,y-1.21,v],1.39,8,.54)
  b.lathe('stone',0x62514b,x,y,v,[[-2.3,.59],[-2.06,.66],[-1.85,.78],[-1.74,.78],[-1.62,.63],[-1.48,.76]],8)
  b.box('wood',BLOOD,x,y-1.09,v,1.32,1.21,1.64)
  b.box('wood',DARK,x-side*.26,y-.49,v,1.82,.39,3.38)
  for(const dz of [-1,1]){
    b.beam('wood',RUST,[x,y-1.57,v+dz*.49],[x,y-.59,v+dz*1.51],.236,.273)
    b.beam('wood',CEDAR,[x,y-1.4,v+dz*.61],[x-side*1.66,y-.45,v+dz*.61],.233,.183)
  }
  b.box('metal',BRONZE,x,y-1.56,v,1.41,.16,1.76)
  b.box('metal',BRONZE,x,y-.725,v,1.45,.128,1.74)
}
function crossing(b,s){
  const L=s.l,cross=s.kind==='split',rope=s.kind==='ropeway'
  const pitch=rope?.378:.459,rows=Math.round(L/pitch),span=L/rows
  const weather=rope?0xad7243:cross?0x995436:0x965834
  const w=s.w/2
  const y=(side,v)=>height(s,side,v)
  const inner=v=>cross?fork(v,L)*1.165:0
  for(let i=0;i<rows;i++){
    let a=i*span,z=(i+1)*span
    const hue=shade(weather,.61+b.random()*.66)
    let edge=(b.random()-.5)*.088
    for(let sign of cross?[-1,1]:[1]){
      const base=y(sign,a),top=y(sign,z)
      const u0=cross&&sign===1?inner(a):-(w+edge)
      const u1=cross&&sign===-1?-inner(a):w+edge
      const l1=cross&&sign===1?inner(z):-(w+edge)
      const r1=cross&&sign===-1?-inner(z):w+edge
      const col=i%7===0?shade(hue,.72):hue
      deckCross(b,'wood',u0,u1,a,z,base,top,col,.18,l1,r1)
      for(let x of [(u0+l1)*.5+.48,(u1+r1)*.5-.48]){
        b.rod('metal',BRONZE,[x,(base+top)*.5-.008,(a+z)/2],[x,(base+top)*.5+.021,(a+z)/2],.032,6)
      }
      if(i%8===0){
        b.box('wood',DARK,(u0+u1)*.5,base-.28,a+.08,u1-u0+.66,.287,.244)
        b.box('metal',BRONZE,sign*(w+.19),base-.28,a+.08,.208,.318,.259)
      }
      if(!rope){
        // The guides are continuous even where the boards flare into two lanes.
        for(const side of [-1,1]){
          const guide=v=>cross&&side===-sign?sign*(inner(v)+.64):side*(w-.64)
          const x=guide(a),u=guide(z)
          b.beam('wood',0x612215,[x,base+.02,a],[u,top+.02,z],.12,.05)
          b.beam('metal',BRONZE,[x+.048,base+.055,a],[u+.048,top+.055,z],.02)
        }
      }
      if(i%8===0&&!rope){
        const v=Math.min(L,a+span*8),h=y(sign,v)
        const l=cross&&sign===1?inner(v):-w,r=cross&&sign===-1?-inner(v):w
        truss(b,[u0+.45,base,u1-.45,a],[l+.45,h,r-.45,v],i+8>=rows)
        if(cross&&sign<0&&a>8&&a<L-7){
          lantern(b,u1-.39,base-1.66,a,.196,{far:true})
          b.rod('wood',BLACK,[u1-.39,base-1.15,a],[u1-.39,base-1.61,a],.022,5)
          b.light(u1-.39,base-1.53,a,3.44,1.48)
        }
      }
    }
  }
  for(let side of [-1,1]){
    const n=Math.round(L/(rope?2.31:1.99))
    for(let j=0;j<=n;j++){
      const v=j*L/n,x=side*(w-.16),a=y(side,v)
      const next=(j+1)*L/n,near=y(side,next)
      const post=j===0||j===n||j%4===0
      if(post){
        bracket(b,x,a,v,side,3.04+.33*(j%3),s.ceremony)
        b.light(x,a+1.3,v,3.88,s.ceremony?1.36:.96)
        if(j&&j%4===0){
          const eye=k=>[x+side*.83,y(side,k*L/n)+3.164+.33*(k%3),k*L/n]
          garland(b,eye(j),eye(j-4),3,1.05,.145,{paper:s.ceremony})
        }
      }else{
        b.rod('wood',rope?CEDAR:RUST,[x,a-.45,v],[x,a+1.26,v],.084,7,.076)
        b.rod('metal',GOLD,[x,a+1.15,v],[x,a+1.3,v],.095,7,.091)
      }
      if(j<n){
        b.beam('dark',DARK,[x,a-.21,v],[x,near-.21,next],.228,.34)
        if(rope){
          for(let h of [.45,.99]){
            beamRope(b,[x,a+h,v],[x,near+h,next],.052,.12,0xbb864f)
            for(let k=0;k<4;k++){
              let z=v-.057+k*.038
              b.rod('wood',0x945631,[x,a+h-.077+k*.045,z],[x,a+h-.052+k*.045,z],.115,7)
            }
          }
        }else{
          for(let h of [.26,.78,1.09])b.beam('wood',RUST,[x,a+h,v],[x,near+h,next],.126,h>1?.12:.077)
          for(let i=1;i<5;i++){
            let t=i/5
            b.box('wood',BLOOD,x,mix(a,near,t)+.48,mix(v,next,t),.052,.49,.067)
          }
        }
      }
      if(cross&&v>6&&v<L-6){
        const x0=side*(inner(v)+.09)
        b.box('metal',BRONZE,x0,a+.285,v,.077,.62,.077)
        if(next<L-6)beamRope(b,[x0,a+.52,v],[side*(inner(next)+.09),near+.52,next],.032,.07)
      }
    }
    // Two large horns keep the main suspension cables high overhead.
    if(rope){
      for(let v of [1.7,L-1.7]){
        pier(b,side*(w+.51),-1.26,v,side)
        b.box('wood',BLOOD,side*(w-.19),-1.43,v,2.66,.382,.42)
        b.beam('wood',CEDAR,[side*(w+.51),-2.18,v],[side*(w-.7),-.63,v],.174,.29)
        string(b,side*(w-.22),-1.43,v-.34,4,.224,true)
        b.light(side*(w-.22),-1.54,v-.34,3.46,1.44)
        column(b,side*(w+.51),-2,v,7.86,.233,RUST)
        b.rod('metal',GOLD,[side*(w+.51),5.9,v],[side*(w+.51),6.68,v],.18,7,.009)
      }
      const cable=[]
      for(let j=0;j<=24;j++){
        let t=j/24,v=mix(1.7,L-1.7,t),u=side*(w+.51)
        let h=5.64-5.12*Math.sin(PI*t)
        cable.push([u,h,v])
        if(j%2===0){
          b.rod('wood',CEDAR,[u,h,v],[side*(w+.31),y(side,v)-.24,v],.044,5)
          b.rod('metal',GOLD,[u,h-.105,v],[u,h+.116,v],.136,7)
          if(j%6===0)string(b,u+side*.19,h-.39,v,4,.157)
        }
      }
      b.cable('wood',DARK,cable,.103,7)
    }
    if(!rope){
      for(let m=0;m<3;m++){
        const v=L*(.09+.41*m),x=side*(w-.72)
        pier(b,x,y(side,v),v,side)
      }
    }
  }
  if(s.ceremony){
    for(const v of [6,14,22,30]){
      for(const side of [-1,1]){
        const x=side*(w+.1)
        column(b,x,-.34,v,5.91,.114,RUST)
        b.box('wood',BLOOD,side*(w-.03),-.153,v,.85,.212,.35)
        b.box('metal',BRONZE,x,5.35,v,.256,.146,.253)
        b.rod('metal',GOLD,[x,5.58,v],[x,5.93,v],.125,7,.01)
        for(const dz of [-1,1])b.beam('wood',DARK,[x,1.56,v],[side*(w-.165),1.01,v+dz*1.11],.087)
      }
      garland(b,[-w-.1,5.38,v],[w+.1,5.38,v],5,.75,.238,{paper:true})
    }
  }
}
function flagstones(b,w,L){
  // Staggered slate with a short polished arris around each exposed seam.
  const rows=Math.round(L/.78),dy=L/rows
  const columns=Math.ceil(w/1.37),dx=w/columns
  b.box('dark',0x231c22,0,-.22,L/2,w,.393,L)
  for(let i=0;i<rows;i++){
    const z=i*dy,a=z+.014,d=z+dy-.014
    const offset=(i%2)*.5
    for(let j=0;j<columns+offset;j++){
      const x=Math.max(0,j-offset)*dx-w*.5+.011
      const u=Math.min(columns,j+1-offset)*dx-w*.5-.011
      const base=colMix(0x554c4d,0x767473,b.random()*.79)
      const c=shade(base,.74+b.random()*.39)
      const l=[x,0,a],r=[u,0,a],p=[u,0,d],q=[x,0,d]
      const uv=[u-x,d-a,b.random()*2.7,b.random()*2.7]
      b.quad('stone',[c,shade(c,.97),shade(c,.89),shade(c,.94)],l,r,p,q,uv)
      b.quad('stone',shade(c,1.2),[x,-.012,a-.01],[u,-.012,a-.01],r,l)
      b.quad('stone',shade(c,.57),[x-.008,-.012,a],l,q,[x-.008,-.012,d])
    }
  }
  for(const sign of [-1,1]){
    const x=sign*(w*.5-.58)
    for(let j=0;j<rows;j++){
      const z=j*dy,mid=z+dy*.5
      b.box('stone',0x3e3638,x,.001,mid,.229,.009,dy-.008)
      for(const side of [-1,1])b.box('metal',BRONZE,x+side*.107,.009,mid,.024,.013,dy-.008)
      if(j%3===1){
        b.rod('metal',BRONZE,[x,.005,mid],[x,.026,mid],.069,8,.058)
      }else for(let k=0;k<4;k++)b.box('dark',BLACK,x,.008,z+dy*(k+.5)/4,.119,.009,.042)
    }
  }
}
function railLamp(b,x,y,v){
  // Small oiled-paper lights on the outer rail, with a dark bronze hood.
  b.box('wood',BLACK,x,y-.117,v,.41,.29,.406)
  b.box('metal',BRONZE,x,y+.025,v,.416,.059,.416)
  b.lathe('light',SUN,x,y,v,[[.06,.184,0xc85313],[.25,.184,0xffbc5d],[.49,.184,0xff872b]],8)
  for(const i of [-1,1])for(const j of [-1,1])b.box('wood',DARK,x+i*.133,y+.259,v+j*.133,.038,.432,.038)
  b.lathe('dark',DARK,x,y,v,[[.475,.217],[.521,.309],[.553,.284],[.667,.073]],8)
  b.lathe('metal',GOLD,x,y,v,[[.664,.068],[.726,.059],[.761,.016]],6)
  b.glow(x,y+.24,v,1.98,0xff8535,.61)
  b.light(x,y+.18,v,3.99,1.92)
}
function restHouse(b,s){
  const W=s.w/2
  flagstones(b,s.w,s.l)
  for(let side of [-1,1]){
    const x=side*(W-.141)
    rail(b,x,.05,0,s.l,1.05,1,0x8b2917)
    for(let j=0;j<4;j++){
      let z=1.51+j*(s.l-3.02)/3
      bracket(b,x,.04,z,side,3.6,j%2===0)
      b.light(x,.95,z,4.74,.84)
      if(j<3)railLamp(b,x,1.13,z+(s.l-3.02)/6)
    }
    // Sloped masonry and the glazed lower storey beneath the terrace.
    b.frame(0,-10.6,s.l*.5,side>0?0:PI,()=>{
      let x=W-.92
      b.box('wood',BLOOD,x-.59,4.13,0,1.1,8.37,s.l-1.25)
      b.box('jade',JADE,x+.01,8.54,0,3.28,.62,s.l+1.35)
      for(let j=0;j<8;j++){
        let z=mix(-s.l*.415,s.l*.415,j/7)
        column(b,x,.33,z,8.1,.197,RUST)
        windowBay(b,x+.47,6.64,z,2.18,1.68,1,true,true)
        lantern(b,x+1.63,7.52,z,.31,{far:true})
      }
      b.rod('hill',0x404440,[0,-44,0],[0,6.3,0],W*2.3,9,W*1.42)
    })
  }
  const side=s.id===6?-1:1
  const turn=side<0?PI:0
  // A return alley separates the raised, swept eaves from the handrail.
  b.frame(side*(W+6.37),-5.98,s.l*.39,turn,()=>cliffHouse(b,8.6,14.5,3,true))
  b.frame(side*(W+7.24),-13.34,s.l*.85,turn+.19,()=>cliffHouse(b,9,8.33,5,true))
  for(let j=0;j<5;j++){
    const v=4.16+j*3.31
    b.beam('wood',RUST,[side*(W+3.44),2.78,v],[side*(W+.56),2.74,v],.118,.132)
    b.beam('wood',DARK,[side*(W+2.61),2.04,v],[side*(W+1.58),2.72,v],.088)
    b.frame(side*(W+1.45),2.65,v,turn,()=>{
      string(b,-.72,-.32,0,j===2?4:3,.193)
      const a=[-.31,0,0],z=[.33,0,0],p=[.37,-1.39,.15],q=[-.27,-1.23,.19]
      cloth(b,a,z,p,q,.04,0x591a16,4,7,.097)
    })
  }
}
function skiff(b,s){
  const w=s.w/2
  for(let j=0;j<48;j++){
    deckCross(b,'wood',-w,w,j*s.l/48,(j+1)*s.l/48,0,0,shade(0x97502e,.71+b.random()*.53))
  }
  b.box('wood',DARK,0,-1.27,s.l*.5,s.w-1.32,2.3,s.l-1.64)
  for(let e of [-1,1]){
    const x=e*(w-.17)
    b.beam('wood',BLOOD,[x,-.13,0],[x,-.13,s.l],.53,.55)
    rail(b,x,.03,0,s.l,1)
    for(let j=0;j<5;j++){
      const z=1.5+j*(s.l-3)/4
      bracket(b,x,0,z,e,3.5,j%2===0)
      windowBay(b,x-e*.36,-1.36,z,2.1,1.19,e)
      string(b,x+e*.34,-.22,z,5,.181,true)
      b.beam('wood',DARK,[x,2.73,z],[x+e*2.51,4.49,z],.081)
      b.beam('wood',RUST,[x,3.51,z],[x+e*2.51,4.49,z],.068)
      b.rod('metal',BRONZE,[x+e*2.51,4.32,z],[x+e*2.51,4.58,z],.065,6)
      if(j<4)cloth(b,[x,3.49,z],[x+2.51*e,4.52,z+.19],[x+2.25*e,4.47,z+4.22],[x,3.41,z+4.56],.44,j%2?0xe16835:0x3c8681,6,8,.24)
    }
  }
  for(let j of [3,18.6]){
    garland(b,[-w,5.13,j],[w,5.13,j],7,.65,.18)
    for(let e of [-1,1])b.rod('wood',DARK,[e*(w-.26),0,j],[e*w,5.28,j],.086,8)
  }
}
function valleyHouses(b,s){
  // A second bank below the skyline gives scale to the two exposed gaps.
  // Keep its roofs and festoons well to the left of the playable arc.
  const west=s.id===14
  const v=west?44.5:56.5,x=west?-13.4:-12.7,y=west?-11.43:-10.26
  const anchors=[]
  for(const [u,h,z,w,L,n,turn] of [[x,y,v,7.1,7.7,3,.13],[x-8.4,y-3.71,v+7,6.28,7.32,3,-.24]]){
    b.frame(u,h,z,turn,()=>{
      b.rod('hill',0x393036,[0,-32,0],[0,.2,0],5.1,9,w*.56)
      b.frame(0,0,0,PI,()=>cliffHouse(b,w,L,n,false))
      for(const sign of [-1,1]){
        const eye=[sign*(w*.42+.53),8.66,-L*.5-.55]
        string(b,eye[0],8.36,eye[2],6,.153,true)
        b.beam('wood',DARK,[eye[0]*.77,8.53,eye[2]*.66],eye,.106)
        if(sign===(u===x?-1:1))anchors.push(b.to(eye))
      }
    })
  }
  garland(b,anchors[0],anchors[1],6,1.06,.161,{far:true})
}
// Light the stone surface itself. The fixed lamps and each moving lantern
// share their real position with the wet, rough specular layer below.
function terraceSlate(stone,s,moving){
  if(!stone.fragmentShader)return stone
  const lamps=[]
  for(const h of s.hazards||[])if(h[0]==='weight'){
    const point=new T.Vector4(0,-50,0,1)
    moving.set(h,point)
    lamps.push(point)
  }
  for(const side of [-1,1])for(let j=0;j<3;j++){
    const x=side*(s.w*.5-.141),v=1.51+(j+.5)*(s.l-3.02)/3
    lamps.push(new T.Vector4(s.x+x*s.cos+v*s.sin,s.y+1.37,s.z+x*s.sin-v*s.cos,.46))
  }
  const polish=`
    if(abs(rest.y)<.023 && n.y>.66){
      vec3 water=texture2D(atlas,rest.xz*.129).rgb;
      float wet=smoothstep(.31,.7,.53*water.r+.47*texel.r);
      vec3 coat=normalize(mix(vec3(0.,1.,0.),n,.31+.42*wet));
      float skim=1.-smoothstep(.03,.63,V.y);
      col*=.93-.28*wet;
      col+=vec3(.44,.66,1.)*(.005+.026*wet)*skim;
      for(int i=0;i<SLATE_LAMPS;i++){
        vec4 lamp=slateLamp[i];
        vec3 d=lamp.xyz-W;
        float d2=dot(d,d);
        if(d2>81.)continue;
        vec3 l=d*inversesqrt(max(d2,.0001));
        float facing=max(0.,dot(l,coat));
        float shine=max(0.,dot(normalize(l+V),coat));
        float atten=(1.-smoothstep(26.,81.,d2))/(1.+.24*d2);
        float grain=clamp(.51+texel.r,.42,1.46);
        float streak=(.09*pow(shine,38.)+.28*pow(shine,163.))*(.24+1.04*wet);
        vec3 tint=lamp.w>.8?vec3(1.,.235,.038):vec3(1.,.42,.094);
        float spill=lamp.w>.8?2.21:lamp.w;
        col+=flame*tint*spill*atten*grain*(c*facing*.81+vec3(streak));
        if(lamp.w>.8){
          float proximity=1.-smoothstep(1.08,2.04,d.y);
          col*=1.-.38*proximity*exp(-3.1*dot(d.xz,d.xz));
        }
      }
    }
  `
  return new T.ShaderMaterial({
    vertexColors:true,side:T.DoubleSide,
    uniforms:{...stone.uniforms,slateLamp:{value:lamps}},
    defines:{...stone.defines,SLATE_LAMPS:lamps.length},
    vertexShader:stone.vertexShader,
    fragmentShader:'uniform vec4 slateLamp[SLATE_LAMPS];\n'+stone.fragmentShader.replace('// SURFACE_LIGHTING',polish)
  })
}
export function buildSpan(mats,s){
  const moving=new Map()
  if(s.kind==='terrace')mats={...mats,stone:terraceSlate(mats.stone,s,moving)}
  const b=new Batch(mats,95444+s.id*57)
  if(s.kind==='terrace')restHouse(b,s)
  else if(s.kind==='ferry')skiff(b,s)
  else crossing(b,s)
  if(s.id===14||s.id===17)valleyHouses(b,s)
  const group=b.finish(s.name)
  if(moving.size)group.userData.movingLamps=moving
  return group
}

function pendulumLantern(b){
  // The ribs follow the profile of the paper, including its rounded shoulder.
  // The lower cap clears the paving at the very bottom of the arc.
  const shape=[[-.862,.311,0x65110a],[-.749,.433,0xa9130a],[-.478,.593,0xe3270c],
    [-.161,.651,0xff6a19],[.175,.651,0xff8723],[.479,.599,0xf7350c],
    [.754,.448,0xb8240b],[.862,.294,0x821408]]
  b.frame(0,-4.01,0,0,()=>{
    b.lathe('light',SUN,0,0,0,shape,32,1,.022)
    for(let j=0;j<8;j++){
      const dx=Math.cos(j*TAU/8),dz=Math.sin(j*TAU/8)
      const frame=shape.map(([h,r])=>[dx*(r+.019),h,dz*(r+.019)])
      b.cable('metal',0x80451b,frame,.019,5)
    }
    for(const side of [-1,1]){
      b.lathe('dark',0x4e190c,0,.854*side,0,[[-.043,.344],[-.027,.411],[.024,.393],[.061,.267]],16)
      b.lathe('metal',BRONZE,0,side*.86,0,[[-.024,.416],[.012,.413],[.021,.399]],16)
      b.lathe('metal',BRONZE,0,side*.939,0,[[-.052,.14],[.004,.232],[.062,.119]],12)
      const r=side<0?.593:.599
      b.lathe('dark',BLOOD,0,.478*side,0,[[-.023,r+.016+side*.009],[.023,r+.016-side*.009]],32)
    }
    b.glow(0,.06,0,4.73,0xff3913,.58)
    b.light(0,.09,0,1.47,.97)
  })
}
// The narrow crossbar holds a heavy bob over the lane. Its cord length is fixed by
// the same circle used to animate the collision volume.
export function obstacle(mats,s,h,reflection){
  const [mode,v,bank]=h
  const b=new Batch(mats,6241+v*45)
  const weight=mode==='weight',isHigh=mode==='high'
  const x0=bank?bank*3.12:0
  const width=bank?2.06:Math.min(4.16,s.kind==='ship'?1.85:s.w*.46)
  const y=height(s,x0,v,0)
  const high=weight?5.13:isHigh?1.54:.59
  for(let side of [-1,1]){
    const x=x0+side*width
    b.rod('wood',0x642913,[x,0,0],[x,high+.29,0],.105,8,.07)
    b.lathe('metal',BRONZE,x,high+.32,0,[[-.08,.111],[.018,.15],[.09,.073],[.237,.026]],9)
    if(!weight)lantern(b,x,high+.47,0,.154,{naked:true})
  }
  if(weight){
    b.beam('wood',BLOOD,[x0-width-.31,high,0],[x0+width+.31,high,0],.32,.278)
    b.beam('metal',GOLD,[x0-width-.31,high-.12,0],[x0+width+.31,high-.12,0],.34,.032)
    for(let side of [-1,1])lantern(b,x0+(width-.38)*side,high-.67,0,.25,{tall:true})
  }else{
    const c=isHigh?0xffdd9e:0xe31a12
    const strip=isHigh?.25:.126
    const left=x0-width,right=x0+width
    cloth(b,[left,high+strip,0],[right,high+strip,0],[right,high-strip,0],[left,high-strip,0],.088,c,18,3,.076)
    for(let dy of [-1,1])b.rod('light',shade(c,.61),[left,high+dy*strip-.047,0],[right,high+dy*strip-.047,0],.018,6)
    for(let j=-2;j<=2;j++){
      const u=x0+j*width*.4
      b.lathe('metal',GOLD,u,high-.09-strip,0,[[-.11,.094],[-.023,.073],[.011,.042],[.086,.007]],8)
      b.glow(u,high-.084,0,.78,c,.57)
      // Gold chevrons read from a long distance.
      for(let side of [-1,1])b.beam('light',0xffdb89,[u+side*.111,high+(isHigh?.062:-.107),-.1],[u,high+(isHigh?-.045:-.016),-.1],.027)
    }
  }
  const model=b.finish(weight?'Pendulum':'Silk hurdle')
  model.position.set(0,y,-v)
  if(weight){
    const moving=new Batch(mats)
    moving.rod('metal',BRONZE,[0,0,0],[0,-3.61,0],.037,8)
    for(let j=1;j<7;j++)moving.lathe('metal',GOLD,0,-j*.546,0,[[-.072,.061],[0,.093],[.066,.05]],8)
    pendulumLantern(moving)
    const child=moving.finish('Festival pendulum')
    maskPendulum(child,h)
    child.position.set(x0,high,0);model.add(child)
    model.userData.update=t=>{
      const x=hazardU(s,h,t)
      child.rotation.z=Math.asin(clamp((x-x0)/4.01,-1,1))
      if(reflection)reflection.set(s.x+x*s.cos+v*s.sin,s.y+y+high-4.01*Math.cos(child.rotation.z),s.z+x*s.sin-v*s.cos,1)
    }
  }
  return model
}
function paperBird(){
  const positions=[],colors=[]
  const colorset=[0xffdc7e,0xfff3af,0xffa436,0xffbd4f,0xffedd0,0xed6c19]
  function face(id,a,c,d){
    positions.push(...a,...c,...d);const col=new T.Color(colorset[id]).toArray()
    colors.push(...col,...col,...col)
  }
  const tail=[0,.23,.395],back=[0,.12,.08],chest=[0,.018,-.157],base=[0,-.119,.023],neck=[0,.291,-.241],beak=[0,.208,-.386]
  for(let s of [-1,1]){
    const side=[s*.136,-.011,.022],wing=[s*.498,.186,.243],end=[s*.25,.031,-.084],head=[s*.023,.254,-.273]
    face(1,back,tail,side);face(0,back,side,chest);face(2,base,side,chest);face(3,tail,side,base)
    face(0,chest,neck,[s*.041,.146,-.12]);face(1,back,chest,[s*.041,.146,-.12])
    face(2,head,chest,neck);face(4,neck,head,beak)
    face(1,back,wing,side);face(3,side,wing,end);face(4,chest,end,side);face(2,wing,back,end)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  const obj=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}))
  obj.name='Folded crane'
  const groupg=new T.Group();groupg.add(obj)
  const glow=new T.Sprite(new T.SpriteMaterial({map:haloMap(),color:0xff961a,opacity:.86,depthWrite:false,blending:T.AdditiveBlending}))
  glow.scale.setScalar(1.78)
  groupg.add(glow)
  return groupg
}
let masterCrane=null
// Timber dividers along the market and covered bridge. Pale silk and brass
// wraps are grab points. The top face shares the parkour collision constant.
function handrails(b,s){
  for(const v of s.vaults||[]){
    const r=vaultHalf(s),y=height(s,0,v),top=y+RAIL
    b.box('wood',0x77361d,0,top-.089,v,2*r,.176,.19)
    b.box('metal',BRONZE,0,top-.156,v-.1,2*r,.022,.023)
    b.box('wood',0x52291e,0,y+.19,v,2*r-.14,.09,.092)
    for(let sign of [-1,1]){
      const x=sign*(r-.146)
      b.box('wood',DARK,x,y+.288,v,.145,.641,.22)
      b.box('wood',0x733923,x,y+.045,v,.19,.096,.86)
      b.beam('wood',0x894022,[x,y+.112,v],[x-sign*.45,top-.162,v],.083,.123)
      for(const d of [-.193,0,.193]){
        b.box('metal',BRONZE,x,y+.073,v+d,.204,.044,.047)
      }
      for(let n of [r-.12,.58,.64,.7]){
        b.box('silk',n>.9?0xbe431c:0xffd7a3,n*sign,top-.087,v,.053,.196,.207)
      }
      if(r>2.28){
        b.box('wood',RUST,x*.53,y+.29,v,.102,.592,.13)
        b.box('metal',GOLD,x*.53,top-.075,v,.038,.16,.22)
      }
      lantern(b,x,y+.386,v-.131,.09,{paper:true,naked:true})
      b.beam('light',0xffd59a,[0,top-.034,v-.109],[.124*sign,top-.108,v-.109],.021,.015)
    }
    for(let n=-2;n<=2;n++){
      const x=.19*n
      b.box('silk',n===0?0xc54a23:0x91301e,x,y+.41,v-.02,.17,.336,.037)
      b.box('metal',GOLD,x,y+.288,v-.041,.174,.016,.009)
    }
  }
  if(!s.wall)return
  const [start,end]=s.wall,z=.5*(start+end),length=end-start,x=WALL
  const base=height(s,x,z)-.48,cap=2.24
  const span=cap-base
  b.box('stone',0x756858,x+.374,(cap+base)/2,z,.729,span,length)
  // Deep stained plank siding, slightly polished at the worn line.
  for(let j=0;j<15;j++){
    b.box('wood',j%4===1?0x763f2a:0x643321,x,base+(j+.5)*span/15,z,.074,span/15-.012,length)
  }
  for(let step of [base+.34,.093,.238,cap-.152]){
    b.box('wood',0x402618,x-.024,step,z,.11,.093,length)
    b.box('metal',BRONZE,x-.083,step,z,.012,.019,length)
  }
  for(let j=0;j<=4;j++){
    const v=start+j*length/4
    b.box('wood',0x561912,x-.013,(cap+base)/2,v,.121,span,.132)
    for(let n of [.094,1.692])b.box('metal',BRONZE,x-.017,n,v,.15,.097,.155)
    if(j%2===0)lantern(b,x-.26,cap-.302,v,.153,{tall:true})
  }
  b.box('wood',DARK,x+.345,cap+.12,z,1.15,.264,length+.58)
  for(const [v,side] of [[start,-1],[end,1]]){
    b.box('wood',RUST,x+.696,(cap+base)/2,v,.132,span,.14)
    for(const h of [.09,1.69,cap-.04]){
      b.box('wood',DARK,x+.345,h,v+side*.036,.825,.135,.072)
      b.box('metal',BRONZE,x+.345,h+.03,v+side*.077,.841,.031,.014)
    }
    b.rod('metal',BRONZE,[x+.35,cap+.58,v+side*.51],[x+.35,cap+.58,v+side*.552],.174,10,.125)
  }
  for(let j=0;j<Math.ceil((length+.44)/.19);j++){
    const v=start-.22+.19*j
    const tile=shade(0x085543,.56+.47*b.random())
    b.rod('jade',tile,[x-.338,cap+.15,v],[x+.35,cap+.53,v],.111,8)
    b.rod('jade',shade(tile,.77),[x+.35,cap+.53,v],[x+1.06,cap+.15,v],.111,8)
    b.rod('dark',0x172e2a,[x-.345,cap+.151,v],[x-.342,cap+.151,v],.072,8,.082)
    if(j%3===0)b.rod('metal',0x9a6331,[x-.351,cap+.151,v],[x-.345,cap+.151,v],.035,7)
  }
  b.rod('jade',JADE,[x+.35,cap+.58,start-.52],[x+.35,cap+.58,end+.52],.16,10)
  for(let i=0;i<4;i++){
    const v=start+.38+i*.32,y=.65+i*.077
    for(let sgn of [-1,1])b.beam('light',0xd79348,[x-.096,y,v],[x-.096,y+.128*sgn,v-.18],.016,.022)
  }
}
export function waypoints(mats,s,model){
  const objects=[],cranes=[]
  if(s.wall||s.vaults){
    const b=new Batch(mats,s.id*129)
    handrails(b,s);model.add(b.finish('Timber holds'))
  }
  for(const h of s.hazards||[]){
    const m=obstacle(mats,s,h,model.userData.movingLamps?.get(h))
    model.add(m);objects.push(m)
  }
  for(let i=0;i<(s.seals?.length||0);i++){
    const [x,z]=s.seals[i]
    if(!masterCrane)masterCrane=paperBird()
    const m=masterCrane.clone()
    model.add(m);cranes.push(m)
    m.position.set(x,height(s,x,z)+1.19,-z)
  }
  if(s.exit==='jump'){
    const b=new Batch(mats)
    for(let side of [-1,1]){
      const x=side*(s.kind==='roof'?1.44:1.98)
      let y=height(s,x,s.l)
      b.lathe('metal',BRONZE,x,y,s.l,[[-.18,.118],[.067,.118],[.121,.07],[.448,.061],[.51,.146]],8)
      lantern(b,x,y+.662,s.l,.166,{paper:true,naked:true})
      b.lathe('dark',DARK,x,y,s.l,[[.805,.118],[.848,.19],[.922,.029]],8)
    }
    model.add(b.finish('Edge lanterns'))
  }
  return g=>{
    const time=g.time
    for(let o of objects)o.userData.update?.(time)
    for(let [i,c]of cranes.entries()){
      c.visible=!g.seals.has(s.id+'-'+i)
      if(!c.visible)continue
      const [u,v]=s.seals[i]
      c.position.y=height(s,u,v)+1.19+.165*Math.sin(3.4*time+i+s.id)
      c.rotation.y=1.41*Math.sin(time*1.54+i+s.id)
      c.rotation.z=.15*Math.cos(time*2.15+s.id)
    }
  }
}
function watchtower(b,light){
  // Two inhabited floors beneath the open winch. Windows face the incoming
  // runner as well as the two side approaches on the return swing.
  b.rod('hill',0x44393b,[0,-62,0],[0,-8.56,0],5.69,9,2.97)
  b.box('wood',0x4c211c,0,-5.66,0,4.93,6.23,4.83)
  b.lathe('stone',0x534744,0,-9.74,0,[[0,2.63],[.57,3.05],[.64,3.22],[.91,3.28],[1.01,3]],8)
  for(const level of [-8.46,-5.46,-2.52]){
    b.box('dark',BLACK,0,level-.19,0,5.32,.48,5.32)
    b.box('wood',RUST,0,level,0,5.64,.29,5.64)
    b.box('metal',BRONZE,0,level+.084,0,5.7,.058,5.7)
  }
  for(const yaw of [0,PI*.5])b.frame(0,0,0,yaw,()=>{
    for(const side of [-1,1]){
      const x=side*2.507
      b.box('wood',BLOOD,x,-5.49,0,.18,6.15,.22)
      for(const z of [-1,1]){
        windowBay(b,x,-3.85,z*1.16,1.66,1.47,side,1,true)
        windowBay(b,x,-7.06,z*1.16,1.39,.99,side,0,z===side||yaw===0&&light)
        b.beam('wood',CEDAR,[x,-6.32,z*1.95],[side*3.11,-5.48,z*1.95],.142,.18)
        b.box('wood',BLOOD,x,-4.82,z*1.16,.52,.138,1.99)
      }
    }
  })
  for(const side of [-1,1]){
    for(const q of [-1,1]){
      const x=side*2.46,v=q*2.46
      b.rod('wood',VERMILION,[x,-8.48,v],[x,-2.46,v],.186,7)
      b.box('metal',BRONZE,x,-4.95,v,.376,.178,.376)
      b.box('wood',RUST,x,-5.38,v,.5,.217,1.29)
      b.box('wood',BLOOD,x,-5.59,v,1.02,.207,.47)
      b.beam('wood',DARK,[x,-2.81,v],[x*1.28,-1.72,v*1.22],.157,.22)
    }
    string(b,2.87*side,-1.76,-2.72,7,.173,true)
    b.light(2.82*side,-2.21,-2.71,2.95,1.6)
    for(const q of [-1,1]){
      column(b,1.62*side,-2.51,.98*q,5.98,.184,RUST)
      b.beam('wood',RUST,[side*1.62,1.94,.98*q],[side*.55,3.08,.98*q],.157,.2)
    }
    b.box('wood',BLOOD,0,3.09,.98*side,4.54,.357,.33)
  }
  b.frame(0,-4.92,-3.28,0,()=>roof(b,{w:6.56,l:6.56,fold:.64},0))
  b.frame(0,-.58,-3.38,0,()=>roof(b,{w:6.81,l:6.76,fold:1.11},1))
  b.frame(0,4.56,-2.36,0,()=>roof(b,{w:5.58,l:4.7,fold:1.15},1))
}
export function ringSupport(mats,flip=1,light=false){
  // Gold eyes hang from an elevated timber cantilever at the side of the air lane.
  const b=new Batch(mats,104)
  const x=flip*7.85
  b.frame(x,0,0,0,()=>watchtower(b,light))
  b.beam('wood',BLOOD,[x+flip*.63,3.16,0],[-flip*.37,2.97,0],.246,.54)
  b.beam('metal',GOLD,[x,2.941,-.148],[-flip*.47,2.783,-.145],.062,.048)
  b.beam('wood',CEDAR,[x-flip*1.61,1.31,0],[x-flip*4.26,2.872,0],.19,.25)
  for(let j=0;j<=8;j++)b.box('metal',BRONZE,flip*(.6+j*.63),3.008+j*.013,0,.069,.55,.293)
  b.rod('metal',GOLD,[0,2.61,0],[0,3.23,0],.166,8,.104)
  garland(b,[x-flip*1.65,2.58,0],[flip*2.03,2.85,0],4,.69,.172,{paper:light})
  return b.finish('The hanging tower')
}
