// Stance and commitment. Angling the same charge across the body still
// spends the same balance and exposes the same opening to the keeper.
import {clamp,dist,facing,angleDelta} from './route.js'
import {track} from './choreography.js'
import {phase} from './strikes.js'

const cost={
  cut:.236,return:.26,finish:.382,rising:.34,cross:.45,
  rush:.48,whirl:.546,plunge:.574
}
const line={
  cut:'edge',return:'edge',finish:'edge',rising:'inside',cross:'inside',
  rush:'charge',whirl:'charge',plunge:'high'
}
export function settle(g,dt){
  const a=g.act
  g.breath=Math.max(0,g.breath-dt)
  if(!a||a.name==='brace'||a.name==='dodge'){
    const speed=dist(g.p,g.keeper)>3.22?1.12:a?.name==='brace'?.48:.775
    g.posture=Math.max(0,g.posture-speed*dt)
    g.noise=Math.max(0,g.noise-2.25*dt)
  }else if(a.line&&!a.hit&&!a.empty&&phase(a)>track[a.pose].hits.at(-1)[2]){
    a.empty=true
    g.posture=clamp(g.posture+.086)
  }
}
export function freshGuard(g){
  g.posture=g.breath=g.noise=0
  g.keeper.read=0;g.keeper.line=null
}
// The first valid follow-up owns the input. A chord is one command. An
// instant counter still needs a new press after the deflection.
export function mayQueue(g){
  const a=g.act
  if(g.attackBuffer>0&&g.queued)return false
  // Early in a step this becomes a moving strike. A fresh late press waits
  // for the recovery foot to land, with the same single command slot.
  if(g.counter>0||!a||a.name==='brace'||a.name==='dodge'||a.confirmed)return true
  if(a.name==='parry')return g.bloom>0
  if(a.name==='hurt')return phase(a)>.88
  if(a.name==='plunge'&&!g.grounded)return false
  // With a video-timed cut the visible follow-through begins earlier in
  // clip space. Eligibility and the reward for clean timing are separate.
  const crossed=a.source&&a.hit&&phase(a)>track[a.pose].hits.at(-1)[1]+.067
  const valid=(phase(a)>=.626||crossed)&&a.dur-a.age<=.192
  if(!valid&&a.line){
    a.rushed=true
    g.noise=Math.min(2.5,g.noise+.365)
  }
  return valid
}
export function followsBeat(a){
  if(!a?.hit||!a.line||a.rushed)return false
  const t=phase(a)
  return t>track[a.pose].hits.at(-1)[1]+.067&&t<.922
}
export function commit(g,a,q){
  const k=g.keeper
  a.line=line[a.name]
  if(!a.line){freshGuard(g);return}
  const same=k.line===a.line&&k.readUntil>g.time
  a.clean=!!q.beat&&a.name!=='plunge'&&a.line!=='charge'
  const expense=cost[a.name]*(a.clean?.575:1)
  const raw=g.posture+expense
  g.posture=clamp(raw)
  a.stretched=raw>=.973
  a.expected=(same&&k.read>=(a.line==='edge'?3:a.line==='inside'?2:1))||
    (g.noise>.7&&raw>.54)||a.stretched
  if(a.stretched)g.breath=a.dur+.415
  if(a.clean)g.noise=Math.max(0,g.noise-.55)
}
export function remember(g,a){
  const k=g.keeper
  if(a.read||!a.line)return
  a.read=true
  if(k.readUntil<g.time||k.line!==a.line)k.read=0
  k.read++;k.line=a.line;k.readUntil=g.time+1.74
}
export function canTurn(g,a){
  const p=g.p,k=g.keeper
  if(!a.line||!a.expected||!g.grounded||k.hp<=0||k.poise<=.138||k.y>g.section.y+.076)return false
  if(k.state==='stun'||k.state==='recover'||k.state==='bow'||k.state==='slash')return false
  if(k.attack.active&&phase(k.attack)>.265)return false
  if(g.time<(k.closedUntil||0)||dist(p,k)>3.06)return false
  return Math.abs(angleDelta(k.face,facing(k,p)))<1.24
}
