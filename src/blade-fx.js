import * as T from 'three'
import {clamp, curve, mix, seed, PI, TAU} from './route.js'
import {moves,silkBeats,track} from './choreography.js'
import {actionTime} from './performance.js'
import {LightStrokes, PetalCloud, Crescent, WeaponCue} from './blade-batch.js'
import {Techniques,attackInk,keeperInk} from './blade-techniques.js'
import {deflection,strikeFrame} from './blade-contact.js'
import {PressureSpray} from './blade-wave.js'
import {duets,pairedHit,maulImpact} from './blade-duets.js'
import {PetalStorm,petalTarget} from './blade-storm.js'
import {effectsLook} from './tune/effects.js'

const color = hex=>new T.Color(hex)
const bronze=color(0xffa443), gold=color(0xffda83), white=color(0xfff3d3)
const fire=color(0xff6327), star=color(0xc6fcff), rose=color(0xff90b6)
const cherry=color(0xff74a4),shell=color(0xffcbd4)
const reflection=color(0xff77a8)
const blossoms=[0xff9cb6,0xffbfd2,0xffe0e9,0xffa7ca,0xffebfa,0xffceda].map(color)
const sparkHues=[0xff7320,0xffa635,0xff5813,0xffc466,0xff8420,0xff571a].map(color)
const silkHues=[0xff954a,0xffb469,0xff8a4a,0xffd59a,0xffbc8e,0xffa884].map(color)
const petalHues=[rose,star,rose,gold,rose]
const keeperHues=keeperInk.map(c=>[c,c,c,gold,bronze,fire])
const powers={Cut:.91,Return:1.04,Finish:1.39,Cross:1.01,Riposte:1.29,Rising:1.14,Plunge:1.27,Whirl:1.2,WhirlL:1.2,Rush:1.17}
const v=()=>new T.Vector3()

export class BladeFX{
  constructor(scene,spill=null){
    this.root=new T.Group()
    this.root.name='Petalblade'
    this.root.renderOrder=5
    scene.add(this.root)
    // The tether and the duel never run together. Share its point light so
    // a first parry doesn't trigger new material programs on skinned actors.
    this.spill=spill
    this.originalColor=new T.Color()
    this.light=new LightStrokes(this.root,432,'edgeGlint')
    this.petals=new PetalCloud(this.root)
    this.spray=new PressureSpray(this.root)
    this.weaponCue=new WeaponCue()
    this.techniques=new Techniques(this)
    this.crescents=[new Crescent(this.root),new Crescent(this.root)]
    this.point=v()
    this.aux=v()
    this.burst=v()
    this.particles=[]
    this.flashes=[]
    const rng=seed(77461)
    this.orbits=Array.from({length:288},()=>({
      a:TAU*rng(),w:1.76+rng()*1.14, jitter:rng()-.5,
      z:rng()-.5, width:.026+.048*rng(), seed:TAU*rng(),
      spin:3.3+rng()*5.4, color:blossoms[Math.floor(rng()*blossoms.length)]
    }))
    this.reset()
  }
  reset(){
    this.preview=false
    this.restoreLight()
    this.game=this.hero=this.enemy=this.alarm=null
    if(this.heat&&this.spill)this.spill.intensity=0
    this.heat=null
    this.press=this.slam=null
    this.rng=seed(8969)
    this.clock=0
    this.cast=null
    this.bloom=null
    this.flashes.length=0
    this.particles.length=0
    this.root.visible=false
    this.light.count=this.petals.count=this.spray.count=0
    this.techniques.clear()
    for(const m of this.root.children)m.visible=false
  }
  dispose(){
    this.reset()
    this.root.removeFromParent()
    this.root.traverse(o=>{
      o.geometry?.dispose()
      o.material?.dispose()
    })
    this.root.clear()
  }
  flare(p,c,width,duration,strength=1,angle=0){
    this.flashes.push({p:p.clone(),c,width,duration,strength,angle,start:this.clock})
  }
  // A blade collision sheds three distinct sizes of incandescent metal.
  // Pop the first few streaks out on contact. This makes the direction read
  // even when the game briefly slows time for a perfect deflection.
  spark(point,face,count,force=1,ink=sparkHues,{fine=false,upward=false,basis=null,linger=false}={}){
    this.heat={point,start:this.clock,energy:clamp(.25+count/125)}
    const rand=this.rng,cos=Math.cos(face),sin=Math.sin(face)
    for(let i=0;i<count;i++){
      const ray=i<count*.17, fleck=i>count*.47
      const a=rand()*TAU
      const lateral=Math.cos(a),up=Math.sin(a)*.83+.13,depth=(rand()-.63)*1.34
      const vel=v()
      if(basis){
        // Metal skips out from the struck surface, biased in the actual
        // direction of travel. Keep each launch in the outward hemisphere.
        vel.copy(basis.drag).multiplyScalar(lateral+.29)
          .addScaledVector(basis.across,up*.79)
          .addScaledVector(basis.normal,.142+.684*Math.abs(depth))
      }else vel.set(lateral*cos+depth*sin,upward?Math.abs(up)+.096:up,lateral*sin-depth*cos)
      const speed=(ray?6.4+rand()*4.5:fleck?3.2+rand()*7.46:4.1+rand()*5.02)*force
      // Slower chips hang briefly above the point of contact as the
      // plunging blade or spinning cut continues down and away from it.
      const chip=linger&&fleck&&i%3!==0
      vel.normalize().multiplyScalar(chip?.57*speed:speed)
      const trail=ray?.016+rand()*.012:fleck?.003+rand()*.006:.009+rand()*.007
      const offset=ray?trail:rand()*(fleck?.106:.055)+.012
      const pos=point.clone().addScaledVector(vel,offset)
      this.particles.push({
        mode:'spark',pos,vel,age:0,trail:trail*(chip?2.51:fine?1.43:1),
        life:ray?.083+.084*rand():fleck?.175+.328*rand():.143+.125*rand(),
        c:ink[Math.floor(ink.length*rand())],
        size:(ray?.036:fleck?.023:.032)*(.8+.48*rand())*(chip?1.02:fine?.61:1),
        hot:ray?1.52:fleck?(chip?1.27:.76)+rand()*.56:1.35
      })
    }
  }
  // During Chain the contact glows for two frames of the 24 Hz take.
  // A dense fan of cooling filaments peels away from that hot centre.
  // Loose chips continue on ballistic paths after these rays die out.
  drawRays(heat){
    heat.visibleAt??=this.clock
    const t=(this.clock-heat.visibleAt)*(heat.rays?1.44:1)
    if(t>.209)return
    const {point,face,power,sleeve}=heat
    const roll=1-curve((t-.089)/.12)
    const spill=power*(.64+.66*curve(t/.084))*(heat.rays?.77:1)
    if(sleeve){
      // Light spreads along the engraved brass while a few larger chips
      // jump clear. Keep the hottest point on the original intersection.
      for(let j=0;j<4;j++){
        this.point.copy(point).addScaledVector(sleeve,j*(.041+.014*curve(t/.047)))
        this.light.add(this.point,fire,(.49-.087*j)*roll,spill*.69,spill*.76,0,null,0)
      }
      this.light.add(point,bronze,.55*roll,spill*.37,spill*.33,0,null,0)
    }else{
      this.light.add(point,bronze,.527*roll,spill,spill*.84,0,null,0)
      this.light.add(point,silkHues[4],.637*roll,spill*.532,spill*.41,0,null,0)
    }
    const reach=(.229+4.19*t*(1-.8*t))*power*(heat.rays?.879:1)
    const burst=roll*(.507+.493*curve(t/.075))
    const count=heat.rays||84
    for(let j=0;j<count;j++){
      // Distribute the spray over a sphere so the narrow edge of a turn
      // cannot collapse all the rays into a single vertical stripe.
      const a=this.orbits[j],angle=j*2.399963+heat.strike*1.47+face+.357*a.z
      const y=(j+.5)*2/count-1,r=Math.sqrt(1-y*y)
      this.aux.set(r*Math.cos(angle),y*.88,r*Math.sin(angle))
      if(sleeve)this.aux.addScaledVector(sleeve,-.67-.49*a.z).normalize()
      else if(heat.travel)this.aux.addScaledVector(heat.travel,-.42-.38*a.z).normalize()
      const radius=reach*(1+(heat.rays?.89:.653)*a.jitter)
      const tail=(heat.rays?curve((t-.016)/.163):curve((t-.093)/.112))*radius
      this.point.copy(point).addScaledVector(this.aux,-.5*(radius+tail))
      if(sleeve)this.point.addScaledVector(sleeve,(a.z+.5)*.127)
      this.point.y-=t*t*1.87
      const amp=burst*(.537+.061*a.spin)*(heat.rays?.79:1)
      this.light.add(this.point,heat.rays?sparkHues[j%6]:silkHues[j%6],amp,(radius-tail)*.5,
        (.009+a.width*.417)*(heat.rays?.87:1),0,this.aux)
    }
  }
  scatter(point,face,count,force=1,victory=false,palette=blossoms){
    const rand=this.rng
    for(let i=0;i<count;i++){
      const a=face+(rand()-.5)*TAU
      const speed=(.62+rand()*2.29)*force
      const dir=victory?1:.5
      const x=Math.sin(a)*speed,z=-Math.cos(a)*speed
      const y=(rand()*3.12+dir-.64)*force
      const r=rand()*.41
      const pos=new T.Vector3(point.x+r*Math.sin(a),point.y+(rand()-.5)*r,point.z-r*Math.cos(a))
      this.particles.push({
        pos,vel:new T.Vector3(x,y,z),age:0,
        life:(victory?2.4:1.15)+rand()*1.17,
        c:palette[Math.floor(palette.length*rand())],spin:rand()*TAU,
        size:.042+.068*rand(),mode:victory?'victory':'petal'
      })
    }
  }
  event(e,g,hero,enemy){
    const k=g.keeper,p=g.p
    if(e.type==='spawn'||e.type==='section'||e.type==='duel'){
      this.reset();return
    }
    if(!k)return
    // A studio seek may skip several previous impacts. Give each scripted
    // event its own particle stream so the spray at this mark stays identical.
    if(silkBeats[e.pose]&&Number.isFinite(e.frame)){
      const salt=e.type==='groundHit'?1907:0
      this.rng=seed(8969+e.frame*1031+71*(k.style||0)+salt)
    }
    switch(e.type){
      case 'read':case 'silk':{
        this.bloom=null
        this.press=null
        this.techniques.clear(g.pair?.read)
        break
      }
      case 'repel':{
        this.techniques.rejected(g.pair,hero,e.contact)
        break
      }
      case 'pairHit':case 'clash':{
        if(duets[e.pose]){
          const hit=e.contact?.point?v().copy(e.contact.point):deflection(g,hero,enemy,true,e)
          pairedHit(this,g,e,hit,hero,enemy)
          break
        }
        // The opening blades can still be blending out of a live parry.
        // Subsequent meetings have an exact intersection in the clip data.
        const n=e.strike,beats=silkBeats[e.pose]
        const hit=n&&e.contact?.point?v().copy(e.contact.point):deflection(g,hero,enemy,true,e)
        const power=!n?.79:e.heavy?1.31:.91+.092*n
        const chain=e.pose==='SilkChain'&&n
        const core=chain ? .9*power : power
        this.flare(hit,bronze,.726*core,.187,1.08,.24)
        this.flare(hit,white,.33*core,.119,1.23,-.145)
        const count=!n?37:n===beats.length-1?123:e.heavy?108:60+n*9
        const face=e.face??p.face
        const linger=(e.pose==='SilkWhirl'&&n===beats.length-1)||(e.pose==='SilkPlunge'&&n===2)
        this.spark(hit,face,count,.86*power,silkHues,{fine:true,linger})
        if(linger)this.flare(hit,bronze,.427,.255,.81,-.53)
        if(chain)Object.assign(this.heat,{face,power,strike:n})
        break
      }
      case 'perfect':{
        const hit=deflection(g,hero,enemy,true,e)
        // A low hook catch happens a hand-span from the boot. Keep both
        // weapons visible through the slow portion of the deflection.
        const hook=e.pose==='ReadMoth'
        this.flare(hit,bronze,hook?.59:.91,.233,1.05,.43)
        this.flare(hit,gold,hook?.32:.49,.136,1.14,-.24)
        this.spark(hit,p.face,hook?88:114,hook?.967:1.13)
        this.scatter(hit,p.face,12,.93)
        this.bloom={point:hit,start:this.clock,rank:Math.max(1,g.bloom)}
        this.cast=null
        break
      }
      case 'surge':{
        this.techniques.surge=this.clock
        break
      }
      case 'block':{
        const hit=deflection(g,hero,enemy,false,e)
        this.flare(hit,bronze,.67,.178,1.13,-.6)
        this.spark(hit,p.face,56,.93)
        break
      }
      case 'hit':case 'hurt':{
        const received=e.type==='hurt'
        const hit=v().copy(e.where||(received?p:k))
        const face=received?k.face:p.face
        const pose=e.contact?.clip||e.pose||(received?k.attack?.pose:g.act?.pose||moves[g.act?.name])
        const style=e.style??k.style??0
        if(e.contact?.point)hit.copy(e.contact.point)
        else{
          hit.y+=pose==='Wave'?.117:1.07
          hit.x-=.14*Math.sin(face);hit.z+=.14*Math.cos(face)
        }
        const strike=e.strike??0
        if(pose==='Wave'){
          this.scatter(hit,face,17,1.05)
          this.spark(hit,face,9,.69,silkHues,{fine:true,upward:true})
          break
        }
        const power=e.guardBreak?1.39:received?(style===2?1.23:.93):(powers[pose]||1)+(strike?.11:0)
        const tint=received?keeperInk[style]:attackInk(pose,strike)
        this.flare(hit,received?fire:gold,.58*power,.191,1.18,received?-.53:.21)
        this.flare(hit,tint,.32*power,.162,.71,-.41)
        const spin=pose==='Whirl'||pose==='WhirlL'
        const count=Math.round((spin?42:53)*power*power)
        const basis=strikeFrame(g,e.contact)
        this.spark(hit,face,count,.86*power,received?keeperHues[style]:sparkHues,{basis})
        if(pose)this.techniques.impact(pose,hit,face,strike,received,style,basis)
        if(!received){
          this.scatter(hit,face,spin?7:power>1.15?24:9,power*.81)
        }
        break
      }
      case 'groundHit':{
        const point=v().copy(e.where||p)
        point.y=g.section.y+.049
        if(e.pose==='SilkIron'||e.pose==='ReadIron'){
          maulImpact(this,g,e,enemy,point)
          break
        }
        if(e.pose==='SilkPlunge'){
          // In the side view the landing lifts a loose carpet of petals
          // under the boots. Leave the crossing sparks above it visible.
          point.lerp(p,.516);point.y=g.section.y+.059
          this.scatter(point,p.face,63,.91)
          break
        }
        const plunge=e.pose==='Plunge',iron=e.pose==='IronSmash'
        const face=plunge?p.face:k.face
        const count=plunge?43:iron?58:71
        this.spark(point,face,count,iron?1.14:.92,plunge?petalHues:silkHues,{fine:!plunge,upward:true})
        this.scatter(point,face,plunge?64:11,plunge?1.2:1.06)
        break
      }
      case 'storm':{
        if(g.act?.pose==='PetalStorm')this.cast=new PetalStorm(g,e,this.clock)
        this.bloom=null
        break
      }
      case 'petalCross':{
        if(this.cast instanceof PetalStorm)this.cast.hit(this,k,e,enemy)
        break
      }
      case 'bloom':{
        const origin=v().copy(p)
        origin.y+=1.01
        const action=g.act?.name==='bloom'?g.act:track.Blossom
        const marker=track.Blossom.hits[0][1]
        const at=actionTime(action,marker),begin=actionTime(action,.089)
        const end=petalTarget(v(),enemy,k,e.face??p.face)
        end.sub(origin).clampLength(0,track.Blossom.reach).add(origin)
        const lead=clamp(.052+.017*origin.distanceTo(end),.077,.187)
        this.cast={action,origin,end,at,begin,lead,start:this.clock,face:e.face??p.face,
          rank:g.act?.count??this.bloom?.rank??1,landed:false}
        this.bloom=null
        break
      }
      case 'burstHit':{
        if(this.cast instanceof PetalStorm){
          this.cast.hit(this,k,e,enemy)
          break
        }
        const impact=petalTarget(v(),enemy,k,p.face,e)
        if(this.cast){
          this.cast.landed=true
          this.cast.end.copy(impact)
        }
        this.flare(impact,cherry,.88,.268,.65,.12)
        this.flare(impact,shell,.368,.139,.88,-.11)
        this.spark(impact,p.face,36,1.16,petalHues,{fine:true})
        this.scatter(impact,p.face,88+12*(e.power||1),1.53)
        break
      }
      case 'win':{
        const point=v().copy(k)
        point.y+=.87
        this.flare(point,white,1.16,.47,1.18,.18)
        this.scatter(point,k.face,125,1.18,true)
        this.spark(point,k.face,29)
        this.bloom=null
        break
      }
      case 'dodge':{
        if(!g.fight)break
        const point=v().copy(p)
        point.y+=.113
        this.scatter(point,e.face+PI,13,.87)
        break
      }
      case 'enemySlash':{
        if(!k.attack?.heavy)break
        const point=v().copy(k)
        point.y+=.085;point.x+=Math.sin(k.face)*1.15;point.z-=Math.cos(k.face)*1.15
        this.scatter(point,k.face,31,1.14)
        break
      }
    }
  }
  drawScatter(dt,floor){
    const time=this.clock
    if(this.heat){
      const {point,start,energy}=this.heat
      const amount=energy*(1-curve((time-start)/.218))
      if(this.spill&&!this.preview){
        this.spill.position.copy(point)
        this.spill.intensity=amount*1.17
      }
      if(this.heat.power)this.drawRays(this.heat)
      if(!amount)this.heat=null
    }
    for(let i=this.flashes.length-1;i>=0;i--){
      const a=this.flashes[i],age=(time-a.start)/a.duration
      if(age>=1){this.flashes.splice(i,1);continue}
      const radius=a.width*(.64+.4*Math.sin(PI*age))
      this.light.add(a.p,a.c,a.strength*(1-age)**1.53,radius,radius*.84,a.angle)
    }
    for(let i=this.particles.length-1;i>=0;i--){
      const a=this.particles[i]
      // The initial emission already includes a ballistic offset. Render it
      // intact even if contact falls on an unusually long simulation step.
      const launch=a.age===0
      a.age+=dt
      const t=a.age/(a.mode==='spark'?a.life*effectsLook.sparkLife:a.life)
      if(t>1){if(!this.preview)this.particles.splice(i,1);continue}
      const {pos,vel,size,spin,c,mode}=a
      if(mode==='spark'){
        const delta=launch?0:dt
        vel.y-=delta*17.5
        vel.multiplyScalar(Math.exp(-5.41*delta))
        pos.addScaledVector(vel,delta)
        if(pos.y<floor){pos.y=floor;vel.y=Math.abs(vel.y)*.49}
        this.light.add(pos,c,a.hot*(1-t*t),.008+vel.length()*a.trail,size*(1-t*.58),0,vel)
      }else{
        const rise=mode==='victory'
        const air=(this.game?.pair?.age??time)*4.6+spin
        vel.x+=dt*(.85+.74*Math.sin(air))
        vel.z+=dt*.84*Math.cos(air*.69)
        vel.y-=dt*(rise?1.65:3.78)
        vel.multiplyScalar(Math.exp(-dt*(rise?.84:1.21)))
        pos.addScaledVector(vel,dt)
        const grounded=pos.y<=floor+.018
        if(grounded){
          pos.y=floor+.018
          const drag=Math.exp(-dt*28)
          vel.x*=drag;vel.z*=drag
        }
        this.petals.add(pos.x,pos.y,pos.z,size,
          grounded?-PI*.5:spin+.62*Math.sin(air),
          grounded?0:air*.67,grounded?spin:air*.76+spin,c,1-curve((t-.63)/.37))
      }
    }
  }
  drawWake(s,w){
    const c=Math.cos(s.yaw),d=Math.sin(s.yaw)
    for(const o of this.orbits){
      const r=o.seed*3.15,t=(w.r-r)/w.v
      if(t<=0||t>.53)continue
      const q=t/.53,radial=r+t*w.v*(.56+.32*o.jitter)*(1-.97*t)
      const x=w.x+Math.cos(o.a)*radial,z=w.z+Math.sin(o.a)*radial
      const u=(x-s.x)*c+(z-s.z)*d,v=(x-s.x)*d-(z-s.z)*c
      if(Math.abs(u)>=s.w*.49||v<.1||v>s.l-.1)continue
      const y=s.y+.025+4*q*(1-q)*(.27+.43*o.z)
      this.petals.add(x,y,z,o.width*1.43,o.a+q*7,o.spin*t,o.seed+q*5,
        o.color,curve(q*8)*curve((1-q)*3.4))
    }
  }
  drawGather(g){
    const ring=this.bloom
    const elapsed=this.clock-(ring?.start??0)
    const k=g.keeper,p=g.p
    if(!ring||!g.fight||!g.bloom||!k||elapsed>.94){this.bloom=null;return}
    const face=p.face,s=Math.sin(face),c=Math.cos(face)
    const reference=ring.point,t=elapsed
    if(g.act&&g.act.name!=='parry')ring.cancel??=t
    const fade=curve((.91-t)/.48)*(ring.cancel==null?1:curve((ring.cancel+.106-t)/.106))
    if(!fade){this.bloom=null;return}
    const y0=p.y+.27+.27*(1-t),x0=p.x+s*.09,z0=p.z-c*.09
    const head=.71+7.37*t,span=2.74*curve(t/.29)
    const gather=curve((t-.033)/.226)
    const xRadius=.968,yRadius=.174,zRadius=.825
    const glow=curve((t-.11)/.121)*curve((.68-t)/.34)*fade
    const cloud=87+ring.rank*13
    for(let j=0;j<cloud+72;j++){
      const o=this.orbits[j]
      const plume=j>=cloud
      const phase=o.a+t*o.w
      const a=plume?head-span*o.a/TAU:phase+.29*Math.cos(phase)
      const h=Math.sin(a)
      const radial=1+o.jitter*(plume?.158:.34)+Math.cos(o.seed+t*3.2)*.038
      const distance=xRadius*radial*Math.cos(a),z=o.z*.38+h*zRadius
      const q=plume?gather:curve((t-.045)/(.163+o.width*1.27))
      const x=mix(reference.x,x0+distance*c+s*z,q)
      const y=Math.max(p.y+.016,mix(reference.y,y0+yRadius*radial*h+.093*Math.cos(a)+o.jitter*.23,q))
      const depth=mix(reference.z,z0+distance*s-c*z,q)
      const a0=plume?glow*(1-.7*o.a/TAU):(.56+.44*curve((h+.72)*1.11))*fade*curve((t-.044)/.14)
      this.petals.add(x,y,depth,o.width,a+o.spin*t,o.a+o.spin*t*.62-face,o.seed+o.spin*t,o.color,a0)
    }
  }
  drawLaunch(k,p,hero){
    const cast=this.cast
    const active=cast&&cast.action===this.game?.act
    if(cast instanceof PetalStorm){
      if(!cast.draw(this,p,k,hero,active)){
        this.cast=null
        for(const c of this.crescents)c.mesh.visible=false
      }
      return
    }
    // Event dispatch can cover several fixed steps in one paint. Stay on
    // the move's own clock while the wrist turns, even during hit-stop.
    if(active&&!this.preview)cast.start=this.clock-cast.action.age
    const t=cast?this.clock-cast.start:0
    if(!cast||t>cast.at+.267){
      this.cast=null
      for(const c of this.crescents)c.mesh.visible=false
      return
    }
    const {origin,end,rank,at,begin,lead}=cast
    const wind=at-lead
    const progress=cast.landed?1:clamp((t-wind)/lead)
    const drift=Math.max(0,t-at)
    if(!this.preview){
      if(t<wind){origin.copy(p);origin.y+=1.01}
      if(!cast.landed&&k&&t<=at){
        petalTarget(end,this.enemy,k,p.face)
        end.sub(origin).clampLength(0,track.Blossom.reach).add(origin)
      }
      cast.face=Math.atan2(end.x-origin.x,origin.z-end.z)
      cast.progress=progress
    }
    const face=cast.face,s=Math.sin(face),c=Math.cos(face)
    const q=curve(progress)
    const point=this.burst.lerpVectors(origin,end,q)
    const tip=hero?.tip?.(this.point)
    const xTip=tip?(tip.x-p.x)*c+(tip.z-p.z)*s:0
    const alpha=curve((t-wind+.012)/(.019+lead*.71))*curve((.239-drift)/.229)
    const scale=.75+rank*.137+.23*q+.24*curve(drift/.215)
    const forward=.76*(1-q)+.574*curve(drift/.264)
    const lateral=xTip*.42*(1-q)
    point.x+=s*forward+c*lateral
    point.z-=c*forward-s*lateral
    // The tip pulls an arc off the spinning blade. On impact it opens
    // into one long horizontal stroke across the keeper's breastplate.
    const pitch=.178*(1-q)-.038
    this.crescents[0].draw(point,face,q,scale,cherry,alpha*1.12,pitch)
    this.crescents[1].draw(point,face,q,scale*.71,shell,alpha*.31,pitch-.064*(1-q)-.018)
    this.light.add(point,cherry,alpha*.54,.69,.334,.13,null,0)
    const charge=curve((t-begin+.043)/.121)*curve((at+.083-t)/.193)
    const trail=this.techniques.courier
    if(tip)this.light.add(tip,rose,.48*charge,.21,.19,.41)
    // Fragments separate from the swept steel progressively. Thin out the
    // inner edge as the travelling burst takes over to clear both actors.
    const ring=122+rank*19
    for(let j=0;charge>.003&&trail.mesh.visible&&j<ring;j++){
      const o=this.orbits[j],age=o.a/TAU
      const band=.91+(.135+age*.285)*o.jitter
      trail.edge(this.aux,age,band)
      const spread=.052+.186*age
      const a=o.seed+t*o.spin
      this.petals.add(this.aux.x+o.z*spread,this.aux.y+Math.sin(a)*spread-.32*age*age,
        this.aux.z+Math.cos(a)*spread,o.width*.87,a,o.spin*t+o.seed,a*1.41,o.color,
        .91*charge*(1-curve((age-.46)/.54)))
    }
    // Sweep a skirt of loose petals off the hem into the travelling wake.
    const carry=curve((t-wind+.052)/.091)*curve((.26-drift)/.212)
    for(let i=0;carry>.003&&i<121+rank*28;i++){
      const o=this.orbits[i],a=o.a+o.w*t*3.24
      const h=Math.sin(a),w=Math.cos(a)*scale*(.84+o.jitter*.51)
      const delay=curve(progress-(o.z+.5)*.59)
      const z=h*.41+.17*o.z+.4*(1-q)
      const height=.36+.41*delay+.17*h+o.jitter*.53+.24*w
      this.petals.add(
        mix(origin.x,end.x,delay)+(w+lateral)*c+z*s,
        p.y+Math.max(.031,height),mix(origin.z,end.z,delay)+(w+lateral)*s-z*c,
        o.width,a,o.spin*t+o.seed,a*1.41,o.color,carry*.86)
    }
  }
  // The render studio can be frozen halfway through a strike. Rebuild the
  // buffers from this pose without sampling a new motion key or consuming
  // particles, new events or random numbers. A reset can restore the frame.
  refreshLook(){
    if(!this.root.visible||!this.game?.keeper)return
    const {courier,right,left}=this.techniques
    const strips=[courier,right,left]
    const lengths=strips.map(t=>t.length)
    this.preview=true
    for(const strip of strips)strip.preview=true
    try{this.drawFrame(0)}
    finally{
      this.preview=false
      strips.forEach((t,i)=>{t.preview=false;t.length=lengths[i]})
    }
  }
  restoreLight(){
    if(!this.tinting)return
    this.spill.color.copy(this.originalColor)
    this.spill.intensity=0
    this.tinting=false
  }
  update(g,dt,hero,enemy){
    this.restoreLight()
    if(!g.keeper){if(this.root.visible)this.reset();return}
    if(!g.fight&&!this.particles.length&&!this.cast&&!this.flashes.length&&!this.techniques.marks.length){
      this.root.visible=false;return
    }
    this.root.visible=true
    this.clock+=dt
    this.game=g;this.hero=hero;this.enemy=enemy
    this.alarm=this.weaponCue.sample(g.section,g.fight?g.keeper:null,g.p)
    this.drawFrame(dt)
  }
  drawFrame(dt){
    const {game:g,hero,enemy,alarm}=this
    const k=g.keeper,s=g.section
    if(g.fight)for(const w of g.waves){
      this.spray.draw(s,w,k.style===2)
      this.drawWake(s,w)
    }
    if(this.slam){
      const age=this.clock-this.slam.start
      if(age>1.32)this.slam=null
      else this.spray.impact(this.slam,s.y,true,this.slam.kick,age)
    }
    // Catch a narrow reflection exactly where the two edges slide under
    // pressure. It follows the live crossing until the authored release.
    const lock=this.press,f=g.pair?.frame
    if(lock&&g.pair&&lock.pair===g.pair&&f<lock.end){
      const age=f-lock.from
      const gain=curve((age-.76)/2.3)*curve((lock.end-f)/1.57)
      if(gain>0){
        const point=deflection(g,hero,enemy,true,{hand:lock.hand,contact:lock})
        const glint=gain*(.391+.164*Math.cos(age*1.53))
        this.light.add(point,lock.c,glint,.128,.091,-.64)
      }
    }else if(!this.preview)this.press=null
    this.spray.flush()
    this.techniques.draw(g,hero,enemy,alarm,this.clock)
    this.drawGather(g)
    this.drawLaunch(k,g.p,hero)
    this.drawScatter(dt,s.y+.019)
    if(!this.preview&&this.spill?.color&&this.cast instanceof PetalStorm&&this.cast.reflect(this.spill)){
      this.originalColor.copy(this.spill.color)
      this.spill.color.copy(reflection)
      this.tinting=true
    }
    this.petals.flush()
    this.light.flush()
  }
}
