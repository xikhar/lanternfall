import * as T from 'three'
import {seed} from './route.js'
import {Batch,add,shade} from './batch.js'
import {lantern,garland,string,BLACK,VERMILION,BLOOD,DARK,JADE,OXIDE,BRONZE} from './kit.js'
import {cliffHouse} from './gorge-temple.js'
import {cascade} from './gorge-water.js'
import {mountains} from './gorge-stone.js'

// A covered passage above the outflow. The lower curve is an ellipse, so
// the stone arch thickens at its feet without bending the walkway too far.
function moonBridge(b,x,y,v,r,covered){
  const deck=t=>y+1.86*(1-t*t)
  const under=t=>y-1.84+3.31*Math.sqrt(Math.max(0,1-t*t))
  const roof=(t,u)=>[x+u*2.21,deck(t)+2.71+.88*(1-Math.abs(u))**2+.35*t**6*u*u,v+t*r]
  const n=20
  for(let i=0;i<=n;i++){
    const t=i*2/n-1,a=t+2/n,h=deck(t),k=deck(a),z=v+t*r,w=v+a*r
    if(i<n){
      b.quad('stone',0x626366,[x-1.28,h,z],[x+1.28,h,z],[x+1.28,k,w],[x-1.28,k,w])
      b.quad('stone',0x3c4041,[x+1.27,under(t),z],[x-1.27,under(t),z],[x-1.27,under(a),w],[x+1.27,under(a),w])
      if(covered)b.rod('jade',OXIDE,roof(t,0),roof(a,0),.136,6,.136,false)
    }
    for(let side of [-1,1]){
      const u=x+side*1.27
      if(i<n){
        b.quad('stone',shade(0x8e8480,.79+b.random()*.18),
          [u,h,z],[u,k,w],[u,under(a),w],[u,under(t),z])
        b.beam('stone',0x827669,[u,h-.12,z],[u,k-.12,w],.21,.14)
        for(let height of [.27,.83]){
          const [X,Y]=[u-.09*side,h+height]
          b.beam('wood',VERMILION,[X,Y,z],[X,k+height,w],.087,height===.27?.058:.094)
        }
        if(covered){
          b.beam('wood',BLOOD,[u,h+2.43,z],[u,k+2.43,w],.22,.33)
          b.beam('wood',BRONZE,[u,h+2.36,z],[u,k+2.36,w],.236,.042)
          for(let j=0;j<4;j++){
            const p=j*side*.25,q=p+.25*side
            b.quad('jade',JADE,roof(t,p),roof(a,p),roof(a,q),roof(t,q),[2*r/n,.61,(1+t)*r,j*.61])
          }
          b.beam('wood',BLOOD,add(roof(t,side),[0,-.087,0]),add(roof(a,side),[0,-.087,0]),.11,.16)
          b.rod('jade',OXIDE,roof(t,side),roof(a,side),.079,5,.079,false)
        }
      }
      if(i%4===0){
        const post=u-.096*side
        b.box('wood',VERMILION,post,h+(covered?1.3:.53),z,.17,covered?2.69:1.06,.17)
        b.box('metal',BRONZE,post,h+1.01,z,.186,.074,.186)
        if(covered){
          b.box('wood',DARK,post,h+2.51,z,1.55,.176,.19)
          b.box('wood',VERMILION,post,h+2.25,z,.42,.19,.69)
          b.rod('dark',DARK,[u+.32*side,h+2.46,z],[u+.32*side,h+2.06,z],.019,3,.019,false)
        }else{
          b.beam('metal',BRONZE,[post,h+.98,z],[u+.32*side,h+1.13,z],.068)
        }
        const ly=h+(covered?1.99:1.25)
        lantern(b,u+.32*side,ly,z,.175,{far:true})
        b.light(u+.27*side,ly,z,2.72,1.72)
      }else b.box('wood',BLOOD,u-.09*side,h+.51,z,.049,.69,.046)
    }
  }
  for(let side of [-1,1]){
    const z=v+r*side
    b.box('stone',0x625f5a,x+.18,y-1.91,z,3.22,.28,.69)
    b.beam('wood',DARK,[x-1.22,y-2.1,z],[x+6.2,y-2.12,z],.29)
    b.beam('wood',DARK,[x-1.03,y-2.09,z],[x+5.77,y-4.06,z+.47*side],.22)
  }
}

function terrace(b,c,x,y,v,w,l,levels,detail=0,style){
  const end=x-w*.5-.77,start=v-l*.5-.55
  c.reserve(x,y,v,w,l,levels)
  b.box('stone',0x666868,x,y-.38,v,w+1.49,.71,l+1.27)
  b.box('dark',BLACK,x,y-.08,v,w+1.92,.25,l+1.64)
  b.frame(x,y,v,0,()=>cliffHouse(b,w,l,levels,detail,style))
  b.box('wood',DARK,x+.46,y-w*.52,v,.35,.27,l+1.71)
  for(let j=0;j<=3;j++){
    const p=start+j*(l+1.1)/3
    b.beam('wood',DARK,[end,y-.31,p],[x+.52,y-w*.53,p],.26)
    b.beam('wood',DARK,[x+.42,y-w*.52,p],[x+w*.89,y-w*.53,p],.26)
    b.beam('wood',DARK,[end,y-.52,p],[x+w*.46,y-.52,p],.25)
    if(j!==1)c.vine(end-.11,y-.28,p,.97+1.73*b.random())
  }
  if(detail)string(b,end-.39,y+1.23,start+.34,6,.143,true)
}

// Each cascade occupies an actual gap in the wall. The ledge sits inside
// the upper sheet, and a second outflow descends into the valley mist.
function shelvingFalls(water,rock,x,y,v,width,landing,rand,temple,split,peak){
  const landingX=temple?17.34:16.27
  const drop=y-landing,speed=(x-landingX)/Math.sqrt(drop/4.905)
  rock.spire(x+5.19,v,5.08,width*.78,-49,y-.26,.96,0)
  rock.spire(x+1.51,v,1.48,width*.64,y-5.44,y-.15,1,0)
  for(let j=0;j<9;j++){
    const u=j/8-.5,border=Math.abs(u)>.32
    rock.spire(x+.41+rand()*.25,v+u*width*1.21,.54+rand()*.44,.55+rand()*.34,
      y-1.49-rand(),y+rand()*.27-(border?.16:.29),.85,border?.68:0)
  }
  for(const side of [-1,1]){
    const z=v+side*(width*.51+.34)
    rock.vine(x-.07,y,z,2.3+rand()*2.3)
    rock.crown(x+.34,y,z,.74)
  }
  if(split){
    // Two separate currents fan past an outcrop on Firefly Heights.
    rock.spire(x+.17,v-.084*width,.91,.63,y-8.64,y+.43,.78,.47)
    water.veil(x+.46,y,v+width*.239,width*.61,drop+.35,speed,.26,.91)
    water.veil(x+.12,y+.08,v+.183*width,width*.29,drop+.29,speed+.22,.33,.51)
    water.veil(x+.21,y+.04,v-.331*width,width*.42,drop+.32,speed+.42,-.37,.65)
  }else{
    water.veil(x+.46,y,v,width,drop+.35,speed,.22,1.19)
    water.veil(x+.11,y+.075,v+.132*width,width*.51,drop+.24,speed+.18,.12,.63)
    water.veil(x+.33,y-.06,v-.34*width,width*.25,drop+.46,speed+.19,-.29,.43)
    if(peak&&!temple){
      rock.spire(x-.32,v-width*.59,.84,.81,y-17.03,y+.18,.89,.51)
      water.veil(x-.82,y+.12,v-width*.58,width*.18,drop+.41,speed-.14,-.57,.29)
    }
  }
  const bench=landingX+2.3
  rock.spire(bench,v,3.34,width*.88,-52,landing-.16,.95,0)
  for(let i=0;i<9;i++){
    const a=(i/8-.5)*1.41
    rock.spire(landingX+rand()*.64,v+width*.5*a,.65+rand()*.89,.52+rand()*.61,
      landing-2.92-rand()*2,landing-.26+rand()*.83,.97,0)
  }
  water.basin(landingX,landing,v,width)
  water.plume(landingX,landing+.34,v,width,8,.77)
  water.plume(landingX+.39,landing+2.13,v,width*.91,6,.41)
  water.veil(landingX-.67,landing+.41,v+.48,width*.86,25+rand()*6,2.08,-.36,1)
  water.veil(landingX-.59,landing+.32,v-.36*width,width*.44,29,1.52,.39,.41)
}

export function buildGorge(mats,s){
  const group=new T.Group()
  group.name='Hanging gardens · '+s.name
  const l=s.l,temple=s.gorge>=3,peak=s.y>20,rand=seed(113981*s.id+7)
  const b=new Batch(mats,4416+s.id)
  const rock=mountains(mats,b,rand,s,group)
  const water=cascade(mats,rand,group)
  const bells=s.kind==='terrace',split=s.gorge===2
  const lip=temple?2.31:peak?8.12:s.gorge===1?5.91:4.27
  const r=temple?4.06:s.gorge===1?5.84:5.38
  // Frame the waterfall in a forward run without letting the far finials
  // reach past the end of a short span.
  const v=Math.min(l-r-2,l*(temple?.753:split?.712:.755))
  const x=temple?(bells?19.75:20.83):19.99
  const near=v-r-1.32,far=v+r+1.34
  // Distant spines, a thin break in the skyline, then nearer fractured faces.
  rock.spire(36,l*.32,8.83,l*.33,-54,lip+10.2+rand()*6,.63,1.1)
  rock.spire(38,l*.75,8.11,l*.28,-53,lip+4.02+rand()*7,.62,.98)
  rock.spire(34,l*.36,4.72,l*.119,-46,lip+15+(peak?6:1),.69,.79)
  for(let side of [-1,1]){
    const z=side<0?near:far
    const high=side<0?lip+7.72:lip+5.84
    rock.spire(27.83,z,6.73,4.77,-55,high-2.6,.78,1)
    rock.spire(28.93,z+side*2.57,4.94,3.15,-49,high+rand()*6,.71,1.34)
    const setback=side>0?5.77:temple?6.91:2.84
    rock.spire(x+setback,z,4.08,3.54,-49,lip+.46,.83,0)
    for(let j=0;j<5;j++){
      const dx=rand()*1.38+1.76
      const z0=z+side*(rand()*4.51-.33)
      const lower=rand()*15.89-1.18
      rock.spire(x+setback-dx+.51*rand(),z0,1.19+rand()*.75,.99+rand()*.89,-46,lip-lower,.88,1.08)
    }
    rock.crown(x+setback-2.96,lip+.46,z+side*1.36,1.16)
    if(side<0&&!temple)rock.pine(x+setback-.6,lip-.15,z-4.27,3.57,.8)
  }
  const width=temple?3.04:peak?5.89:s.gorge===1?5.24:5.65
  shelvingFalls(water,rock,x,lip,v,width,temple?-11.8:peak?-10.94:-10.3,rand,temple,split,peak)
  // Architectural weights are asymmetric. On the upper route the larger
  // pagoda is near the viewer, above two slim ribbons of falling water.
  if(temple){
    moonBridge(b,x-1.19,lip+.67,v,r,false)
    const towerX=20.54,towerV=near-3.11
    rock.spire(towerX+2.34,towerV,4.46,4.64,-51,-2.1,.9,.88,false)
    terrace(b,rock,towerX,-1.89,towerV,bells?5.48:6.12,6.88,peak?3:2,1,bells?'bell':'banners')
    terrace(b,rock,x+.84,lip+.61,far,4.2,3.72,peak?1:2)
    const low=l-1.48,base=peak?-11.36:bells?-8.02:-8.86
    rock.spire(21.63,low,4.52,3.74,-46,base-.13,.89,.8,false)
    terrace(b,rock,19.04,base,low,4.49,4.36,2,0,peak?'bell':null)
    garland(b,[17.69,-.19,towerV+2.94],[16.42,base+3.15,low-1.67],10,1.66,.169,{far:true})
  }else{
    moonBridge(b,x-1.17,lip+.88,v,r,s.gorge===1)
    // Land the bridge posts on the balconies, clear of the paper screens.
    terrace(b,rock,x+.08,lip+.84,near-1.51,4.71,5.08,peak?2:1,1)
    terrace(b,rock,x+1.82,lip+.84,far-.10,4.3,4.19,1)
    const base=peak?-3.64:-5.27
    rock.spire(20.03,l-2.14,3.61,4.34,-56,base-.17,.91,.73,false)
    terrace(b,rock,18.85,base,l-2.14,4.42,5.11,2,1,peak?'bell':split?'banners':null)
    garland(b,[18.66,lip+2.81,near+1.4],[17.05,base+3.61,l-4.87],11,2.61,.153,{far:true})
  }
  const y=temple?lip+5.81:lip+3.66
  rock.spire(25.72,5.43,5.37,6.12,-53,y-.26,.84,1.3,false)
  terrace(b,rock,25.26,y,5.37,4.31,4.46,peak?1:2)
  rock.spire(21.82,4.74,3.16,3.24,-56,y-6.68,.77,1.6)
  rock.pine(21.11,y-7.04,5.06,4.76)
  for(let j=0;j<5;j++){
    rock.spire(19.85+rand()*4,1.59+rand()*6,2.18+rand(),1.26+rand()*1.76,-49,-5-rand()*14,.78,1)
  }
  water.plume(19.76,-21.62,l*.37,8.9,16,.53)
  if(!temple)rock.spire(x+3.1,near-4.26,2.96,1.91,-42,lip-.24,.83,0)
  if(s.gorge===1&&!peak){
    rock.ledge(17.11,-6.97,l-4.95,1.29,2.72)
    rock.pine(16.97,-6.92,l-5.13,2.78,.85,true)
  }else if(bells){
    rock.ledge(19.24,.62,6.12,1.56,2.31)
    rock.pine(19.24,.63,6.09,3.62,.89,true)
  }
  rock.finishGround(v,width,lip)
  group.add(b.finish('Cloud walk'))
  water.finishWater()
  group.scale.x=s.gorge%2?-1:1
  return group
}
