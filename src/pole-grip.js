import {curve} from './route.js'

// Both seats are measured from the original grip on the weapon, in local
// metres. Iron slides both palms toward the butt as the maul falls. Heron
// passes his open hand over the shaft while the other takes its weight.
const handOff=(f,a,b,c,d)=>curve((f-a)/(b-a))*(1-curve((f-c)/(d-c)))
export function rearSeat(pose,f){
  if(pose==='SilkIron')return -.125*handOff(f,86.5,92,97,104)
  return pose==='SilkHeron'?.5068*handOff(f,80,90,100,110):0
}
export function frontSeat(pose,f,style){
  if(pose==='SilkIron')return rearSeat(pose,f)+.4344-.3044*handOff(f,85,90,98,109)
  if(pose==='SilkHeron'&&f>=77.5&&f<=112.5)return null
  return style===2?.4344:.5068
}

// On an interrupted exchange the arms take a fraction of a second to
// settle back to guard. Bring the shaft along with them. The full take,
// including a seek in Studio, always samples the same seated hand positions.
export class GripTransition{
  constructor(){this.reset()}
  reset(){
    this.style=0;this.rear=0;this.front=null;this.weight=1
    this.active=false;this.age=1
  }
  sample(pose,frame,style,dt,live,groundedMaul=false){
    const moving=pose==='SilkHeron'||pose==='SilkIron'
    const rest=frontSeat('',0,style)
    if(moving||!live||this.style!==style){
      this.rear=rearSeat(pose,frame)
      this.front=frontSeat(pose,frame,style)
      if(groundedMaul&&pose==='SilkIron'){
        // The raw GLB measurements above remain available to the import
        // checks. With the live floor solve he slides his palms earlier,
        // after the bracer contact, and still holds the drag on release.
        this.rear=-.125*handOff(frame,58.25,63.75,102.3,111)
        this.front=this.rear+.4344-.3044*handOff(frame,58.5,63.75,102.5,111.5)
      }
      this.weight=this.front===null?0:1
      this.age=1
    }else{
      if(this.active){
        this.age=0;this.held=this.rear
        this.loose=this.front===null
        this.from=this.front??rest
      }
      if(this.age<1){
        this.age=Math.min(1,this.age+dt/.202)
        const t=curve(this.age)
        this.rear=this.held*(1-t)
        this.front=this.from+(rest-this.from)*t
        this.weight=this.loose?curve((this.age-.24)/.76):1
      }
    }
    this.active=moving;this.style=style
    return this
  }
}
