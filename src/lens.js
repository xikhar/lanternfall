import {angleDelta,clamp,curve,dist,facing,ground,local,mix} from './route.js'

// The two meters between the weapon hands are only part of the shot. These
// tracks also fit the gate aperture and the braziers in the reference films.
// A take turns with the pair, even when the duel starts beside a rail.
// Entries are the source frame, boom radius, eye, azimuth, downward pitch,
// vertical field of view and lateral travel from the opening midpoint.
export const courtStages={
  SilkChain:{yaw:.54,half:.92},
  SilkWhirl:{yaw:.54,half:.92},
  SilkPlunge:{yaw:.54,half:.916},
  SilkMoth:{yaw:1.08,half:1.31},
  SilkIron:{yaw:1.59,half:1.43},
  SilkHeron:{yaw:1.38,half:1.53},
  ReadReed:{yaw:.54,half:.92},
  ReadMoth:{yaw:1.51,half:1.31},
  ReadIron:{yaw:1.48,half:1.43},
  ReadHeron:{yaw:1.27,half:1.53}
}
const lenses={
  ReadMoth:[
    [0,2.35,1.501,-0.012,0.234,59.05,-0.116],
    [18,2.49,1.623,0.016,0.23,56.91,0.104],
    [31,2.639,1.73,0.085,0.227,54.64,0.421],
    [48,2.518,1.596,0.146,0.225,55.67,0.554],
    [60,2.514,1.602,0.135,0.223,55.62,0.597],
    [71,2.62,1.627,0.133,0.228,55.64,0.692],
    [86,2.787,1.689,0.061,0.23,55.55,0.425],
    [99,2.626,1.668,0.014,0.226,56.26,0.002],
    [109,2.637,1.639,-0.022,0.229,57.21,0.126],
    [120,2.708,1.599,-0.035,0.229,57.6,0.074]
  ],
  ReadIron:[
    [0,3.026,2.005,-0.004,0.26,57.39,-0.142],
    [18,3.546,2.237,-0.023,0.265,56.74,-0.199],
    [31,3.732,2.341,-0.036,0.271,55.33,-0.143],
    [48,3.87,2.36,-0.068,0.27,54.95,-0.083],
    [60,3.958,2.379,-0.078,0.271,55.22,-0.12],
    [71,3.802,2.289,-0.089,0.265,55.05,-0.079],
    [86,3.635,2.253,-0.111,0.266,55.16,-0.022],
    [99,3.807,2.442,-0.124,0.276,55.94,0.07],
    [109,3.434,2.269,-0.123,0.266,55.16,-0.048],
    [120,3.497,2.326,-0.147,0.277,56.92,0.103]
  ],
  ReadHeron:[
    [0,2.877,1.761,0.001,0.233,56.28,-0.224],
    [18,3.158,1.871,-0.062,0.211,54.77,-0.02],
    [31,3.365,1.815,-0.149,0.171,51.19,0.314],
    [48,3.662,1.579,-0.277,0.107,47.3,0.301],
    [60,3.678,1.484,-0.302,0.077,46.04,0.302],
    [71,3.476,1.335,-0.319,0.053,44.99,0.343],
    [86,3.714,1.368,-0.392,0.052,47.26,0.368],
    [99,3.701,1.351,-0.417,0.052,47.07,0.386],
    [109,3.609,1.361,-0.409,0.051,46.14,0.371],
    [120,3.713,1.42,-0.426,0.057,46.86,0.403]
  ],
  SilkMoth:[
    [0,2.463,1.403,0.003,0.202,54.51,-0.299],
    [12,2.838,1.443,-0.145,0.167,50.77,-0.055],
    [22,2.843,1.365,-0.264,0.127,48.3,0.037],
    [34,3.272,1.078,-0.25,0.003,45.04,0.112],
    [49,3.244,0.735,-0.481,-0.025,42.31,0.047],
    [58,3.498,0.8,-0.465,-0.034,41.41,0.042],
    [71,3.823,0.753,-0.321,-0.043,39.45,0.131],
    [84,3.606,0.614,-0.36,-0.119,41.64,0.354],
    [91,3.289,0.613,-0.3,-0.078,39.99,0.505],
    [100,2.93,0.772,-0.082,-0.051,41.56,1.035],
    [110,2.726,0.756,-0.05,-0.064,42.48,1.173],
    [120,2.69,0.743,-0.067,-0.059,42.75,1.248]
  ],
  SilkIron:[
    [0,3.002,2.059,-0.012,0.267,58.36,-0.084],
    [22,3.221,2.056,-0.024,0.25,56.29,-0.011],
    [35,3.604,2.129,-0.034,0.245,54.76,-0.112],
    [47,3.616,2.042,-0.062,0.233,52.73,-0.134],
    [58,3.844,2.039,-0.069,0.228,52.41,-0.041],
    // Follow the point above the vault, then lower to the courier's
    // shoulder as she withdraws the guard from Iron's sleeve.
    [71,3.984,2.11,-0.096,0.213,51.89,-0.187],
    [76,4.016,2.067,-0.106,0.189,52.45,-0.122],
    [83,3.936,1.899,-0.139,0.194,52,0.079],
    [93,3.796,1.549,-0.219,0.127,51.86,0.247],
    [99,3.912,1.597,-0.239,0.131,51.65,0.226],
    [107,4.421,1.986,-0.198,0.181,49.44,0.173],
    [120,5.239,2.563,-0.188,0.224,49.06,0.212]
  ],
  SilkHeron:[
    [0,2.946,1.855,-0.005,0.242,56.68,-0.095],
    [18,2.947,1.912,0.002,0.244,56.22,-0.146],
    [30,3.219,1.997,-0.042,0.247,56.02,-0.032],
    [42,3.495,2.008,-0.121,0.239,54.37,0.018],
    [50,3.532,1.904,-0.16,0.198,52.98,-0.037],
    [61,3.289,1.395,-0.137,0.113,51.46,-0.066],
    [71,2.557,1.116,0.131,0.048,51.52,0.392],
    [81,2.473,1.131,0.117,0.056,53.73,0.791],
    [97,2.721,1.165,0.009,0.048,51.85,0.666],
    [111,2.905,1.22,-0.04,0.051,51.55,0.814],
    [120,2.91,1.163,-0.061,0.046,51.25,0.802]
  ]
}

// Hermite interpolation keeps the dolly and the tilt continuous through
// an authored contact. The first and last keys settle into the live view.
function lensAt(keys,t,out){
  let j=1
  while(j<keys.length-1&&t>keys[j][0])j++
  const a=keys[j-1],b=keys[j],p=keys[j-2]||a,q=keys[j+1]||b
  const dt=b[0]-a[0],u=clamp((t-a[0])/dt),v=1-u
  for(let k=1;k<=6;k++){
    const da=p===a?0:(b[k]-p[k])/(b[0]-p[0])
    const db=q===b?0:(q[k]-a[k])/(q[0]-a[0])
    out[k]=mix(a[k],b[k],curve(u))+u*v*dt*(v*da-u*db)
  }
}
const shotKeys=new Float64Array(7)
export function takePadding(aspect,side=true){
  return 27*clamp((1.38-aspect)/.84)+(side?12*curve((.74-aspect)/.3):0)
}
export function pairedLens(g,aspect,out){
  const q=g.pair,s=g.section,stage=courtStages[q.pose]
  if(!stage||!q.origin)return q.camera
  const centerX=q.origin.x+q.s*stage.half
  const centerZ=q.origin.z-q.c*stage.half
  const u=(centerX-s.x)*s.cos+(centerZ-s.z)*s.sin
  const v=(centerX-s.x)*s.sin-(centerZ-s.z)*s.cos
  const offset=angleDelta(s.yaw+stage.yaw,q.face)
  // Preserve performer scale as the rear wall approaches. A short dolly
  // with a wider lens keeps the gate from filling the whole background.
  const gate=Math.max(4,s.l-1.44-v)
  // The original Reed camera already describes the aerial and spinning
  // moves. Line up its opening view, then roll off this small correction
  // as the lens pans out past the gate. Push in on Reed's return stroke.
  if(!lenses[q.pose]){
    const source=q.camera
    const line=clamp(Math.atan2(-u,gate)-offset,-.09,.09)
    const turn=line*(1-curve((Math.abs(offset)-.08)/.41))*(1-curve((q.frame-9)/22))
    const dx=source.x-centerX,dz=source.z-centerZ,co=Math.cos(turn),sn=Math.sin(turn)
    const bind=q.pose==='ReadReed'?curve((q.frame-9)/22):0
    out.x=centerX+dx*co-dz*sn
    out.z=centerZ+dx*sn+dz*co
    out.y=source.y
    out.face=source.face+turn
    out.pitch=source.pitch+.035*bind
    out.fov=source.fov-4.3*bind
    return out
  }
  lensAt(lenses[q.pose],q.frame,shotKeys)
  // A defender can intercept the courier in the entry lane, before the
  // two have turned broadside. Allow a longer orbit around that bind.
  const read=q.pose.startsWith('Read')
  const arc=read ? .36 : .142
  const match=1-curve((Math.abs(offset)-(read ? .47 : .08))/.56)
  const scale=mix(1,clamp(gate/12.31,.83,read?1.27:1.13),match)
  const shift=clamp(Math.atan2(-u,gate)-offset,-arc,arc)*match
  const yaw=q.face-stage.yaw+shotKeys[3]+shift
  // In portrait mode pull back on the same axis so the wide maul swing
  // and the two outside feet remain in shot, including the Studio preview.
  const tangent=Math.tan(shotKeys[5]*Math.PI/360)/scale
  const fov=360/Math.PI*Math.atan(tangent)
  const horizontal=Math.tan((fov+takePadding(aspect))*Math.PI/360)*aspect
  const crop=clamp((16/9)*tangent/Math.max(.18,horizontal)-1,0,1.92)
  const maul=q.pose==='SilkIron'?1-curve((q.frame-23)/15):0
  const settle=q.pose==='SilkIron'?curve((q.frame-80)/11)*(1-curve((q.frame-99)/11)):0
  const pull=1+Math.max(0,crop-.19)*(.99-settle*.416)+maul*Math.min(.22,crop*.84)
  const close=read ? curve((q.frame-6)/22)*(q.pose==='ReadHeron' ? .078 : .051) : 0
  const radius=shotKeys[1]*scale*pull*(1-close)
  const side=shotKeys[6]+.19*settle*curve((.97-aspect)/.46)
  out.x=centerX-Math.sin(yaw)*radius+Math.cos(yaw)*side
  out.z=centerZ+Math.cos(yaw)*radius+Math.sin(yaw)*side
  out.y=q.origin.y+shotKeys[2]
  out.face=yaw
  out.pitch=Math.atan(Math.tan(shotKeys[4]+.38*close)/(scale*pull))
  out.fov=fov
  return out
}

// Follow the planted hand through the glide, then lift with the first
// stride. The runner can leave the center of the ramp or cross a roof rib.
// Measure the floor underneath the camera as well as beneath her heel.
export function slideLens(g,cam,calm,cover){
  const a=g.act,s=g.section,p=g.p
  if(!a?.slide||a.station!=null||g.flight||g.fight||calm)return
  const t=clamp(a.age/a.dur)
  const w=curve(t/.30)*(1-curve((t-.62)/.37))*(1-cover)
  if(!w)return
  const q=local(s,cam.position,g.time)
  const room=s.kind==='ship'?1.85:s.kind==='split'?0:s.w*.5-.71
  const offset=.28*w*curve((room-Math.abs(q.u))/.75)*clamp(cam.aspect,.36,1)
  const pull=w*clamp(dist(p,cam.position)-2.54,0,.58)
  const cs=Math.cos(cam.rotation.y),sn=Math.sin(cam.rotation.y)
  cam.position.x+=cs*offset-sn*pull
  cam.position.z-=sn*offset+cs*pull
  cam.fov-=w*4.5
  const b=local(s,cam.position,g.time)
  const floor=ground(s,b.u,clamp(b.v,0,s.l),g.time,b.y).y
  const target=Math.max(p.y+.94,floor+.68)
  cam.position.y=mix(cam.position.y,target,w)
  const pitch=Math.atan2(p.y+.67-target,dist(p,cam.position))
  cam.rotation.x=mix(cam.rotation.x,pitch,w)
}

// Track the line of action as the two fighters close. At fighting distance
// an orbit around their midpoint keeps both sword hands in view. At the
// entrances use the courier's shoulder so the player can still steer in.
export function courtLens(g,cam,weight,calm,frame){
  const p=g.p,k=g.keeper
  const gap=dist(p,k)
  const close=1-curve((gap-2.55)/3.74)
  const portrait=curve((1.26-cam.aspect)/.86)
  const angle=mix(.68,.18,curve((gap-1.3)/6))
  const style=k.style||0
  const size=style===2?1:style===3?.50:style===1?-.19:0
  // Leave a forward component when closing on a short-range keeper.
  // A full side track during an approach can turn a held input into an orbit.
  const approach=!g.act&&g.grounded?curve(((g.speed||0)-1.6)/2.4):0
  const face=facing(p,k)
  const gate=ground(g.section,0,g.section.l-1.44,g.time)
  const toward=facing({x:(p.x+k.x)*.5,z:(p.z+k.z)*.5},gate)
  const delta=angleDelta(toward,face)
  // Let the gate anchor the back of the shot as the player circles.
  // Ease out of that alignment when it would hide one fighter behind the
  // other. A manual orbit is applied after this automatic heading.
  const aligned=1-curve((Math.abs(delta-1.35)-1.25)/.47)
  const side=mix(1.26,clamp(delta,.61+.08*size,1.68),aligned*.94)
  const profile=mix(angle,Math.max(.58,side-.08*portrait-.09*Number(calm)-.15*approach),close)
  const height=p.y-g.section.y
  const air=clamp(height/1.15)
  const raised=clamp((k.y-g.section.y)/.8)
  const orbit=3.52+.51*size+.28*curve((gap-1.4)/1.7)+.32*air+.47*portrait
  const eye=1.71+.44*size+.39*air+.26*raised
  const target=1.02+.20*size+.34*air+.27*raised
  const w=weight*close
  frame.yaw+=angleDelta(frame.yaw,face-profile)*weight
  frame.range=mix(frame.range,mix(3.72,orbit,close),weight)
  frame.fov=mix(frame.fov,mix(58,46.5+6*air+4*raised+11*portrait,close),weight)
  frame.height=mix(frame.height,mix(2.83,eye-height,close),weight)
  frame.pitch=mix(frame.pitch,mix(.303,Math.atan2(eye-target,orbit),close),weight)
  frame.shift=mix(frame.shift,mix(.74,0,close),weight)
  frame.focus=.48*w
  frame.follow=mix(7.8,6.28,close)
  if(g.act?.pose==='PetalStorm'){
    const f=g.act.frame??(30+24*g.act.age)
    const gather=curve((f-34)/29)
    const cross=curve((f-72)/13)*(1-curve((f-92)/16))
    const finish=curve((f-89)/17)
    const amount=weight*curve((f-30)/7)*(1-curve((f-109)/11))
    // A diving keeper can land a single stride away. Finish the orbit
    // broadside to the two chests so the crossing cut stays between them.
    const inside=curve((1.68-gap)/.50)*curve((f-54)/13)
    const width=4.4-.42*gather+.48*cross-.16*finish+.47*size+.44*portrait-.42*inside
    const y=2.24-.38*gather-.14*cross+.49*size
    const aim=1.14+.17*cross-.19*finish+.19*size
    const side=mix(mix(1.27,clamp(delta+.22,.92,1.58),aligned),1.53,inside)-.07*portrait
    // Iron holds the maul a full arm's length toward the camera.
    // Look past its barrel before the two strokes cross at chest height.
    const clearMaul=style===2 ? .23*curve((f-54)/26) : 0
    frame.yaw+=angleDelta(frame.yaw,face-side+clearMaul)*amount
    frame.range=mix(frame.range,width,amount)
    frame.height=mix(frame.height,y-height,amount)
    frame.pitch=mix(frame.pitch,Math.atan2(y-aim,width),amount)
    frame.fov=mix(frame.fov,49+3.2*cross+9*portrait,amount)
    frame.focus=mix(frame.focus,.47,amount)
    frame.follow=mix(frame.follow,8.1,amount)
  }
  return frame
}
