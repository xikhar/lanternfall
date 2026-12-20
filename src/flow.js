import {Vector3 as V,Quaternion as Q} from 'three'
import {clamp} from './route.js'
import {track} from './choreography.js'
import {actionTime} from './performance.js'

const offset=new Q(),vec=new V()
function rotationDelta(out,a,b){
  offset.copy(b).invert().premultiply(a).normalize()
  if(offset.w<0)offset.set(-offset.x,-offset.y,-offset.z,-offset.w)
  const l=Math.hypot(offset.x,offset.y,offset.z)
  return out.set(offset.x,offset.y,offset.z).multiplyScalar(l<1e-7?2:2*Math.atan2(l,offset.w)/l)
}
function multiplyRotation(q,delta){
  const theta=delta.length()
  if(theta<1e-7)return
  const a=Math.sin(theta*.5)/theta
  offset.set(delta.x*a,delta.y*a,delta.z*a,Math.cos(theta*.5))
  q.premultiply(offset).normalize()
}
const gait=name=>name?.startsWith('Walk')||name?.startsWith('Run')
export function matchedPhase(action,name,next,style=-1){
  if(!action||!gait(next))return 0
  const run=next.startsWith('Run')
  if(gait(name)){
    const prev=action.time/action.getClip().duration
    const middle=n=>n.startsWith('Run')?.2415:.267
    return (1+prev+middle(next)-middle(name))%1
  }
  if(name==='Vault'||name==='Mantle')return name==='Vault'?.65:.70
  if(name==='WallRun')return .63
  if(name==='Slide')return run?.54:.535
  if(name==='JumpLand')return .825
  if(name==='JumpLandL')return .325
  if(next.endsWith('Blade')){
    if(style>=2)return run?(style===3?.65:.675):.40
    return run?.175:style===1?.875:.90
  }
  return 0
}

const prediction=new Q(),difference=new Q()
const spans={
  Idle:.241,Walk:.226,Run:.182,Start:.122,Stop:.191,TurnL:.175,TurnR:.175,
  FlipLoad:.118,Flip:.121,FlipLand:.138,Land:.164,Tumble:.136,
  DriftL:.219,DriftR:.219,Release:.262,Glide:.24,Swing:.211,SwingHold:.209,Hook:.211,
  Jump:.164,Vault:.137,WallRun:.17,Mantle:.158,Ledge:.099,Slide:.127,Roll:.139,
  RunBlade:.182,WalkBlade:.214,Guard:.246,Parry:.125,Brace:.205,Hurt:.096,
  StepL:.127,Step:.127,StepBack:.148,Defeat:.247,Bow:.26
}
function span(clip,token,from){
  if(clip==='Draw'&&from==='Idle')return .172
  if(clip==='Hook'&&from?.startsWith('JumpLoad'))return .103
  if(from==='Release'&&/^(Leap|Fall)L?$/.test(clip))return .087
  if(clip.endsWith('Exit')&&clip===from+'Exit')return .039
  if(from?.endsWith('Exit')&&clip==='Guard')return .067
  if(clip==='Run'&&from?.startsWith('JumpLand'))return .075
  if(clip==='LeapL'&&from!=='JumpLoadL'||clip==='FallL'&&from!=='LeapL')return .158
  if(clip==='JumpLandL'&&from!=='FallL')return .122
  if(clip==='Leap'&&from!=='JumpLoad'||clip==='Fall'&&from!=='Leap')return .158
  if(clip==='JumpLand'&&from!=='Fall')return .122
  if(clip==='Flip'&&from==='FlipLoad'||clip==='FlipLand'&&from==='Flip')return .067
  if(clip==='Flip'&&token?.mid)return .174
  if(clip==='Run'&&(from==='Start'||from?.startsWith('Turn')||from==='Slide'))return .094
  if(clip==='Hurt'&&(from==='Jump'||from==='Glide'))return .147
  if(clip==='Hurt'&&(from?.startsWith('Leap')||from?.startsWith('Fall')))return .171
  if(clip==='Run'&&from==='Tumble')return .217
  if(clip==='Guard'&&from?.startsWith('Silk'))return .341
  if(clip==='Return'&&from==='Cut'||clip==='Finish'&&from==='Return')return .089
  if(track[clip]?.paired)return clamp((token?.blend??.155)-.016,.12,.264)
  if(clip.endsWith('Guard'))return .245
  if(clip==='HeronStun'||clip==='HeronThrust')return .223
  if(clip.endsWith('Stun'))return .168
  if(clip.endsWith('Flinch'))return from==='MothLeap'||from==='HeronVault'?.152:.093
  if(track[clip]?.hits?.length)return track[clip].style!=null?.208:.181
  return spans[clip]??track[clip]?.fade??.152
}

// Damped extrapolation of the outgoing pose. Every joint begins at the
// velocity actually seen in play. Rotate the incoming FK towards that short
// forecast, ensuring the residual stays on a continuous quaternion branch.
// The overlap ends before the first weapon crossing or palm pin.
const damping=(t,k)=>(1-Math.exp(-k*t))/k
const weight=u=>(1-u)**3*(1+3*u+6*u*u)
export class Flow{
  constructor(actor){
    this.hips=actor.bone('Hips')
    this.freeHand=actor.bone('RHand')
    this.joints=[...actor.bones.values()].map(b=>({b,
      last:new Q(),reference:new Q(),clean:new Q(),velocity:new V(),previous:new Q(),carry:new V(),
      tip:/Finger|Index|Middle|Ring|Thumb|Pinky|Grip|Sword/.test(b.name),
      upper:/Forearm|UpperArm|Hand/.test(b.name),
      proximal:/Hips|Spine|Chest|Neck|Head/.test(b.name),
      legs:/Thigh|Shin|Foot|Toe/.test(b.name)
    }))
    this.arms=this.joints.filter(j=>j.upper).map(j=>({j,last:new Q(),free:new Q(),velocity:new V()}))
    this.legs=this.joints.filter(j=>j.legs).map(j=>({j,last:new Q()}))
    this.stepped=new V()
    this.hipRow=this.joints.find(j=>j.b===this.hips)
    this.hipRot=new Q()
    this.cleanP=new V();this.p=new V();this.v=new V();this.sourceP=new V();this.sourceV=new V()
    this.reset()
  }
  restore(){
    // PropertyMixer intentionally skips a write if consecutive samples are
    // identical. Return every inertial offset before sampling the new pose,
    // particularly constant weapon sockets and the held opening bind.
    if(!this.modified)return
    this.hips.position.copy(this.cleanP)
    for(const j of this.joints)j.b.quaternion.copy(j.clean)
    this.modified=false
  }
  holdArms(dt,cable=false,sword=false){
    // The two arms are solved after sampling. Seed any release from these
    // final orientations, including the motion of the constrained elbows.
    for(const row of this.arms){
      const {j,last}=row
      if(cable||sword&&j.b.name[0]==='R'){
        if((cable?this.onLine:this.onSword)&&dt>1e-6)rotationDelta(row.velocity,j.last,row.free).multiplyScalar(1/dt).clampLength(0,10)
        else row.velocity.setScalar(0)
        row.free.copy(j.last)
      }
      if(this.latched&&dt>1e-6)rotationDelta(j.velocity,j.b.quaternion,last).multiplyScalar(1/dt).clampLength(0,10)
      last.copy(j.b.quaternion);j.last.copy(last)
    }
    this.onLine=cable;this.onSword=sword;this.latched=true
  }
  holdLegs(dt,feet){
    const solved=feet.modified
    // The contact solver may bend a knee a long way from the running cycle.
    // Carry the last visible result and its velocity into lift-off. A first
    // plant has no prior constrained sample from which to measure velocity.
    if(solved)for(const {j,last} of this.legs){
      if(this.planted&&dt>1e-6)rotationDelta(j.velocity,j.b.quaternion,last).multiplyScalar(1/dt).clampLength(0,13)
      else if(!this.planted)j.velocity.setScalar(0)
      last.copy(j.b.quaternion);j.last.copy(last)
    }
    // Lateral steps bank the entire trunk after sampling. Carry this bank
    // into the next action, excluding compression added by the support
    // solver itself (the solver applies it again against the current deck).
    if(solved&&feet.ready&&feet.gait){
      const j=this.hipRow
      this.p.copy(this.hips.position)
      this.p.y-=(feet.lowering+feet.floor)/feet.scale
      if(this.banking&&dt>1e-6){
        this.v.subVectors(this.p,this.stepped).multiplyScalar(1/dt)
        rotationDelta(j.velocity,j.b.quaternion,this.hipRot).multiplyScalar(1/dt)
      }
      this.stepped.copy(this.p)
      this.hipRot.copy(j.b.quaternion)
      j.last.copy(this.hipRot)
      this.banking=true
    }else this.banking=false
    this.planted=solved
  }
  reset(){this.onSword=this.onLine=this.banking=this.planted=this.latched=false;this.restore();this.first=true;this.lifetime=this.duration=0}
  seed(clip,token,from){
    // A hand already reaching the rope will be solved against it again
    // this frame. Start the underlying animation from the unconstrained
    // arm. On a true release we need the last visible grip instead.
    // The right wrist rolls around the jian and the Sword socket counter-
    // rotates. Feeding the rolled wrist back into the next cut without
    // that socket would apply the roll twice. Preserve the free left arm
    // for gestures which open from the previous visible pose.
    const again=this.onSword&&(track[clip]?.grip||clip==='Roll')
    if(this.onLine&&(clip==='Swing'||clip==='SwingHold')||again){
      for(const row of this.arms){
        if(again&&row.j.b.name[0]!=='R')continue
        row.j.last.copy(row.free)
        row.j.velocity.copy(row.velocity)
      }
    }else this.onLine=this.onSword=false
    this.latched=false
    const spec=track[clip],hit=spec?.hits?.[0]
    this.cap=hit?actionTime(token?.dur||token?.duration?token:spec,hit[0])*.932:.393
    if(spec?.paired)this.cap=Math.min(this.cap,(token?.blend||.155)-.005)
    if(clip==='Parry')this.cap=.137
    this.duration=Math.min(this.cap,token?.fade??span(clip,token,from))
    // A cast on the last sliver of roof can lift the courier while she
    // is still seated. Finish unfolding the legs through the first
    // airborne frames. The hands keep their original cast timing.
    const lip=clip==='Hook'&&(from==='Slide'||this.sliding&&from?.startsWith('JumpLoad'))
    this.uncoil=lip?Math.max(0,.27-.77*(token?.load||0)-this.duration):0
    this.sliding=!!token?.sliding
    this.lifetime=0
    this.transition=!this.first&&this.duration>0
    this.pairExit=from?.startsWith('Silk')&&(clip==='Step'||clip==='StepL'||clip==='StepBack')
    this.airExit=clip==='BladeHop'&&from?.startsWith('Silk')||clip==='BladeLand'&&from==='BladeHop'&&this.airExit
    this.relay=clip==='Hook'&&(from==='Release'||from?.startsWith('Leap')||from?.startsWith('Fall'))
    // With a full run-up the knee has time to fold as the leg passes.
    // A short lip takeoff keeps the earlier contact.
    this.loadSpan=(token?.sliding||token?.tether) ? .037 : .037+.078*clamp(((token?.runup||0)-.19)/.12)
    this.kind=clip
    this.lowerWrist=clip==='Slide'&&from==='Idle'&&this.freeHand?
      clamp((this.freeHand.matrixWorld.elements[13]-this.hips.matrixWorld.elements[13]-.036)/.19):0
  }
  sample(mixer,action,dt,rate,external){
    if(external){this.reset();return}
    const h=this.hips.position
    if(this.transition){
      this.transition=false
      this.sourceP.copy(this.p)
      this.sourceV.copy(this.v).clampLength(0,2.62)
      const soft=gait(this.kind)||this.kind==='Idle'||this.kind.endsWith('Guard')
      let longest=this.duration
      for(const j of this.joints){
        j.reference.copy(j.last)
        j.carry.copy(j.velocity).clampLength(0,j.proximal?5.8:j.legs?8.1:11.6)
        j.previous.identity()
        const arc=j.last.angleTo(j.b.quaternion)
        const pushing=this.kind.startsWith('JumpLoad')
        const driving=j.legs&&pushing&&j.b.name[0]===(this.kind.endsWith('L')?'L':'R')
        const passing=this.kind==='Step'||this.kind==='StepL'
        const extra=driving?this.loadSpan:j.legs?-.016:j.tip?.014:j.upper?(passing?.097:this.relay?.091:.026):0
        const gain=clamp((arc-.32)/1.88)
        // An inspection can end with the courier's cuff at her eyes.
        // Only the free arm can trail the drop. The left palm must meet
        // the surface at the same instant as the sliding heel.
        const follow=this.lowerWrist&&j.upper&&j.b.name[0]==='R'?.105*this.lowerWrist:0
        // A mid-vault escape has much less airtime than a normal hop.
        // Let the airborne sword continue its arc even if the feet will
        // land within a few ticks. The next pose inherits that velocity.
        const fall=this.airExit?(j.upper?.137:j.proximal?.129:0):0
        // A staged bind can end mid-turn with both palms on the sword.
        // Let the ribcage finish that turn while the feet start the dodge.
        const withdraw=this.pairExit?(j.upper?.055:j.proximal?.107:0):0
        const rise=j.legs||j.proximal?this.uncoil:0
        const length=this.duration+extra+(soft?.064:.023)*gain+follow+fall+withdraw+rise
        j.span=clamp(length,.026,this.cap)
        j.drag=j.proximal?22:j.tip?29:20+6*gain
        longest=Math.max(longest,j.span)
      }
      this.pelvis=this.duration+this.uncoil
      this.duration=longest
    }
    if(this.first){this.duration=0;this.transition=false}
    this.lifetime+=dt
    const t=this.lifetime
    if(t<this.duration){
      this.modified=true
      this.cleanP.copy(h)
      if(t<this.pelvis){
        vec.copy(this.sourceP).addScaledVector(this.sourceV,damping(t,22))
        h.lerp(vec,weight(t/this.pelvis))
      }
      for(const j of this.joints){
        const q=j.b.quaternion
        j.clean.copy(q)
        if(t>=j.span)continue
        prediction.copy(j.reference)
        multiplyRotation(prediction,vec.copy(j.carry).multiplyScalar(damping(t,j.drag)))
        difference.copy(q).invert().premultiply(prediction).normalize()
        if(j.previous.dot(difference)<0)difference.set(-difference.x,-difference.y,-difference.z,-difference.w)
        j.previous.copy(difference)
        const l=Math.hypot(difference.x,difference.y,difference.z)
        if(l>1e-7){
          const phi=weight(t/j.span)*2*Math.atan2(l,difference.w)
          vec.set(difference.x,difference.y,difference.z).multiplyScalar(phi/l)
          multiplyRotation(q,vec)
        }
      }
    }
    if(!this.first&&dt>1e-6){
      this.v.subVectors(h,this.p).multiplyScalar(1/dt)
      for(const j of this.joints)rotationDelta(j.velocity,j.b.quaternion,j.last).multiplyScalar(1/dt)
    }else if(this.first){
      this.v.setScalar(0)
      for(const j of this.joints)j.velocity.setScalar(0)
    }
    this.p.copy(h)
    for(const j of this.joints)j.last.copy(j.b.quaternion)
    this.first=false
  }
}
