import {Vector3,Quaternion,Matrix4} from 'three'
import {clamp,curve,mix,angleDelta} from './route.js'

// The drag begins a quarter of a frame after the bracer hit. Both palms
// follow one rigid shaft. Keep the centre of the hammer on the sweep
// traced in the duet's own coordinate frame, independent of the camera.
const v=()=>new Vector3(),q=()=>new Quaternion()
const y=new Vector3(0,1,0),x=v(),z=v(),axis=v(),frame=new Matrix4()
const h=v(),p=v(),d=v(),shift=v(),n=v(),pole=v(),t=v()
const sw=q(),aim=q(),to=q(),inv=q(),turn=q(),fore=q(),wrist=q(),change=q(),stage=q(),bone=q()

// Frame at 24 Hz, progress along the stage and depth toward the audience
// in metres, downward pitch, yaw, rear and front hand rolls in radians.
const track=[
  [62,.74,.854,.534,.331,.3,.868],
  [65,.841,.741,.535,.239,.242,.815],
  [68,.815,.71,.544,.228,.212,.796],
  [71,.803,.696,.556,.215,.17,.787],
  [73,.79,.668,.548,.205,.18,.786],
  [75,.749,.464,.514,.054,.237,.787],
  [77,.709,.082,.467,-.202,.284,.794],
  [79.4,.68,-.285,.444,-.446,.326,.809],
  [82,.656,-.153,.43,-.36,.392,.842],
  [85,.64,-.038,.41,-.281,.47,.89],
  [88,.642,.039,.306,-.192,.574,.94],
  [90,.655,.071,.281,-.153,.584,.96],
  [92,.674,.06,.288,-.145,.59,1.085],
  [94,.677,.047,.27,-.14,.58,1.129],
  [96,.64,.034,.218,-.137,.62,1.14],
  [98,.586,.012,.193,-.134,.624,1.017],
  [100,.537,-.024,.211,-.027,.641,.968],
  [102,.604,-.105,.191,.062,.66,1],
  [104,.711,-.278,.154,.017,.71,.966],
  [106,.908,-.398,.185,-.012,.74,.94],
  [108,1.256,-.52,.263,-.131,.75,.98],
  [110,1.726,-.384,.374,-.052,.74,1.08],
  [111.5,1.977,-.16,.354,.164,.73,1.16],
  [113,2.068,.254,.278,.586,.7,1.16],
  [114,2.056,.494,.275,.79,.67,1.11],
  [115.4,2.021,.784,.246,1.005,.65,1.06],
  [119,2.2,.99,-.21,1.16,.58,.92]
]

// Follow-through after the helmet strike. The wrist and elbow hint are
// offsets from the courier's shoulder. The last triplet aims the blade.
const draw=[
  [85,.07,.455,-.099,.081,.24,-.085,-.57,.33,-.75],
  [87,.06,.388,-.161,.096,.22,-.058,-.696,.632,-.34],
  [89,.08,.302,-.242,.062,.221,-.073,-.711,.69,-.077],
  [91,.07,.176,-.28,.082,.151,-.12,-.774,.619,-.036],
  [94,.042,.066,-.386,.127,.052,-.195,-.841,.551,-.094],
  [96,.056,.048,-.374,.132,.042,-.186,-.82,.561,-.109],
  [99,.09,.035,-.318,.149,.071,-.162,-.785,.635,-.038],
  [102,.045,-.011,-.294,.154,.081,-.16,-.612,.741,-.211],
  [105,-.008,-.055,-.257,.162,.031,-.2,-.31,.731,-.59],
  [109,-.037,-.06,-.396,.11,.012,-.24,-.36,.709,-.63]
]
function sample(f,row,track){
  let m=0
  while(m<track.length-2&&track[m+1][0]<f)m++
  const A=track[Math.max(0,m-1)],B=track[m],C=track[m+1],D=track[Math.min(m+2,track.length-1)]
  const span=C[0]-B[0],u=clamp((f-B[0])/span),k=1-u
  for(let i=1;i<B.length;i++){
    const m0=span*(C[i]-A[i])/(C[0]-A[0]),m1=span*(D[i]-B[i])/(D[0]-B[0])
    row[i]=mix(B[i],C[i],curve(u))+u*k*(k*m0-u*m1)
  }
}

// The end plate, narrow rim, rolled lip and wider bronze ring project
// differently as the heavy head rolls onto the paving. Both GLBs have
// this same silhouette around local Y 1.095, with the barrel along Z.
const ridges=[[.331,0],[.32376,.10455],[.318,.134],[.307,.16]]
function ridge(vertical,radial){
  let best=ridges[0],height=best[0]*vertical
  for(let i=1;i<ridges.length;i++){
    const row=ridges[i],drop=row[0]*vertical+row[1]*radial
    if(drop>height){best=row;height=drop}
  }
  return best
}
export function maulContact(matrix,out){
  const e=matrix.elements,radial=Math.hypot(e[1],e[5])
  const [end,rim]=ridge(Math.abs(e[9]),radial)
  const r=rim/Math.max(.0001,radial)
  return out.set(-r*e[1],1.095-r*e[5],e[9]>0?-end:end).applyMatrix4(matrix)
}

function chain(actor,side){
  const upper=actor.bone(side+'UpperArm'),lower=actor.bone(side+'Forearm'),hand=actor.bone(side+'Hand')
  return {upper,lower,hand,grip:actor.bone(side+'Grip'),middle:actor.bone(side+'Middle1'),side,
    a:v(),b:v(),c:v(),g:v(),goal:v(),orient:q(),pivot:v()}
}
function read(c){
  c.upper.getWorldPosition(c.a)
  c.lower.getWorldPosition(c.b)
  c.hand.getWorldPosition(c.c)
  c.grip.getWorldPosition(c.g)
  c.len=c.b.distanceTo(c.a);c.arm=c.c.distanceTo(c.b)
  c.radius=c.len+c.arm-.001
}
function handle(c,seat,rotation,weight){
  read(c)
  const offset=d.subVectors(c.c,c.g).applyQuaternion(inv)
  const roll=angleDelta(c.side==='R'?rotation:Math.PI-rotation,Math.atan2(offset.z,offset.x))*weight
  change.copy(aim).multiply(turn.setFromAxisAngle(y,roll)).multiply(inv)
  c.orient.copy(change).multiply(c.hand.getWorldQuaternion(wrist))
  c.goal.subVectors(c.c,c.g).applyQuaternion(change).add(h).addScaledVector(axis,seat)
}
// When a hand nears full extension translate the shared target, keeping
// both limbs at their measured lengths. Preserve the contact height while
// the head is on the ground.
function limit(c,level){
  d.subVectors(c.goal,c.a).add(shift)
  const radius=c.radius
  if(d.lengthSq()<=radius*radius)return
  if(level&&Math.abs(d.y)<radius-.023){
    const reach=Math.sqrt(radius*radius-d.y*d.y)
    d.y=0;d.multiplyScalar(reach/d.length()-1)
  }else d.multiplyScalar(radius/d.length()-1)
  shift.add(d)
}
// Solve the two rigid links around the transported elbow bend. Keep the
// original hand roll for the keeper. The courier follows her knuckles out
// of the overhead cut, then turns the edge without flipping the wrist.
function place(c,blend,guide=false,lowerElbow=0){
  const {upper,lower,hand,goal,a,b,c:end,len,arm}=c
  goal.add(shift)
  n.subVectors(goal,a).normalize()
  const distance=clamp(goal.distanceTo(a),Math.abs(len-arm)+.001,c.radius)
  const along=(len*len-arm*arm+distance*distance)/(2*distance)
  const depth=Math.sqrt(Math.max(0,len*len-along*along))
  d.subVectors(end,a).normalize()
  pole.subVectors(b,a).addScaledVector(d,-pole.dot(d))
  pole.applyQuaternion(turn.setFromUnitVectors(d,n)).normalize()
  t.set(c.side==='R'?-1:1,-.18,.16)
  if(lowerElbow)t.lerp(d.set(.51,-.82,.1),lowerElbow)
  t.applyQuaternion(stage)
  if(guide)t.copy(c.pivot)
  t.addScaledVector(n,-t.dot(n)).normalize()
  pole.lerp(t,blend).normalize()
  p.copy(a).addScaledVector(n,along).addScaledVector(pole,depth)
  if(guide){
    const line=t.subVectors(goal,p).normalize()
    line.addScaledVector(axis,-axis.dot(line)).normalize()
    hand.getWorldQuaternion(wrist)
    d.copy(y).applyQuaternion(c.actorQ)
    turn.setFromUnitVectors(d,axis)
    d.subVectors(c.middle.getWorldPosition(bonePoint),end).applyQuaternion(turn)
    d.addScaledVector(axis,-axis.dot(d)).normalize()
    let spin=Math.atan2(vcross.crossVectors(d,line).dot(axis),d.dot(line))
    // The palm crosses 180 degrees. Keep its positive turn through that
    // half turn instead of switching to the opposite quaternion branch.
    if(c.frame<89.55)spin=mix(3.46,spin<0?spin+Math.PI*2:spin,curve((c.frame-88.45)/1.1))
    change.identity().slerp(turn,blend)
    d.copy(y).applyQuaternion(c.actorQ).applyQuaternion(change)
    c.orient.setFromAxisAngle(d,spin*blend).multiply(change).multiply(wrist)
  }
  turn.setFromUnitVectors(d.subVectors(b,a).normalize(),t.subVectors(p,a).normalize()).multiply(upper.getWorldQuaternion(wrist))
  fore.setFromUnitVectors(d.subVectors(end,b).normalize(),t.subVectors(goal,p).normalize()).multiply(lower.getWorldQuaternion(wrist))
  upper.quaternion.copy(upper.parent.getWorldQuaternion(wrist).invert()).multiply(turn)
  lower.quaternion.copy(turn).invert().multiply(fore)
  hand.quaternion.copy(fore).invert().multiply(c.orient)
  upper.updateWorldMatrix(false,true)
}
const bonePoint=v(),vcross=v()
// After the helmet strike Iron folds over the shaft. These small turns
// are in the fighters' shared frame, including in a mirrored camera view.
const stoop=[.055,-.092,-.097],lookUp=[-.035,.101,.127],freeArm=[.205,.15,0]
function settle(b,angles,weight){
  turn.identity()
  for(let i=0;i<3;i++){
    d.set(i===0?1:0,i===1?1:0,i===2?1:0).applyQuaternion(stage)
    turn.premultiply(change.setFromAxisAngle(d,angles[i]*weight))
  }
  b.getWorldQuaternion(sw).premultiply(turn)
  b.quaternion.copy(b.parent.getWorldQuaternion(wrist)).invert().multiply(sw)
  b.updateWorldMatrix(false,true)
}

export class IronPose{
  constructor(actor){
    this.actor=actor
    this.R=chain(actor,'R')
    this.L=chain(actor,'L')
    const bones=[this.R.upper,this.R.lower,this.R.hand,this.L.upper,this.L.lower,this.L.hand,actor.bone('Sword')]
    if(actor.keeper)bones.push(actor.bone('Spine'),actor.bone('Head'))
    this.saved=bones.map(b=>({b,q:q()}))
    this.prevFrame=0
    if(actor.keeper)this.trunk=actor.flow.joints
      .filter(j=>j.b.name==='Spine'||j.b.name==='Head').map(j=>({j,last:q()}))
    this.row=[]
  }
  restore(){
    if(this.dirty)for(const c of this.saved)c.b.quaternion.copy(c.q)
    this.dirty=false
  }
  apply(g){
    const f=this.actor.phase*120
    const take=g?.pair
    if(!take?.origin||take.pose!=='SilkIron'||f<=58.25||f>=119)return
    if(!this.actor.keeper&&(f<=85.1||f>=109))return
    for(const c of this.saved)c.q.copy(c.b.quaternion)
    this.dirty=true
    stage.setFromAxisAngle(y,-take.face)
    const follow=curve((f-87.55)/4.88)*(1-curve((f-95.5)/5.5))
    if(!this.actor.keeper){
      if(follow)settle(this.L.upper,freeArm,follow)
      this.sword(f,follow)
      return
    }
    if(follow){
      settle(this.actor.bone('Spine'),stoop,follow)
      settle(this.actor.bone('Head'),lookUp,follow)
      // A dodge can end the exchange while Iron is still leaning into
      // the maul. Carry the visible trunk into guard with the solved arms.
      const dt=(f-this.prevFrame)/24
      for(const {j,last} of this.trunk){
        if(dt>1e-6&&dt<.1){
          change.copy(last).invert().premultiply(j.b.quaternion)
          j.velocity.set(change.x,change.y,change.z).multiplyScalar((change.w<0?-2:2)/dt).clampLength(0,5.8)
        }
        j.last.copy(j.b.quaternion)
        last.copy(j.last)
      }
    }
    this.prevFrame=follow?f:0
    const obj=this.actor.sword,slot=this.actor.bone('Sword'),seat=this.actor.hands.pole
    const scale=this.actor.root.scale.x
    const blend=curve((f-58.25)/5.65)*(1-curve((f-113.7)/5.3))
    sample(f,this.row,track)
    // The lower hand bears the weight just above the knee. Roll the
    // bronze lip on the paving as the handle settles behind the courier.
    this.row[1]-=.049*follow
    this.row[2]-=.007*follow
    this.row[3]-=.073*follow
    this.row[4]+=.027*follow
    this.row[5]+=.041*follow
    this.row[6]+=.143*follow
    const [,advance,near,pitch,yaw,r,l]=this.row
    const rx=Math.cos(yaw),rz=Math.sin(yaw),up=Math.cos(pitch),dip=Math.sin(pitch)
    x.set(-rx,0,rz);axis.set(rz*up,-dip,rx*up);z.set(rz*dip,up,rx*dip)
    to.setFromRotationMatrix(frame.makeBasis(x,axis,z)).premultiply(stage)
    obj.getWorldQuaternion(sw);inv.copy(sw).invert()
    aim.copy(sw).slerp(to,blend)
    axis.copy(y).applyQuaternion(aim)
    z.set(0,0,1).applyQuaternion(aim)
    const vertical=Math.abs(z.y),radial=Math.sqrt(Math.max(0,1-z.y*z.y))
    const [end,rim]=ridge(vertical,radial)
    // The fine inlay stands up to 3.2 mm proud of the flagstones.
    const floor=(end*vertical+rim*radial)*scale+.0043
    const lift=.65*curve((f-109.5)/9.5)
    p.set(near,floor+lift,-advance).applyQuaternion(stage).add(take.origin)
    h.set(0,1.095,0).applyMatrix4(obj.matrixWorld).lerp(p,blend)
    h.y=Math.max(h.y,take.origin.y+floor)
    bone.copy(aim).multiply(inv).multiply(slot.getWorldQuaternion(wrist))
    handle(this.R,(seat.rear-1.095)*scale,r,blend)
    handle(this.L,(seat.front-1.095)*scale,l,blend)
    shift.set(0,0,0)
    for(let j=0;j<6;j++){
      limit(this.R,f>=63&&f<107)
      limit(this.L,f>=63&&f<107)
    }
    place(this.R,blend*.9)
    place(this.L,blend*.84,false,follow)
    slot.quaternion.copy(this.R.orient).invert().multiply(bone)
    slot.updateWorldMatrix(false,true)
  }
  // IronSweep winds up across the courier. Lift the barrel around the
  // forward palm and put the short end in the path of the crossing cut.
  // This solve is completely out by .378, before first damage at .467.
  guard(g){
    const k=g.keeper,actor=this.actor,f=actor.phase,act=g.act
    const sweep=actor.name==='IronSweep'
    if(sweep&&f>=.378)return
    let lift=sweep?curve((f-.036)/.116)*(1-curve((f-.23)/.139)):0
    let catchLow=0,catchHigh=0,hold=0
    if(act?.pose==='Cross'&&(k.state==='seek'||k.state==='aim'&&f<.378)){
      const a=act.age/act.dur
      const dx=g.p.x-k.x,dz=g.p.z-k.z,distance=Math.hypot(dx,dz)
      const facing=(dx*Math.sin(k.face)-dz*Math.cos(k.face))/Math.max(.01,distance)
      const close=(1-curve((distance-1.83)/.46))*curve((facing-.44)/.43)
      catchLow=curve((a-.077)/.155)*(1-curve((a-.274)/.18))*close*(k.state==='aim'?1-curve((f-.073)/.117):1)
      if(a<.234)hold=curve((close-.56)/.43)*(k.state==='aim'?1-curve((f-.073)/.117):1)
      lift*=1-catchLow
      // Cross reaches the upper guard at .62. If the sweep is early or
      // late, lead the front palm towards the measured high seat. Keep
      // its release on the hammer clock even if the courier steps away.
      if(sweep&&a<.69){
        this.wind=k.attack
        this.highAt=f+(.62-a)*act.dur/k.attack.duration
        this.response=close*curve((Math.abs(this.highAt-.179)-.001)/.008)
      }
    }
    if(sweep&&this.wind&&this.wind===k.attack){
      const offset=f-this.highAt
      catchHigh=curve((offset+.113)/.107)*(1-curve(offset/.145))*this.response*curve((f-.085)/.077)*(1-curve((f-.248)/.13))
    }
    if(!(lift>0||catchLow>0||catchHigh>0))return
    for(const ch of this.saved)ch.q.copy(ch.b.quaternion)
    this.dirty=true
    const obj=actor.sword,scale=actor.root.scale.x,seat=actor.hands.pole
    stage.setFromAxisAngle(y,-k.face)
    obj.getWorldQuaternion(sw);inv.copy(sw).invert()
    h.set(0,seat.front,0).applyMatrix4(obj.matrixWorld)
    aim.copy(sw)
    if(catchLow>0){
      // Preserve the opening grip through a transition from standing
      // to circling. The incoming walk already carries the previous
      // solved pose, so using it again would double the initial drop.
      if(hold>0){
        if(this.catchToken!==act){
          this.catchToken=act
          this.lowGrip??=v()
          this.lowSpin??=q()
          this.lowGrip.copy(h)
          this.lowSpin.copy(sw)
        }
        h.lerp(this.lowGrip,hold)
        aim.slerp(this.lowSpin,hold)
      }
      to.set(-.55399,.319416,.428441,.638362).normalize().premultiply(stage)
      aim.slerp(to,catchLow)
      h.lerp(d.set(-.07515,1.16406,-.55643).applyQuaternion(stage).add(actor.root.position),catchLow)
    }
    if(lift>0){
      axis.set(1,0,0).applyQuaternion(stage)
      turn.setFromAxisAngle(axis,.386*lift)
      aim.premultiply(turn)
      h.add(d.set(-.0065*lift,.035*lift,-.0025*lift).applyQuaternion(stage))
    }
    if(catchHigh>0){
      to.set(-.3967,.37352,-.0724,.83539).normalize().premultiply(stage)
      aim.slerp(to,catchHigh)
      h.lerp(d.set(.3246,1.39525,-.67201).applyQuaternion(stage).add(actor.root.position),catchHigh)
    }
    axis.copy(y).applyQuaternion(aim)
    handle(this.R,(seat.rear-seat.front)*scale,0,0)
    handle(this.L,0,0,0)
    shift.set(0,0,0)
    for(let j=0;j<5;j++){limit(this.R,false);limit(this.L,false)}
    place(this.R,0)
    place(this.L,0)
  }
  sword(f,follow){
    const c=this.R;read(c)
    const blend=curve((f-85.15)/4.4)*(1-curve((f-103)/6))
    sample(f,this.row,draw)
    // Clear the near sleeve with the cup while the point faces the visor.
    c.goal.fromArray(this.row,1).addScaledVector(d.set(.068,.024,.082),follow)
      .applyQuaternion(stage).add(c.a).lerp(c.c,1-blend)
    c.pivot.fromArray(this.row,4).lerp(d.set(.20,.102,.038),follow).applyQuaternion(stage)
    axis.fromArray(this.row,7).addScaledVector(d.set(.027,-.107,-.029),follow)
      .applyQuaternion(stage).normalize()
    c.frame=f
    c.actorQ=this.actor.sword.getWorldQuaternion(sw)
    shift.set(0,0,0)
    place(c,blend,true)
  }
}
