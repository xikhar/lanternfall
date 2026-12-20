// The bronze is inset in the deck. These are fixed world-space fittings
// under each school's stance, shared by the renderer and the boot solver.
const motifs=[
  {x:.48,z:13.635,r:1.035},
  {x:.13,z:14.28,r:1.00},
  {x:.08,z:13.16,r:.98},
  {x:1.53,z:13.92,r:.798}
]
export const brassHeight=.0032
export const motif=s=>motifs[(s.duel??1)-1]||motifs[0]
export function inlayHeight(s,u,v){
  const {x,z,r}=motif(s)
  if(Math.abs(u-x)>r*1.15||Math.abs(v-z)>r*1.15){
    const border=s.w*.344
    if(Math.abs(Math.abs(u)-border)<.047&&v>2.67&&v<s.l-2.89)return brassHeight
    return Math.abs(u)<border&&Math.min(Math.abs(v-2.67),Math.abs(v-s.l+2.89))<.047?brassHeight:0
  }
  const d=Math.hypot(u-x,v-z)/r
  if(d>.957&&d<=1||d>1.13&&d<=1.145)return brassHeight
  if(d<.184||d>.761)return 0
  const axis=Math.PI/3,q=Math.atan2(v-z,u-x)-.094
  const w=Math.abs(q-axis*Math.round(q/axis))
  return w<.075*Math.min((d-.184)/.407,(.761-d)/.17)/Math.max(.33,d/.59)?brassHeight:0
}
