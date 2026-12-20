// Values are relative to the authored shot. A change to the standard lens
// also follows the player into a swing or duel, where it can be fine-tuned.
export const cameraSpec={
  fov:['Field of view (°)',52,42,78,.5],
  distance:['Chase distance (m)',3.39,2.55,5.6,.01],
  height:['Chase height (m)',2.43,1.5,3.8,.01],
  lateral:['Shoulder offset (m)',0,-.85,.85,.01],
  pitch:['Pitch offset (°)',0,-9,9,.1],
  follow:['Follow speed',1,.45,2.8,.05],
  verticalFollow:['Vertical follow speed',1,.5,2.5,.05],
  sway:['Traversal sway',1,0,1.8,.05],
  shake:['Impact shake',1.65,0,2.5,.05],
  kick:['Landing kick',1.4,0,2.5,.05],
  swingFov:['Swing field of view (°)',56.5,46,78,.5],
  swingDistance:['Swing distance (m)',4.02,3.12,6,.01],
  swingHeight:['Swing height offset (m)',0,-.9,1.2,.01],
  swingLateral:['Swing shoulder offset (m)',0,-.85,.85,.01],
  swingFollow:['Swing follow speed',1,.5,2.4,.05],
  swingLead:['Vertical lead',1,0,1.8,.05],
  duelFov:['Duel field of view (°)',58,47,76,.5],
  duelDistance:['Duel distance (m)',3.72,3,5.5,.01],
  duelHeight:['Duel height (m)',2.83,1.9,4,.01],
  duelLateral:['Duel shoulder offset (m)',.74,-.36,1.7,.01]
}

export const cameraLook=Object.fromEntries(Object.entries(cameraSpec).map(([key,row])=>[key,row[1]]))
