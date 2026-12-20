import {swingCamera,swingLens} from './swing-camera.js'
import {courtLens,slideLens,pairedLens,takePadding} from './lens.js'
import {cameraLook} from './tune/camera.js'
import {clearTraversal} from './clearance.js'
import {clamp,curve,mix,ease,local,ground,PI,turn,facing,dist,angleDelta} from './route.js'

const handoffTime={cast:.19,relay:.26,sail:.11,run:.19,jump:.11,bow:.36}

// The side shot and the chase shot can sit on opposite sides of the
// courier. Orbit the pair so a transition never takes a chord through her.
function duelView(cam,g,lens,weight,yaw,pitch,fov,arc){
  const {p,keeper:k}=g
  const x=(p.x+k.x)*.5,z=(p.z+k.z)*.5
  const from=Math.atan2(cam.position.x-x,cam.position.z-z)
  const to=Math.atan2(lens.x-x,lens.z-z)
  // If one camera sits almost opposite the other, a one-frame change
  // of heading can flip the shortest route around the pair. Keep using
  // the same arc and blend the two look offsets relative to that arc.
  const target=g.pair||lens
  const delta=angleDelta(from,to)
  arc.turn=arc.target===target?arc.turn+angleDelta(arc.turn,delta):delta
  arc.target=weight>=.99999?null:target
  const heading=from+arc.turn*weight
  const aim=mix(angleDelta(from,cam.rotation.y),angleDelta(to,-yaw),weight)
  const dx=Math.sin(heading),dz=Math.cos(heading)
  const radius=mix(Math.hypot(cam.position.x-x,cam.position.z-z),Math.hypot(lens.x-x,lens.z-z),weight)
  cam.position.set(x+dx*radius,mix(cam.position.y,lens.y,weight),z+dz*radius)
  cam.rotation.set(-mix(-cam.rotation.x,pitch,weight),heading+aim,0,'YXZ')
  cam.fov=mix(cam.fov,fov,weight)
}

// Roll off the last metre of travel along each axis. A low lateral shot
// lifts toward a high three-quarter view when a rail blocks the usual boom.
function edge(t){
  return t<=0?0:t*t/(1+t)
}
function courtView(cam,g,combat,wall){
  const {p,keeper:k,section:s}=g
  const q=local(s,cam.position,g.time)
  const du=-wall*Math.sign(q.u)*edge(Math.abs(q.u)-s.w*.5+1.44)
  // The entry bridge is open. Ease the constraint in with the bow so
  // the camera can cross its threshold without jumping over the rail.
  const dv=edge(1.24-q.v)*curve(combat)-edge(q.v-s.l+4.38)*wall
  if(!du&&!dv)return
  // Once the keeper is far away, the player remains the framing target.
  const weight=.5*(g.fight?1:curve(combat))*(1-curve((dist(p,k)-3.4)/2.6))
  const x=mix(p.x,k.x,weight),z=mix(p.z,k.z,weight),y=mix(p.y,k.y,weight)+1.04
  const a=cam.position.x-x,b=cam.position.z-z,h=cam.position.y-y
  const dx=a+du*s.cos+dv*s.sin,dz=b+du*s.sin-dv*s.cos
  const r=Math.hypot(a,b),reach=Math.hypot(dx,dz)
  const lift=h+Math.max(0,r-reach)*.94
  cam.position.set(x+dx,y+lift,z+dz)
  cam.rotation.y+=angleDelta(Math.atan2(a,b),Math.atan2(dx,dz))*curve(reach/3.25)
  cam.rotation.x=Math.max(-1.325,cam.rotation.x+Math.atan2(h,r)-Math.atan2(lift,reach))
  const zoom=Math.hypot(r,h)/Math.max(.1,Math.hypot(reach,lift))
  const room=1+(.09+.17*curve((.82-cam.aspect)/.36))*curve((r-reach)/2)
  cam.fov=360/PI*Math.atan(Math.tan(cam.fov*PI/360)*Math.max(1,zoom)*room)
}

// Widen a short user lens or a narrow paired shot just enough to hold both
// performers after rail correction. Manual look keeps its full travel.
function keepInFrame(cam,g,combat){
  const m=cam.matrixWorld.elements
  let tangent=0
  function include(point,lift,pad=0){
    const x=point.x-m[12],y=point.y+lift-m[13],z=point.z-m[14]
    const depth=-(x*m[8]+y*m[9]+z*m[10])
    if(depth<.15)return
    const right=(Math.abs(x*m[0]+y*m[1]+z*m[2])+pad)/cam.aspect
    const up=Math.abs(x*m[4]+y*m[5]+z*m[6])
    tangent=Math.max(tangent,right/depth,up/depth)
    cam.near=Math.min(cam.near,depth*.61)
  }
  include(g.p,.9);include(g.p,1.21)
  if((g.fight||combat>.001)&&g.keeper){
    // A standing center fits before the outside foot or gauntlet does.
    // Hold a little horizontal room for the stride on narrow phones.
    const gap=dist(g.p,g.keeper)
    const hold=g.fight?1:curve(combat/.83)*(1-curve((gap-3.12)/1.43))
    const pad=.54*curve((.93-cam.aspect)/.42)*hold
    const close=g.pair||gap<4.3
    include(g.p,.9,pad)
    if(close||!g.fight){include(g.p,.08,pad);include(g.p,1.62,pad*.65)}
    const subject=tangent
    include(g.keeper,.9,pad);include(g.keeper,1.21)
    if(close){
      const scale=[1,.86,1.29,1.12][g.keeper.style]||1
      include(g.keeper,.08,pad);include(g.keeper,1.69*scale,pad*.65)
    }
    tangent=mix(subject,tangent,hold)
  }
  // Let the exit hook come back into the shot after the last cut. Fitting
  // it while it is still behind the lens can force a near-fisheye view.
  // A stationary manual view persists beyond the look timer. Judge the
  // ring by its bearing and ease the fit away during the initial grab.
  const casting=g.flight?.mode==='tether'&&g.flight.age<.2
  if((g.aiming||casting)&&g.anchor&&combat<.12){
    const subject=tangent
    include(g.anchor,0)
    const centered=g.keeper?curve((.33-Math.abs(angleDelta(-cam.rotation.y,g.section.yaw)))/.23)
      :curve((.42-Math.abs(angleDelta(-cam.rotation.y,facing(cam.position,g.anchor))))/.23)
    tangent=mix(subject,tangent,centered*(1-curve(combat/.12))*(casting?1-curve(g.flight.age/.2):1))
  }
  cam.fov=Math.max(cam.fov,Math.min(134,360/PI*Math.atan(tangent*1.055)))
}

// Preserve the view before the rail constraint so it is applied only once.
// A cancelled move can carry the courier away from the old midpoint.
function recordReturn(lens,cam,p,k){
  lens.cx=(p.x+k.x)*.5;lens.cz=(p.z+k.z)*.5
  lens.x=cam.position.x;lens.y=cam.position.y;lens.z=cam.position.z
  lens.yaw=-cam.rotation.y;lens.pitch=-cam.rotation.x;lens.fov=cam.fov
}

// A jump or a cast can interrupt a slide at its lowest angle. Keep the
// camera offset in boom space, so a simultaneous pan still follows input.
function slideView(cam,g,calm,last,cover,look,tilt,dt,sx,cz){
  if(calm||g.fight||g.finished)return null
  if(g.act?.slide&&g.act.station==null&&!g.flight){
    const x=cam.position.x,y=cam.position.y,z=cam.position.z
    const pitch=cam.rotation.x,fov=cam.fov
    const face=1-curve((Math.hypot(look,tilt)-.04)/.57)
    const s=last||{align:face}
    s.align=ease(s.align,face,9,dt)
    slideLens(g,cam,calm,1-s.align*(1-cover))
    const dx=cam.position.x-x,dz=cam.position.z-z
    s.side=dx*cz-dz*sx
    s.pull=dx*sx+dz*cz
    s.drop=cam.position.y-y
    s.pitch=cam.rotation.x-pitch
    s.fov=cam.fov-fov
    s.age=0
    return s
  }
  if(!last)return null
  const w=1-curve((last.age+=dt)/.21)
  if(!w)return null
  cam.position.x+=w*(last.side*cz+last.pull*sx)
  cam.position.z+=w*(last.pull*cz-last.side*sx)
  cam.position.y+=w*last.drop
  cam.rotation.x+=w*last.pitch
  cam.fov+=w*last.fov
  return last
}

export class Chase{
  constructor(camera){
    this.camera=camera
    this.near=camera.near
    this.baseLens={}
    this.takeLens={}
    this.camera.rotation.order='YXZ'
    this.reset()
  }
  reset(){
    this.snap=true;this.yaw=0;this.manual=0;this.viewTime=0;this.tilt=0
    this.duelExit=null;this.lastLens={};this.orbitArc={}
    this.banner=null;this.slide=null
    this.baseLens.game=null
    this.y=0;this.kick=0;this.impulse=0;this.strafe=0;this.range=3
    this.shock=0;this.returning=0;this.velocity=0;this.previous={};this.carry=null
    this.fov=52;this.pitch=.222;this.shake=.0;this.combat=0;this.focus=0;this.departure=0
  }
  recenter(){this.manual=0;this.tilt=0;this.viewTime=0;this.returning=0}
  event(e,g){
    if(e.type==='spawn'||e.type==='duel')this.recenter()
    if(e.type==='silkEnd'&&e.cancel&&this.lastLens.cx!==undefined){
      this.duelExit=this.lastLens
      this.duelExit.age=0
      this.duelExit.duration=.44
      this.duelExit.cross=curve((Math.abs(angleDelta(this.yaw,this.duelExit.yaw))-1.23)/.84)
    }
    if(e.type==='spawn')this.snap=true
    if(e.type==='hook'){this.viewTime=0;this.impulse=.029}
    if(e.type==='release')this.impulse=.031
    if(e.type==='land'){
      if(g?.fight)this.kick=.075*e.impact
      else this.impulse=.075*e.impact
    }
    if(e.type==='catch'){this.impulse=.084;this.viewTime=0}
    if(e.type==='palm'||e.type==='pull'||e.type==='wallLeap')this.impulse=.037
    if(e.type==='shoulder'||e.type==='hurt'&&g&&!g.fight&&!g.keeper){
      this.shock=e.type==='hurt'?.072:.012
      this.shockAge=0
      return
    }
    if(['hit','block','parry','hurt','perfect','burstHit','win'].includes(e.type))
      this.shake={hit:.034,block:.025,parry:.013,hurt:.072,perfect:.071,burstHit:.105,win:.086}[e.type]
  }
  update(g,dt,controls,calm=false){
    const p=g.p,s=g.section,f=g.flight,cam=this.camera,k=g.keeper
    const a=local(s,p,g.time)
    const snap=this.snap
    this.snap=false
    const d=(x,y,speed)=>snap?y:ease(x,y,speed,dt)
    if(Math.abs(controls.look.x)+Math.abs(controls.look.y)>.0002){
      this.manual+=controls.look.x
      this.tilt=clamp(this.tilt+controls.look.y,-.7,.74)
      this.viewTime=2.48
      controls.look.x=controls.look.y=0
    }
    this.viewTime-=dt
    if(this.viewTime<=0&&(g.speed>.1||g.fight||f)){
      this.returning+=dt
      const fade=g.fight?1:curve(this.returning/.15)
      this.manual=d(g.fight?this.manual:angleDelta(0,this.manual),0,2.8*fade)
      this.tilt=d(this.tilt,0,3.7*fade)
    }else this.returning=0
    // An occupied court stays framed through the follow-through even if
    // the last cut already took the keeper's final point of health.
    const duel=g.fight||!!(k&&g.act?.pose==='PetalStorm')
    if(duel||!k||f||snap){
      this.departure=0
      this.combat=d(this.combat,Number(duel),3.85)
    }else if(this.combat>0){
      // Keep a fixed exit direction. Aiming through a fallen keeper would
      // otherwise reverse the shot as the courier ran past them.
      if(!this.departure){
        this.exitDelta=angleDelta(s.yaw,this.yaw-this.manual)
        this.returnTime=.64+.58*curve((Math.abs(this.exitDelta)-.35)/1.69)
      }
      this.departure+=dt*(1+.21*curve((g.speed||0)/5))
      this.combat=Math.min(this.combat,1-curve(this.departure/this.returnTime))
    }
    let yaw=s.yaw
    let pitch=.222, range=2.96, height=2.43
    let fov=52,shift=0
    let follow=10.64
    let aisle=0
    if(s.kind==='roof')range+=.39+.04*curve((g.speed-.4)/6.08)
    if(s.kind==='bridge'||s.kind==='ropeway'||s.kind==='terrace')range+=.48
    if(s.kind==='ship'){
      range=2.92;pitch=.189;height=2.22
      const top=curve((p.y-s.y-.82)/2.6)
      pitch=mix(pitch,.30,top);range+=.49*top
      if(s.landing==='silk')range-=.89*curve((a.v-12.3)/1.82)*(1-curve((a.v-17.5)/1.52))
      const market=curve((a.v-17.55)/1.74)*(1-curve((a.v-s.l+11)/3))*(1-top)
      range-=.19*market;pitch-=.042*market;height-=.21*market
      if(s.landing==='silk'&&a.v>14.23&&a.v<22&&!g.flight){
        const roll=curve((a.v-15.83)/2.74)*(1-curve((a.v-20.88)/1.12))
        range+=.79*roll;pitch+=.105*roll
      }
      if(!f){
        // Keep the elevated chase on top of the awnings, then lower it
        // smoothly into the lane as both the courier and boom cross the lip.
        aisle=curve((a.v-16.4)/2.84)*(1-curve((a.v-s.l+9.2)/2.2))*(1-curve((a.y-1.24)/1.7))
        const head=Math.max(0,a.y)
        height-=Math.min(.94,head*.66)*aisle
        range-=Math.min(.68,head*.4)*aisle
      }
      if(a.v>s.l-9)height+=curve((a.v-s.l+9)/6)*.34
    }
    if(s.kind==='gallery'){height=2.37;range=3.27}
    if(s.kind==='court'){height=2.6;range=3.6}
    if(s.kind==='belfry'||s.ceremony){
      const approach=s.kind==='belfry'?curve((a.v-7)/18):0
      range=4.3+approach*1.83;height=2.54;pitch=.118-.187*approach;fov=57.2
    }
    if(s.kind==='split'){range=3.48;pitch=.282;height=2.82}
    let swing=0,rim=1
    // Limit how quickly the camera reacts to a positional correction as the
    // line tightens. Ease out the downward lead just before landing.
    this.velocity=f&&!snap?clamp(p.vy,this.velocity-46*dt,this.velocity+46*dt):p.vy
    const braking=f?.mode==='sail'&&p.vy<0?curve((f.t-.88)/.12):0
    const lead=clamp(this.velocity,-16,16)*.046*(1-.56*braking)
    if(f){
      ;({yaw,range,height,fov,pitch,shift,follow,swing,rim}=swingCamera(g,cam,calm,{yaw,range,height,fov,pitch,shift,follow,lead}))
    }else if(g.act?.slide){
      const dip=Math.sin(Math.PI*g.act.age/g.act.dur)
      height-=.57*dip;pitch+=.042*dip;fov+=4.76*dip
      if(g.act.station!=null&&(!this.banner||this.banner.v!==g.act.station))this.banner={s,v:g.act.station,age:0}
    }else if(g.traverse){
      const {pose,t}=g.traverse
      const arc=Math.sin(PI*t)
      if(pose==='Vault'){
        height-=.11*arc;fov+=2.7*arc;shift=.33*arc
      }else if(pose==='Tumble'){
        height-=.43*arc;fov+=4.54*arc;pitch+=.117*arc;shift=-.71*arc
      }else if(pose==='WallRun'){
        fov+=6*arc;shift=-1.18*arc;height-=.27*arc;pitch-=.077*arc;range+=.52*arc
      }else{
        const show=pose==='Mantle'?1-curve(t):1
        height+=.84*show;pitch+=.24*show;shift=-.81*show;range+=.8*show;fov+=4.5*show
      }
    }else if(!g.grounded){
      fov=54
      // Carry a little of the loaded foot's horizon through the jump.
      // Raising the camera by the whole arc makes the body hover in frame.
      const step=g.arc||g.move?.pose==='Flip'&&!g.move.mid
      if(step){
        const up=clamp(p.y-g.lastGround,0,g.arc?.h??1.6)
        height-=.6*up
      }
      pitch+=curve((g.jumpAge-.32)/.84)*.25
      range+=.37
    }else if(s.exit==='grapple'&&g.anchor){
      const align=curve((a.v-s.l+10)/9)
      const lift=Math.min(.162,Math.max(0,(g.anchor.y-p.y-3.55)*.064))*align
      yaw+=angleDelta(yaw,facing(p,g.anchor))*.52*align
      fov+=1.58*align+34*lift
      range+=1.32*lift
      pitch-=.83*lift
    }else if(s.exit==='jump'){
      pitch+=.094*curve((a.v-s.l+10)/8)
    }
    let focus=0
    if(this.combat>.004&&k){
      const forward=yaw
      ;({yaw,range,height,pitch,fov,shift,follow,focus}=courtLens(g,cam,this.combat,calm,
        {yaw,range,height,pitch,fov,shift,follow}))
      if(this.departure)yaw=mix(forward,s.yaw+this.exitDelta,this.combat)
    }
    if(g.finished){
      yaw=s.yaw-.56*curve(g.endingTime/5.7)
      height=1.71;pitch=-.168;range=6.43;fov=61
    }
    // Carry the last framing target through takeoff, transfer and contact.
    // The boom follows the courier in world space throughout, including the
    // ascent of a relay grab, and the stick still controls the shot directly.
    const supported=g.grounded||g.traverse?.pose==='Tumble'
    let rise=f?14:supported?17:10
    const last=this.previous
    const mode=f?(f.mode==='sail'?'sail':f.leg?'relay':'cast'):g.finished?'bow':supported?'run':'jump'
    if(snap||duel||this.combat>.001){
      this.carry=null
    }else if(mode!==last.mode||last.spring&&!g.act?.slide){
      // A buffered spring shortens the slide while both feet are low.
      // Match this shorter recovery before the normal jump starts.
      const span=last.spring&&mode==='run'?.073:handoffTime[mode]
      this.carry={...last,age:0,span}
    }
    if(this.carry){
      const c=this.carry
      const w=curve((c.age+=dt)/c.span)
      height=mix(c.height,height,w)
      pitch=mix(c.pitch,pitch,w)
      range=mix(c.range,range,w)
      fov=mix(c.fov,fov,w)
      rise=mix(c.rise,rise,w)
      swing=mix(c.swing,swing,w)
      rim=mix(c.rim,rim,w)
      if(w>=1)this.carry=null
    }
    last.mode=mode;last.height=height;last.pitch=pitch;last.range=range;last.fov=fov;last.rise=rise
    last.swing=swing;last.rim=rim;last.spring=g.act?.slide&&g.act.spring
    // The aisle cannot complete a free orbit. Enter its limits on the
    // current bearing, then discard excess turns against a canopy wall.
    // Otherwise releasing the stick can reverse the camera by a full turn.
    if(aisle){
      if(!this.baseLens.aisle)this.manual=angleDelta(0,this.manual)
      const limit=mix(PI,1,aisle)
      this.manual=clamp(this.manual,-limit,limit)
    }
    const look=this.manual
    yaw+=look
    pitch+=this.tilt*.38
    height+=this.tilt*mix(1.45,.31,aisle)
    const speed=cameraLook.follow
    this.yaw=snap?yaw:turn(this.yaw,yaw,this.viewTime>0?24:follow*speed,dt)
    this.pitch=d(this.pitch,pitch,7.65*speed)
    this.range=d(this.range,range,5.92*speed)
    this.fov=d(this.fov,fov,6.35*speed)
    this.strafe=d(this.strafe,shift,6.95*speed)
    this.focus=k?d(this.focus,focus,7.65*speed):0
    this.y=d(this.y,p.y+height,rise*cameraLook.verticalFollow)
    // Exact critically damped impulse, normalized to peak at 1/12 second.
    this.kick=d(this.kick+this.impulse*12*Math.E*dt,0,12)
    this.impulse=d(this.impulse,0,12)
    this.shake=d(this.shake,0,17)
    // The roll of a landing or a stumble is relative to the hit, never
    // the phase of a world clock. Let it settle in one damped cycle.
    if(this.shock){
      this.shockAge+=dt
      if(this.shockAge>.54||snap)this.shock=0
    }
    const y=this.yaw,sx=Math.sin(y),cz=Math.cos(y)
    const amp=calm?0:this.shake
    const x=(this.focus?mix(p.x,k.x,this.focus):p.x)-sx*this.range+cz*this.strafe+Math.cos(137*g.time)*amp
    const z=(this.focus?mix(p.z,k.z,this.focus):p.z)+cz*this.range+sx*this.strafe
    const b=this.y+Math.sin(189*g.time)*amp-(calm?0:this.kick)
    cam.position.set(x,b,z)
    if(s.kind==='gallery'&&!g.flight)cam.position.y=Math.min(s.y+3.94,cam.position.y)
    if(aisle){
      const q=local(s,cam.position,g.time)
      const diff=(clamp(q.u,-1.94,1.94)-q.u)*aisle
      cam.position.x+=diff*s.cos;cam.position.z+=diff*s.sin
      cam.position.y-=Math.max(0,q.y-3.02)*aisle*curve((q.v-14.4)/2.52)
      if(Math.abs(diff)>.3)this.pitch=d(this.pitch,.15,8)
    }
    let framePitch=this.pitch
    if(f&&s.kind==='ship'&&f.mode==='tether'){
      const aim=Math.atan2(cam.position.y-p.y-1.12,this.range)
      framePitch=mix(this.pitch,clamp(this.pitch,aim-.26,aim+.32),curve(f.age/.19))
    }
    const bank=g.traverse?.pose==='WallRun'?.043*Math.sin(g.traverse.t*PI):0
    cam.rotation.set(-framePitch,-y,calm?0:amp*.48*Math.sin(g.time*161)+bank)
    cam.fov=this.fov+(cam.aspect<1?Math.min(18,(1-cam.aspect)*32):0)
    const base=this.baseLens
    base.cover=0; base.take=0
    // The courier clears the banner before the chase camera reaches it.
    // Carry the low angle through the gap, including the first stride out.
    if(this.banner){
      const b=this.banner,q=local(s,cam.position,g.time)
      if(s!==b.s||q.v>b.v+2.55||a.v<b.v-4.8||f)this.banner=null
      else{
        b.age+=dt
        const w=curve(b.age/.245)*curve((a.v-b.v+3.8)/3.4)*(1-curve((q.v-b.v-.12)/2.43))
        base.cover=w
        const low=ground(s,0,b.v,g.time,0).y+.83
        const center=mix(.48,1.18,curve((a.v-b.v-.62)/1.7))
        const view=Math.atan2(p.y+center-low,this.range)-this.tilt*.23
        cam.position.y=mix(cam.position.y,low,w)
        cam.rotation.x=mix(cam.rotation.x,view,w)
      }
    }
    this.slide=slideView(cam,g,calm,snap?null:this.slide,base.cover,look,this.tilt,dt,sx,cz)
    if(g.pair){
      const q=g.pair,lens=pairedLens(g,cam.aspect,this.takeLens)
      this.duelExit=null
      const plunge=q.pose==='SilkPlunge'
      const side=q.pose!=='SilkChain'&&q.pose!=='SilkWhirl'
      const wideCut=q.pose==='ReadReed'||!side||plunge
      const entry=(wideCut ? .575 : .42)+.14*curve(((q.blend??.155)-.155)/.245)
      // A keeper can intercept a live strike partway through a study. Ease
      // in on elapsed time and leave on the original performance frame.
      const elapsed=q.clock??((q.approach||0)+Math.max(0,q.age-(q.start||0)/24))
      const blend=curve(elapsed/entry)*curve((5-q.age)/(plunge?1.19:.548))*(calm?.54:1)
      base.take=blend
      const portrait=takePadding(cam.aspect,side)
      duelView(cam,g,lens,blend,lens.face+look*.24,lens.pitch+this.tilt*.102,lens.fov+portrait,this.orbitArc)
      recordReturn(this.lastLens,cam,p,k)
    }else if(this.duelExit){
      const lens=this.duelExit
      if(!g.fight||!k)this.duelExit=null
      else{
        const before=1-curve(lens.age/lens.duration)
        lens.age+=dt
        const after=1-curve(lens.age/lens.duration)
        // An aerial roll can leave the live camera nearly half a turn
        // away. Follow the moving midpoint and limit the orbit in radians
        // per second, with quicker tracking for manual look.
        const angle=Math.abs(angleDelta(lens.yaw,-cam.rotation.y))
        const rate=this.viewTime>0?8:3.03+.65*curve((lens.age-.96)/.62)
        const room=dt*Math.min(rate,.56+angle*13)
        const turnLeft=Math.max(0,1-room/Math.max(angle,.0001))
        const remain=Math.max(before>1e-6?after/before:0,turnLeft)
        if(remain<1e-5)this.duelExit=null
        else{
          lens.x+=(p.x+k.x)*.5-lens.cx
          lens.z+=(p.z+k.z)*.5-lens.cz
          base.take=after
          duelView(cam,g,lens,remain,lens.yaw,lens.pitch,lens.fov,this.orbitArc)
          recordReturn(lens,cam,p,k)
          // When an aerial dodge changes sides, gain a little height to
          // keep the far fighter visible over the near shoulder.
          const rise=lens.cross*curve(lens.age/.52)*curve(angle/1.34)
          if(rise){
            const r=Math.hypot(lens.cx-lens.x,lens.cz-lens.z)
            const pull=.48*rise,lift=1.42*rise
            cam.position.x-=Math.sin(lens.yaw)*pull
            cam.position.z+=Math.cos(lens.yaw)*pull
            cam.position.y+=lift
            cam.rotation.x=-Math.atan2(Math.tan(lens.pitch)*r+lift+.136*rise,r+pull)
          }
        }
      }
    }
    cam.near=this.near
    if(s.kind==='roof'&&f?.mode==='tether'&&!f.leg){
      // Clear the ridge tile and follow the first rapid drop over the eaves.
      const lip=a.v-s.l
      const crossing=curve((lip-.92)/1.24)*(1-curve((lip-3.42)/1.74))
      cam.near+=1.26*crossing
      cam.rotation.x-=.073*crossing*curve((-p.vy-4)/14)
    }
    // Store the authored shot before lens adjustments or rail constraints.
    // Reapplying edits while paused never advances a spring or a camera cut.
    base.game=g; base.aisle=aisle; base.calm=calm; base.bank=bank
    base.swing=swing;base.rim=rim;base.lead=lead
    base.x=cam.position.x; base.y=cam.position.y; base.z=cam.position.z
    base.pitch=cam.rotation.x; base.yaw=cam.rotation.y; base.roll=cam.rotation.z
    base.fov=cam.fov; base.near=cam.near
    this.applyLens()
  }
  applyLens(){
    const base=this.baseLens,g=base.game
    if(!g)return
    const cam=this.camera,t=cameraLook,{section:s,p,flight:f,keeper:k}=g
    const fight=k?this.combat:0
    const swing=base.swing?swingLens(base):null
    const motion=f||g.traverse?t.sway-1:0
    const composition=1-.64*base.take
    const room=(1-base.cover)*(1-.69*base.aisle)*composition
    const shift=t.lateral+(swing?.lateral||0)+fight*(t.duelLateral-.74)+motion*this.strafe
    const height=t.height-2.43+(swing?.height||0)+fight*(t.duelHeight-2.83)
    const range=t.distance-3.39+(swing?.distance||0)+fight*(t.duelDistance-3.72)
    const zoom=t.fov-52+(swing?.fov||0)+fight*(t.duelFov-58)
    const shake=base.calm?0:this.shake*(t.shake-1)
    const kick=base.calm?0:this.kick*(t.kick-1)
    const roll=base.calm?0:base.bank*motion+shake*.48*Math.sin(g.time*161)
    cam.near=base.near
    cam.fov=zoom?clamp(base.fov+zoom*composition,37,134):base.fov
    cam.position.set(base.x,base.y,base.z)
    cam.rotation.set(base.pitch-t.pitch*composition*PI/180,base.yaw,base.roll+roll)
    const moved=range||height||shift||shake||kick||swing?.lead
    if(moved){
      const sx=Math.sin(base.yaw),cz=Math.cos(base.yaw)
      const depth=Math.max(.1,(base.x-p.x)*sx+(base.z-p.z)*cz)
      const pull=Math.max(.95-depth,range*room*base.rim)
      const side=shift*room*clamp(cam.aspect,.56,1)
      const boom=cam.position
      boom.x+=sx*pull+cz*side+Math.cos(137*g.time)*shake
      boom.z+=cz*pull-sx*side
      boom.y+=height*room
      if(s.kind==='gallery'&&!f)boom.y=Math.min(s.y+3.94,boom.y)
      if(f?.mode==='sail'&&g.next.kind==='gallery'){
        // Settle a tall custom boom under the lintel before touching down.
        boom.y-=Math.max(0,boom.y-p.y-3.94)*curve((f.t-.67)/.28)
      }
      // The developer's chase and duel offsets add together. Even with both
      // fully lowered the lens needs clearance for the near plane and kick.
      if(g.fight)boom.y=Math.max(boom.y,s.y+.28+Math.abs(shake)+Math.max(0,kick))
      if(base.aisle){
        const q=local(s,boom,g.time)
        const original=local(s,base,g.time)
        const limit=Math.max(1.94,Math.abs(original.u))
        const du=(clamp(q.u,-limit,limit)-q.u)*base.aisle
        boom.x+=du*s.cos;boom.z+=du*s.sin
        boom.y-=Math.max(0,q.y-Math.max(3.02,original.y))*base.aisle*curve((q.v-14.4)/2.52)
      }
      // Preserve the courier's position in frame as the boom rises or extends.
      const center=p.y+1.14
      const reach=Math.max(.1,(boom.x-p.x)*sx+(boom.z-p.z)*cz)
      cam.rotation.x+=Math.atan2(base.y-center,depth)-Math.atan2(boom.y-center,reach)
      boom.y+=Math.sin(189*g.time)*shake-kick+(swing?.lead||0)
    }
    if(this.shock&&!base.calm){
      const time=this.shockAge
      const hit=this.shock*t.shake*Math.exp(-13*time)*curve(time/.044)
      cam.position.x+=hit*Math.sin(36*time)
      cam.position.y-=hit*Math.sin(32*time)
      cam.rotation.z+=.27*hit*Math.sin(29*time)
    }
    const wall=g.fight?1:curve(fight/.17)
    if(wall>0&&k){
      courtView(cam,g,this.combat,wall)
      // Only a high shot next to the rail can pass through an overhanging
      // blossom cluster. Keep those foreground petals outside the lens.
      const q=local(s,cam.position,g.time)
      cam.near+=1.52*wall*curve((Math.abs(q.u)-s.w*.5+2.5)/1.6)*curve((q.y-3.8)/1.3)
    }
    if(!g.fight)clearTraversal(cam,g)
    cam.updateMatrixWorld()
    if((moved||t.pitch||zoom||g.fight||fight>.001)&&(this.viewTime<=0||!g.fight&&fight<=.001)&&!g.finished)keepInFrame(cam,g,fight)
    cam.updateProjectionMatrix()
  }
}
