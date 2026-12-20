import {clamp,mix,curve,PI,TAU,seed,ridge} from './route.js'
import {Batch,shade,colMix,rgb,blend,add,sub,mul,len} from './batch.js'

export const VERMILION=0x912e1b, RUST=0x6a2417, BLOOD=0x601814, BLACK=0x261617, DARK=0x361b16,
  ROSE=0x9b4325, CEDAR=0x683927, GOLD=0xe3a652, BRONZE=0x916029, SUN=0xffcd72, JADE=0x08735a, OXIDE=0x014839
export const colors=[0xfa5216,0xff340c,0xff913b,0xffbc64]
const xyz=(p,q)=>[p[0]+q[0],p[1]+q[1],p[2]+q[2]]
export function lantern(b,x,y,v,r=.245,option={}){
  const {paper=false,far=false,naked=false,tall=false}=option
  const l=r*(tall?1.32:.89)
  const c=paper?[0x722407,0xe2560f,0xff9b27,0xffd678,0xffef9a]:[0x5a0302,0xbd1107,0xfc1905,0xff430c,0xff721a]
  if(far){
    b.lathe('light',c[3],x,y,v,[[-l,r*.5,c[1]],[0,r,c[3]],[l,r*.5,c[1]]],6)
    b.glow(x,y,v,r*9,c[3],.91)
    return
  }
  b.lathe('light',c[3],x,y,v,[[-l,r*.45,c[0]],[-l*.87,r*.68,c[1]],[-l*.56,r*.9,c[2]],[0,r,c[4]],[l*.45,r*.93,c[3]],[l*.84,r*.7,c[1]],[l,r*.44,c[0]]],24,1,.025)
  for(let sign of [-1,1]){
    b.lathe('metal',BRONZE,x,y+sign*l,v,[[-.139*r,r*.36],[0,r*.49],[.108*r,r*.44]],10)
  }
  b.rod('wood',DARK,[x,y+l,v],[x,y+l+r*.94,v],r*.037,4,r*.037,false)
  if(!naked){
    b.rod('metal',GOLD,[x,y-l,v],[x,y-l-r*.37,v],r*.05,5,r*.05,false)
    b.lathe('silk',VERMILION,x,y-l-r*.37,v,[[-.84*r,r*.105,0x7f1309],[-.57*r,r*.082,0xf72909],[0,r*.078,0xffbb41],[.06*r,r*.05]],8)
  }
  b.glow(x,y,v,r*10.7,paper?0xff8223:0xff3012,paper?.81:.89)
  b.light(x,y,v,r*13.2,paper?2.8:2)
}
export function garland(b,p,q,n=6,dip=1,r=.19,opts={}){
  const pts=[]
  for(let i=0;i<=n+1;i++){
    const t=i/(n+1)
    const [x,y,v]=blend(p,q,t)
    pts.push([x,y-dip*4*t*(1-t),v])
    if(i&&i<=n)lantern(b,x,pts[i][1]-r*1.76,v,r,opts)
  }
  b.cable('dark',0x331f18,pts,Math.max(.014,r*.068),4)
}
export function string(b,x,y,v,count=6,r=.16,far=false){
  const span=r*2.55
  b.rod('wood',0x4d200f,[x,y+r*2,v],[x,y-span*(count-1)-r*1.7,v],r*.052,4)
  for(let i=0;i<count;i++)lantern(b,x,y-i*span,v,r,{far,naked:i<count-1})
}
export function column(b,x,y,v,h=4,r=.17,c=RUST,detail=1){
  b.rod('wood',c,[x,y,v],[x,y+h,v],r*1.08,detail?10:6,r*.9,false)
  if(!detail)return
  b.lathe('stone',0x686260,x,y,v,[[0,1.44*r],[r*.86,r*1.44],[r,r*1.62],[r*1.34,r*1.27],[r*1.72,r*1.32]],8)
  for(const level of [y+r*1.89,y+h-r*.83])b.lathe('metal',BRONZE,x,level,v,[[-.25*r,r*1.09],[0,r*1.16],[r*.28,r*1.09]],10)
  b.box('wood',BLOOD,x,y+h,v,r*3.1,r*1.4,r*3.1)
  b.box('metal',GOLD,x,y+h-r*.63,v,r*3.27,.03,r*3.27)
}
export function windowBay(b,x,y,v,w,h,sign=1,detail=1,on=true){
  const c=on?colMix(0xeb6726,0xffb43f,b.random()):0x222a35,col=on?DARK:BLACK
  const l=y-h/2,t=y+h/2,z=v-w/2,u=x+sign*.109
  // Cut through the surround and fit the paper inside timber channels.
  // A solid box behind a single glowing quad left a gap of only 3 mm.
  for(const side of [-1,1])
    b.box('wood',BLOOD,x+.039*sign,y+side*(h*.5+.0625),v,.18,.125,w+.14)
  const tint=(v1,y1)=>shade(c,mix(mix(.53,.72,(v1-z)/w),mix(.91,1.28,(v1-z)/w),(y1-l)/h))
  function paper(a,d,lo,hi){
    b.quad('light',[tint(a,lo),tint(d,lo),tint(d,hi),tint(a,hi)],
      [u,lo,a],[u,lo,d],[u,hi,d],[u,hi,a])
  }
  for(let j=0;j<=4;j++){
    const mid=j>0&&j<4,center=z+w*j*.25
    b.box('wood',col,x+.074*sign,y,center,.236,h,mid?.045:.115)
    if(j===4)break
    const a=center+(mid?.0225:.0575),d=center+w*.25-(j===3?.0575:.0225)
    if(!detail){paper(a,d,l,t);continue}
    const span=h*.28,m=(a+d)/2
    paper(a,d,y-span+.021,y+span-.021)
    for(const side of [-1,1]){
      const low=side<0?l:y+span+.021,high=side<0?y-span-.021:t
      b.box('dark',DARK,x+.111*sign,(low+high)*.5,m,.108,high-low,.021)
      paper(a,m-.0105,low,high)
      paper(m+.0105,d,low,high)
      b.box('wood',col,x+.153*sign,y+side*span,m,.124,.042,d-a)
    }
  }
  if(detail)for(const side of [-1,1])
    b.box('metal',BRONZE,u+.084*sign,y+side*(h*.5+.045),v,.142,.039,w+.08)
  if(on){
    b.glow(u+.095*sign,y,v,Math.max(h*2.6,w*1.57),0xff561a,.35)
    b.light(u+sign*.19,y,v,w*1.56,.94)
  }
}
export function rail(b,x,y,v,length,h=1.04,quality=1,c=RUST){
  const count=Math.max(1,Math.round(length/2.14))
  for(let j=0;j<=count;j++){
    let z=v+length*j/count
    b.box('wood',c,x,y+h*.52,z,.145,h*1.08,.145)
    b.box('metal',BRONZE,x,y+h*1.085,z,.18,.12,.18)
    if(quality){
      b.lathe('metal',GOLD,x,y+h*1.14,z,[[0,.1],[.066,.106],[.126,.06],[.178,.009]],6)
      if(j>0){
        for(let k=1;k<5;k++){
          let at=z-length/count*k/5
          b.box('wood',c,x,y+h*.45,at,.056,h*.57,.048)
          if(k%2===1)b.box('metal',BRONZE,x,y+h*.56,at,.066,.073,.065)
        }
      }
    }
  }
  for(let top of [.18,.72,1]){
    b.box('wood',c,x,y+h*top,v+length*.5,top===1?.137:.076,top===1?.097:.058,length)
  }
  if(quality)b.box('metal',BRONZE,x,y+h+.056,v+length*.5,.128,.021,length)
}
export function plank(b,x,y,v,w,h,l,c,axial=true){
  const l0=x-w/2,l1=x+w/2,n=v-l/2,f=v+l/2,a=.011
  const top=[[l0+a,y,n+a],[l1-a,y,n+a],[l1-a,y,f-a],[l0+a,y,f-a]]
  if(axial)top.push(top.shift())
  b.quad('wood',c,...top)
  b.box('dark',shade(c,.42),x,y-h/2-a,v,w,h,l)
}
export function cloth(b,p,q,r,s,dip=.36,c=0xce3320,n=9,m=7,wind=.12){
  const grid=[]
  for(let i=0;i<=n;i++){
    const a=i/n,row=[]
    for(let j=0;j<=m;j++){
      const t=j/m
      const q0=blend(blend(p,q,a),blend(s,r,a),t)
      const f=Math.sin(PI*a),g=Math.sin(PI*t)
      const bow=.59*f+.59*g+.047*Math.sin(PI*t*6)*f
      q0[1]-=dip*bow
      const pleat=Math.sin(PI*8*t)*.021+Math.sin(PI*13*a)*g*.027
      q0[1]+=pleat
      row.push([q0,wind*(.83*f+.54*g),shade(c,(.91+.14*Math.sin(PI*7*a)+.09*Math.sin(PI*8*t))*(.86+.18*bow))])
    }
    grid.push(row)
  }
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    let corners=[grid[i][j],grid[i+1][j],grid[i+1][j+1],grid[i][j+1]]
    b.quad('silk',corners.map(a=>a[2]),...corners.map(a=>a[0]),[1/n,1/m,i/n,j/m],corners.map(a=>a[1]))
  }
  // Double turned seams read as thinner, lighter fabric along each hem.
  for(let row of [grid[0],grid[n]]){
    for(let j=0;j<m;j++){
      const [a,w]=row[j],[e,v]=row[j+1]
      b.quad('silk',colMix(c,GOLD,.21),a,e,add(e,[0,-.047,0]),add(a,[0,-.047,0]),null,[w,v,v,w])
    }
  }
}
export function stoneFloor(b,width,L,color=0x726660,size=1.35){
  b.box('dark',0x221e22,0,-.22,L/2,width,.39,L)
  let n=Math.ceil(width/size),m=Math.ceil(L/(size*.77)),w=width/n,d=L/m
  for(let j=0;j<m;j++)for(let k=0;k<n;k++){
    let x=-width*.5+w*k,z=j*d
    let c=shade(color,.68+.57*b.random())
    b.quad('stone',c,[x+.009,0,z+.009],[x+w-.009,0,z+.009],[x+w-.009,0,z+d-.009],[x+.009,0,z+d-.009])
    b.quad('stone',shade(c,1.45),[x+.009,0,z+.009],[x+w-.009,0,z+.009],[x+w-.009,-.006,z],[x+.009,-.006,z])
  }
}
