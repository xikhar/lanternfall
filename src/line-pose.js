import {Quaternion,Vector3} from 'three'
import {clamp,curve} from './route.js'
import {openingPose} from './line-jump.js'

const q=new Quaternion(),point=new Vector3()
const parent=new Quaternion(),hinge=new Quaternion(),right=new Vector3(1,0,0)
const degrees=Math.PI/180
const up=new Vector3(0,1,0)
function turn(bone,radians){rotate(bone,up,radians)}
function basis(joint){
  parent.identity()
  for(let n=joint.parent;n?.isBone;n=n.parent)parent.premultiply(n.quaternion)
}
function pitch(bone,radians){rotate(bone,right,radians)}
function rotate(bone,axis,radians){
  basis(bone)
  hinge.setFromAxisAngle(axis,radians).multiply(parent)
  bone.quaternion.premultiply(parent.invert().multiply(hinge))
}
// The relay needs a first hand on the next ring, while a free landing
// uses both arms for balance. Follow each elbow and wrist relative to
// travel instead of rotating the rig root or changing the trajectory.
const guide=new Vector3()
function balance(bone,child,az,el,w){
  basis(bone)
  point.copy(child.position).applyQuaternion(bone.quaternion).normalize()
  const a=az*degrees,e=el*degrees
  guide.set(Math.cos(e)*Math.sin(a),Math.sin(e),-Math.cos(e)*Math.cos(a))
    .applyQuaternion(parent.invert())
  hinge.setFromUnitVectors(point,guide)
  bone.quaternion.premultiply(q.identity().slerp(hinge,w))
}
function direct(bone,child,degs,gain){
  basis(bone)
  point.copy(child.position).applyQuaternion(bone.quaternion).applyQuaternion(parent)
  const current=Math.atan2(-point.z,-point.y)
  const gap=degs*degrees-current
  pitch(bone,Math.atan2(Math.sin(gap),Math.cos(gap))*gain)
}
const wave=(t,a,b,c,d)=>curve((t-a)/(b-a))*(1-curve((t-c)/(d-c)))
// Camera-space length of ankle separation / projected trunk from the
// release film at f71, 80, 83, 86, 89, 92, 95, 98, 101 and 107. Collapse
// the overlap at f74–77. Those samples swapped the two tracked ankles.
// Ankle spread drives an articulated thigh and shin, never a scale.
const marks=[71,80,83,86,89,92,95,98,101,107]
const open=[.70,2.43,2.46,2.39,2.01,1.18,.58,.46,.51,.82]
function stretch(frame){
  let i=1
  while(i<marks.length-1&&marks[i]<frame)i++
  const u=clamp((frame-marks[i-1])/(marks[i]-marks[i-1]))
  const a=open[i-1],b=open[i],v=1-u
  const inSlope=i===1?0:(b-open[i-2])*(marks[i]-marks[i-1])/(marks[i]-marks[i-2])
  const outSlope=i===marks.length-1?0:(open[i+1]-a)*(marks[i]-marks[i-1])/(marks[i+1]-marks[i-1])
  const span=a+(b-a)*curve(u)+u*v*(inSlope*v-outSlope*u)
  return clamp((span-.5)/1.96)
}
function openStride(actor,f,m){
  // Frame 65 is the release, 90 the suspended stride, 113 first contact.
  // A low drop or a directed dodge needs its own, shorter movement.
  const air=f.apex
  if(air<.28||!m?.silk)return
  const frame=m.fall?90+23*m.t:65+25*clamp(f.age/air)
  const drive=curve((air*(f.rate||1)-.28)/.58)
  const visible=wave(frame,67,78,100,111)*drive
  if(visible<=0)return
  const sweep=wave(frame,78,85.5,90,102)*0.94
  const spread=stretch(frame),gather=wave(frame,86,96,99,111)
  // In the full stride (frames 78–86), shoulder and ankle keep
  // rotating even though the distance between the feet plateaus.
  const roll=(curve((frame-71.5)/11)-.53)*wave(frame,71,77,84,93)
  const peak=wave(frame,68,76.5,77.3,89)
  const close=wave(frame,80,89,89.1,95)
  const shoulder=wave(frame,77,94,101,110)*.89
  const side=f.lead?-1:1
  const lead=f.lead?'L':'R',back=f.lead?'R':'L'
  const bone=name=>actor.bone(name)
  // The loaded leg follows the marked spread, but in f83–89 it folds
  // behind the knee while the leading foot is already descending.
  direct(bone(lead+'Thigh'),bone(lead+'Shin'),65+12*spread+.6*gather+22*peak-4*close-6*sweep,visible*.86)
  direct(bone(lead+'Shin'),bone(lead+'Foot'),-13+69*spread-10*gather+32*peak-16*close-12*sweep,visible*.87)
  direct(bone(back+'Thigh'),bone(back+'Shin'),19-43*spread+24*gather+9*roll-9*peak+17*close+8*sweep,visible*.94)
  direct(bone(back+'Shin'),bone(back+'Foot'),-61+14*spread-2*gather+5*roll+8*peak-10*wave(frame,78,83,84,91)+10*close-11*sweep,visible*.91)
  pitch(bone(lead+'Foot'),visible*(.088*(1.6*spread-.55)+.11*roll-.148*peak+.39*close+.097*sweep))
  pitch(bone(back+'Foot'),visible*(-.15-.19*roll))
  turn(bone('Spine'),side*visible*shoulder*.28)
  turn(bone('Chest'),side*visible*shoulder*.21)
  turn(bone('Head'),-side*visible*shoulder*.39)
  pitch(bone('Chest'),.139*visible*(1.6*spread-1))
  pitch(bone('Head'),-.066*visible*(1.6*spread-1))
  pitch(bone(back+'UpperArm'),(.31*spread-.32*gather-.47*roll+.31*peak)*visible)
  pitch(bone(back+'Forearm'),(.18*spread+.47*gather)*visible)
  pitch(bone(lead+'UpperArm'),(-.25*spread+.55*gather+.49*roll+.32*close)*visible)
  pitch(bone(lead+'Forearm'),(.13*spread+.34*gather+.32*shoulder)*visible)
  // First the opposite arm leads the boot. Open into the two-sided
  // balance in the drop study by f92, then let the landing keys take over.
  const u=wave(frame,80,92,95,110)*drive
  const leadCurve=wave(frame,69,77,80,91)*drive
  const wing=.814*u
  const elbow=.518*leadCurve
  const extension=curve((frame-82)/13)
  // Let the nearer elbow yield first, then collect the opposite wrist.
  const fold=wave(frame,85,92,95,103)
  balance(bone(back+'UpperArm'),bone(back+'Forearm'),-side*(14+48*extension),13-26*extension,wing+elbow)
  balance(bone(back+'Forearm'),bone(back+'Hand'),-side*(2+24*extension),14-9*extension,wing+elbow)
  balance(bone(lead+'UpperArm'),bone(lead+'Forearm'),side*(132-23*extension),3+4*extension,wing)
  balance(bone(lead+'Forearm'),bone(lead+'Hand'),side*(66-4*extension-11*fold),10+14*extension+11*fold,wing)
}

// Compose the running leap and the rope performance *before* the inertial
// handoff. Both use the fitted courier skeleton, including every finger.
// Contact IK has the last word on a loaded wrist. The pelvis follows the
// projected jump until the cable is in tension, then follows the pendulum.
export class LinePose{
  constructor(actor){
    this.actor=actor
    this.clips=new Map()
    this.used=null
    if(actor.keeper)return
    this.recoil=['Hips','Spine','Chest','Head'].map((name,i)=>{
      const channel=i?actor.bone(name).quaternion:actor.bone(name).position
      return {channel,saved:channel.clone()}
    })
    this.hop=this.recoil.concat(['L','R'].flatMap(side=>
      ['UpperArm','Forearm','Hand'].map(key=>{
        const channel=actor.bone(side+key).quaternion
        return {channel,saved:channel.clone()}
      })))
    for(const name of ['Leap','LeapL','Fall','FallL']){
      const clip=actor.clips.get(name)?.getClip()
      if(!clip)continue
      const tracks=[]
      for(const lane of clip.tracks){
        const [id,type]=lane.name.split('.'),b=actor.bone(id)
        if(!b||type!=='quaternion'&&!(id==='Hips'&&type==='position'))continue
        const translation=type==='position'
        const leg=/Thigh|Shin|Foot|Toe|Hips/.test(id)
        const back=/Chest|Spine/.test(id)
        const head=/Head|Neck/.test(id)
        tracks.push({channel:translation?b.position:b.quaternion,
          saved:translation?new Vector3():new Quaternion(),translation,leg,back,head,
          right:id.startsWith('R'),curve:lane.createInterpolant()})
      }
      this.clips.set(name,{duration:clip.duration,tracks})
    }
  }
  restore(){
    if(!this.used)return
    for(const {saved,channel} of this.used)channel.copy(saved)
    this.used=null
  }
  sample(pose,g){
    const hop=g?.jumpMotion
    if(this.hop&&hop?.pose===pose&&hop.standing){
      // The free hands are late to the crouch. The hips brake the landing,
      // then the rib cage follows, then the wrists and the head recover.
      const t=(pose==='HopLoad'?-1:pose==='Hop'?0:pose==='HopFall'?1:2)+hop.t
      const bend=wave(t,2,2.185,2.247,2.731)
      const follow=wave(t,1.985,2.226,2.286,2.67)
      const gather=wave(t,-.97,-.53,-.414,-.06)
      const lift=wave(t,-.183,.52,.761,1.944)
      const hands=wave(t,1.37,2.16,2.322,2.72)
      const rise=wave(t,2.215,2.403,2.46,2.8)
      this.used=this.hop
      for(const k of this.used)k.saved.copy(k.channel)
      const bone=name=>this.actor.bone(name)
      bone('Hips').position.y-=0.07*bend
      bone('Hips').position.z+=.025*bend
      pitch(bone('Spine'),-0.14*follow-.027*gather)
      pitch(bone('Chest'),-0.06*follow)
      pitch(bone('Head'),0.128*wave(t,2.131,2.266,2.308,2.722))
      for(const side of ['L','R']){
        const right=side==='R'
        const upper=bone(side+'UpperArm'),fore=bone(side+'Forearm')
        pitch(upper,-.144*gather+0.17*(right?.72:1)*lift+0.074*hands-.17*rise)
        pitch(fore,.055*gather+(right?.09:.04)*lift+0.153*hands+.127*rise)
        pitch(bone(side+'Hand'),-.112*hands+.068*rise)
        balance(upper,fore,right?69:-82,-53,0.24*hands)
      }
      return
    }
    if(this.recoil&&g?.jumpMotion?.lineImpact&&pose.startsWith('JumpLand')){
      // Compress over the receiving boot. The pelvis takes the load before
      // the shoulders and the head lags their return to the next stride.
      const fall=g.jumpMotion
      const amount=fall.lineImpact*wave(fall.t,0,0.227,0.283,0.688)
      const tilt=fall.lineImpact*wave(fall.t,.041,.285,.326,.714)
      this.used=this.recoil
      for(const k of this.used)k.saved.copy(k.channel)
      const bone=name=>this.actor.bone(name)
      bone('Hips').position.y-=0.064*amount
      pitch(bone('Spine'),-0.106*tilt)
      pitch(bone('Chest'),-.054*tilt)
      pitch(bone('Head'),.097*tilt)
      return
    }
    const f=g?.flight
    if(!f||!this.clips.size)return
    const take=pose==='Hook',cut=pose==='Release',drift=pose==='DriftL'||pose==='DriftR'
    const free=f.mode==='sail'&&/^(Leap|Fall)L?$/.test(pose)
    if(!take&&!cut&&!drift&&!free)return
    const m=g.jumpMotion
    const flight=take?openingPose(f):m&&{name:m.pose,phase:m.t}
    if(!flight)return
    const shot=this.clips.get(flight.name)
    if(!shot)return
    this.used=shot.tracks
    const time=shot.duration*clamp(flight.phase)
    const u=clamp(take?(f.age-f.load)/(f.grab-f.load):f.age/f.uncoil)
    // Seen in tether-jump f36–51. The leading leg rises through the
    // reach. The free arm folds into the second grip under load.
    const leg=take?1-curve((u-.52)/.48):drift?.42+.58*curve((f.t-.61)/.29):curve((u-.057)/.68)
    const spine=take?.84*(1-curve(u/.76)):drift?.31:curve((u-.12)/.79)
    const head=take?.60*(1-curve(u/.63)):drift?.35:curve((u-.22)/.76)
    const looseArm=take?.88*(1-curve((u-.04)/.55)):drift?0:curve((u-.26)/.69)
    const hand=take?((f.leg||!f.load) ? .08 : .2)*(1-curve(u/.42)):drift?0:curve((u-.35)/.65)
    for(const k of shot.tracks){
      k.saved.copy(k.channel)
      if(free)continue
      const w=k.leg?leg:k.back?spine:k.head?head:k.right?hand:looseArm
      if(w<=0)continue
      const values=k.curve.evaluate(time)
      if(k.translation)k.channel.lerp(point.fromArray(values),w)
      else k.channel.slerp(q.fromArray(values).normalize(),w)
    }
    if(free||cut)openStride(this.actor,f,m)
    if((free||cut)&&g.section.relay&&!f.leg){
      // Lead the release with the cuff on a two-ring gap. Keep the
      // forearm clear of the torso should the player fire again, and
      // relax it into the landing if the second cast never comes.
      const u=wave(f.age,.116,.341,.674,1.039)
      const bone=n=>this.actor.bone(n)
      const prepare=wave(f.age,.21,.411,.732,1.09)
      pitch(bone('RUpperArm'),(f.lead?-0.25:1.42)*u)
      pitch(bone('RForearm'),(f.lead?0.52:0.42)*u)
      pitch(bone('LUpperArm'),(f.lead?0.11:-1.45)*u)
      direct(bone('RUpperArm'),bone('RForearm'),21+28*curve((f.age-.31)/.51),prepare*.57)
      direct(bone('RForearm'),bone('RHand'),93+15*curve((f.age-.31)/.51),prepare*.78)
    }
  }
}
