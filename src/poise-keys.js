// Observed inflections from the two 24 Hz Kling studies. Time is in source
// frames. Positions are scaled to the courier rig in millimetres, rotations
// in degrees. Film landmarks, interpretation and test cases in poise.md.
//
// idle-breathe. Ear-to-eye elevation, shoulder rise, belt lift, right elbow
// sweep, wrist lift and wrist advance. One long breath, then a smaller reset.
export const rooftop=[
  [  0, 0, 0, 0, 0, 0, 0],
  [ 10, 1,-2,-2, 0,-2, 4],
  [ 18, 8, 1, 0,-1, 4, 3],
  [ 26,14, 8, 4,-2,15,-1],
  [ 36,16,13, 4,-4,24,-9],
  [ 45,17,12, 2,-4,24,-9],
  [ 54,17,10, 0,-4,20,-13],
  [ 61,15, 4,-2,-4,12,-21],
  [ 72,10, 0,-5,-1,-5,-7],
  [ 83, 5,-3,-5, 0,-9,-11],
  [ 96, 1,-5,-4, 0,-8,-5],
  [103, 0, 0,-1, 0, 0, 4],
  [110,-1,11, 5,-2,22,10],
  [115, 0,13, 6,-2,24,-6],
  [122, 1, 4, 1, 0, 3,-2],
  [129, 0, 1, 0, 1,-4,-6],
  [137, 0, 2, 1, 0, 1,-2],
  [144, 0, 0, 0, 0, 0, 0]
]

// idle-ready. Hold from the deep plant at f48. Pelvis lift, sideways load,
// shoulder pitch, lateral hilt travel, hilt height relative to belt,
// horizontal reach, weapon yaw, elevation and blade bank. The first 24
// frames of gathering play once when the courier has time to use both hands.
export const ready=[
  [ 24,  0,  0, 0,217,180,389,  8,38,18],
  [ 30, 18, -5, 1,119,221,363,  5,54,14],
  [ 36, 27, -8, 3, 74,256,353,  1,61,12],
  [ 40, 18, -6, 2, 66,254,349, -2,63,12],
  [ 48, -8, -3, 0, 64,242,347, -3,60,11],
  [ 54,-17,  2,-1, 66,228,348, -3,58,12],
  [ 60, -6,  1, 0, 64,226,352, -2,57,12],
  [ 70,  1, -4, 1, 63,234,358, -2,59,12],
  [ 77, -4, -7, 0, 55,251,359, -2,61,13],
  [ 84,-15, -9,-1, 41,255,354, -3,63,14],
  [ 91,-24, -6,-2, 35,251,346, -4,64,14],
  [ 97,-29, -3,-3, 36,253,341, -3,66,13],
  [104,-24, -1,-3, 46,258,343,  0,65,12],
  [112,-15,  2,-2, 55,247,345,  3,62,12],
  [120, -6,  4, 0, 63,231,344,  5,56,12],
  [129, 11,  4, 1, 66,217,338,  6,51,12],
  [134, 13,  3, 1, 66,218,338,  5,52,12],
  [139,  6,  0, 1, 65,229,342,  2,56,11],
  [144, -8, -3, 0, 64,242,347, -3,60,11]
]

// Periodic shape-preserving Hermite. Both the first and last sample use
// the adjacent key from across the seam. A change of sign marks a stop.
function slope(rows,index,loop,i){
  if(!index&&loop)return 0
  const last=rows.length-1,j=index===last?loop:index
  const k=j===loop?last-1:j-1
  const x=(rows[j][i]-rows[k][i])/(rows[k+1][0]-rows[k][0])
  const y=(rows[j+1][i]-rows[j][i])/(rows[j+1][0]-rows[j][0])
  return x*y<=0?0:2*x*y/(x+y)
}
export function read(rows,f,loop,out){
  let j=1
  while(j<rows.length-1&&rows[j][0]<f)j++
  const a=rows[j-1],b=rows[j],length=b[0]-a[0],t=(f-a[0])/length
  for(let i=1;i<a.length;i++){
    const from=slope(rows,j-1,loop,i),to=slope(rows,j,loop,i)
    out[i-1]=a[i]+t*t*(3-2*t)*(b[i]-a[i])+length*t*(1-t)*((1-t)*from-t*to)
  }
  return out
}
