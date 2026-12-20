import {pairedPose} from './silk.js'
import {DT} from './game.js'

// A slow draw can step past the haft on either crossing cut. Play the
// tick that registered the blocked hit, easing out over the next draws.
// A stable action object preserves the mixer and the sword trail.
const crossed=new WeakMap()
function catchCross(game,events){
  const a=game.act,k=game.keeper
  if(a?.pose!=='Cross'||k?.style!==2)return game
  let view=crossed.get(a)
  if(!view){
    view=Object.create(game)
    view.act=Object.create(a)
    view.sampled=a.age
    view.act.age=a.age
    crossed.set(a,view)
  }
  const step=Math.max(0,a.age-view.sampled)
  view.sampled=a.age
  let seconds=Math.min(a.age,view.act.age+1.5*step)
  if(k.attack?.pose==='IronSweep'&&k.state==='aim'&&k.attack.age<k.attack.duration*.28){
    for(const e of events){
      if(e.type!=='block'||e.defending||e.pose!=='Cross'||e.contact?.phase==null)continue
      const missed=Math.floor((a.age-a.dur*e.contact.phase)/DT+1e-6)
      const sample=a.age-missed*DT
      if(sample>view.act.age&&sample<seconds)seconds=sample
    }
  }
  view.act.age=seconds
  view.catchLag=a.age-seconds
  return view
}

const takes=new WeakMap()

// Several fixed ticks may fit in one draw. On the draw containing a bind,
// sample the two weapons at their actual contact. Keep one presentation
// token per take so the mixer does not restart its entry blend on each hit.
// The simulation, controls, damage, camera and audio retain their own state.
export function showContact(game,events){
  const take=game.pair
  if(!take)return catchCross(game,events)
  if(take.preview||!game.keeper)return game

  let view=takes.get(take)
  if(!view){
    // Only override the two root transforms and pose clock. Everything
    // else, including live health and the final defense, stays current.
    view=Object.create(game)
    view.p=Object.create(game.p)
    view.keeper=Object.create(game.keeper)
    view.pair=Object.create(take)
    view.pair.camera={}
    view.sampled=take.frame
    takes.set(take,view)
  }
  const pose=view.pair
  const step=take.frame-view.sampled
  view.sampled=take.frame
  // Recover a missed fraction over the following draws. The release can
  // advance by at most another half-step, and never repeats a shown key.
  let f=step<0?take.frame:Math.min(take.frame,pose.frame+1.5*step)
  for(const e of events){
    if(e.pose!==take.pose||e.type!=='clash'&&e.type!=='pairHit')continue
    if(e.frame>pose.frame&&e.frame<=take.frame)f=e.frame
  }
  pose.frame=f
  pose.t=f/120
  pose.age=f/24
  if(f<take.frame){
    pairedPose(pose,view.p,view.keeper)
    view.grounded=view.p.y<=game.section.y+.008
  }else{
    for(const k of ['x','y','z','face']){
      view.p[k]=game.p[k]
      view.keeper[k]=game.keeper[k]
    }
    view.grounded=game.grounded
  }
  return view
}
