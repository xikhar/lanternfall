// Source clocks are in frames at 24 Hz. Sweeps describe the moving edge
// through empty air. Only an event from the actual encounter may shed
// sparks, lift debris, or press two weapons together.
import {Color,Vector3} from 'three'
import {maulContact} from './iron-pose.js'

const color=n=>new Color(n)
const amber=color(0xff9e49),silver=color(0xd2f6ff),pearl=color(0xffebc5)
const sparks=[0xffbc76,0xffab60,0xffe6b8,0xffab63,0xff9854,0xff7c27].map(color)
const brass=[0xff8737,0xffc65e,0xff751f,0xff912f,0xffd991,0xff6027].map(color)
const moth=[0x9da5e9,0xbfcaf4,0xdfb4e2,0xc7b9ff,0x7fa9d6].map(color)

// Each sweep is [first frame, last frame, light, lifetime, width, filament].
// A glint is [first frame, last frame, initial and final edge fraction, gain].
// Contact profiles follow the shared strike index. A hold ends on release.
export const duets={
  SilkMoth:{
    contacts:[
      {power:.39,count:7,cold:true,hold:24},
      {power:.72,count:37,rays:19,hold:54},
      {power:1.12,count:72,rays:38},
      {cloth:true}
    ],
    courier:[[10,15.4,.44],[36,42,.82,.137,.85,.23],[68,74.3,.68,.11,.79]],
    left:[[9,15.7,.48],[69,75,.67,.106,.91]],
    right:[[36,42.4,.51]],
    glint:[[25,30,.4,.82,.57],[49,55,.22,.74,.71]]
  },
  SilkIron:{
    contacts:[
      {power:.96,count:67,rays:37,brass:true},
      {power:1.02,count:56,rays:29,brass:true,bracer:true},
      {power:.43,count:17,brass:true}
    ],
    courier:[[30,35.8,.54],[52,58.7,.83,.136,.79],[81,85.6,.98,.114,.79,.19]],
    right:[[28,35.8,.33,.088,1.08],[59,64.1,.39,.099,1.06]],
    glint:[[76,84,.21,.87,.63]]
  },
  SilkHeron:{
    contacts:[
      {power:.98,count:66,rays:48},
      {power:1.04,count:73,rays:40},
      {power:1.16,count:85,rays:47}
    ],
    courier:[[23,30.5,.49],[52,59.4,.89,.145,.83,.24]],
    right:[[24,30.2,.38],[39,48.3,.996,.156,1.21,.34],[51,58,.31,.103,1.03]],
    glint:[[32,38,.25,.85,.6]]
  },
  ReadReed:{
    contacts:[
      {power:.79,count:44,rays:23,hold:3},
      {power:1.13,count:74,rays:69},
      {power:1.12,count:78,rays:72,hold:68},
      {power:1.09,count:69,rays:55}
    ],
    courier:[[23,30.5,.58,.085],[50,56.1,.61],[68,71.8,.39]],
    right:[[26,30.6,.36],[51,56.5,.55],[68,71.6,.56],[84,89.7,.53]],
    glint:[[0,5,.91,.69,.82],[44,50,.27,.78,.52]]
  },
  ReadMoth:{
    contacts:[
      {power:1.14,count:78,rays:45,hold:68},
      {power:.38,count:9,cold:true}
    ],
    courier:[[23,29.8,.86,.117,.81,.21],[38,44.5,.63,.096],[68,73,.46]],
    left:[[40,44.8,.48],[67,74.1,.56,.126,.88]],
    right:[[41,44.7,.3],[67,73.6,.32],[84,95,1.21,.21,1.15,.77]],
    glint:[[40,44,.18,.69,.54],[68,74,.28,.75,.78],[109,116,.42,.88,.58]]
  },
  ReadIron:{
    contacts:[
      {power:1,count:63,rays:42,brass:true},
      {power:1.14,count:75,rays:51,hold:59,brass:true},
      {power:.46,count:14,brass:true}
    ],
    courier:[[15,21.4,.78,.104,.78],[37,42.3,1.03,.166,.89,.24],[59,63,.38]],
    right:[[17,21.7,.27],[38,42.5,.39],[59,64,.34],[97,102.9,.54,.102,1.17]],
    glint:[[70,77,.51,.89,.49]]
  },
  ReadHeron:{
    contacts:[
      {power:1.04,count:61,rays:42},
      {power:1.09,count:74,rays:53,hold:69},
      {power:.43,count:12,cold:true}
    ],
    courier:[[18,24.3,.58],[55,62.3,.73,.105,.78],[69,77,.52,.105,.75]],
    right:[[19,24.6,.41],[57,62.8,.51],[68,77.3,.72,.134,1.14,.24],[84,89.2,.49]],
    glint:[[39,45,.22,.78,.6]]
  }
}

// The upward pass catches the outside of the left vambrace. Take both
// the tangent and the outward normal from this pose, including elbow flex.
function sleeveFrame(actor,point){
  const shoulder=actor?.bone?.('LUpperArm'),joint=actor?.bone?.('LForearm')
  if(!shoulder||!joint)return null
  const elbow=joint.getWorldPosition(new Vector3())
  const drag=shoulder.getWorldPosition(new Vector3()).sub(elbow).normalize()
  const normal=point.clone().sub(elbow)
  normal.addScaledVector(drag,-drag.dot(normal)).normalize()
  const across=new Vector3().crossVectors(normal,drag).normalize()
  return across.lengthSq()>.95?{normal,drag,across}:null
}

export function pairedHit(fx,g,e,point,hero,enemy){
  const profile=duets[e.pose].contacts[e.strike]
  if(!profile)return
  const face=e.face??g.p.face
  const {power,count,rays,cold,hold}=profile
  // The Moth's shoulder catches cloth. The Bell's bracer and helmet, and
  // the Heron's brass breastplate, still throw filings on a body check.
  if(profile.cloth){
    fx.scatter(point,face,13,.61,false,moth)
    return
  }
  const c=cold?silver:amber,basis=profile.bracer?sleeveFrame(enemy,point):null
  if(basis)fx.flare(point,brass[3],.395,.122,.63,-.27)
  else{
    fx.flare(point,c,.57*power,.125,.78,-.27)
    fx.flare(point,cold?silver:pearl,.207*power,.099,1.07,.49)
  }
  fx.spark(point,face,count,(basis?.61:.82)*power,profile.brass?brass:cold?moth:sparks,{fine:true,basis})
  if(rays){
    // The moving sword pulls some filings through the crossing. Estimate
    // its travel at the actual fraction on the blade, not at the wrist.
    const trail=fx.techniques.courier
    const sample=trail.length&&trail.samples[trail.first]
    let travel=null
    if(sample&&hero?.grip&&fx.clock-sample.stamp<.085){
      const along=hero.grip(new Vector3()).distanceTo(point)
      const sweep=point.clone().sub(sample.h).addScaledVector(sample.d,-along)
      if(sweep.lengthSq()>.0025)travel=sweep.normalize()
    }
    Object.assign(fx.heat,{face,power,strike:e.strike,rays,travel,sleeve:basis?.drag})
  }
  if(hold)fx.press={pair:g.pair,end:hold,from:e.frame??g.pair?.frame,point,hand:e.hand,c}
}

// The heavy return lands on the stone between the fighters. Pick the lower
// end of the turned barrel on the final pose even if its angle has changed.
export function maulImpact(fx,g,e,enemy,point){
  if(enemy?.sword){
    const matrix=enemy.sword.matrixWorld
    const end=maulContact(matrix,new Vector3())
    if(e.pose==='SilkIron'||end.distanceTo(point)<1.04){point.x=end.x;point.z=end.z}
  }
  const heavy=e.pose==='ReadIron'
  const kick=heavy?1:.54
  fx.slam={x:point.x,z:point.z,start:fx.clock,kick,
    cos:Math.cos(g.keeper.face),sin:Math.sin(g.keeper.face)}
  fx.spark(point,g.keeper.face,heavy?28:8,kick*.75,brass,{upward:true,fine:true})
}
