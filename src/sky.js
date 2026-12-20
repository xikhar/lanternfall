import * as T from 'three'
import {Batch} from './batch.js'
import {house,roof} from './roofs.js'
import {string,rail} from './kit.js'
import {settlements} from './valley-town.js'

export {sky} from './valley-air.js'

export function backdrop(scene,mats){
  const group=new T.Group()
  group.name='Yulan valley'
  const locations=[
    [-22.3,-13.91,-13.72,11.2,14.8,2,.51],
    [23.61,-13.37,-15.42,12.1,14,2,-.65]
  ]
  const jade=mats.jade.clone()
  jade.uniforms={...mats.jade.uniforms,power:{value:.52},gloss:{value:.064}}
  const close=new Batch({...mats,jade},9064)
  for(const [x,y,z,w,l,n,t] of locations){
    close.frame(x,y,-z,t,()=>{
      close.box('wood',0x391a15,0,1.82,0,w,3.74,l)
      close.box('wood',0x713222,0,3.64,0,w+2.07,.21,l+1.96)
      close.frame(0,3.7,0,0,()=>house(close,w*.932,3.7,l*.946,1,1))
      close.frame(0,3.7,0,Math.PI/2,()=>rail(close,-l*.5-.77,0,-w*.5-.63,w+1.27,.98,1))
      const u=-Math.sign(x)*(w*.468+1.44),v=l*.474+1.57
      string(close,u,n*3.7-.28,v,4,.208)
      const cap={w:w*.83+3.13,l:l*.79+2.52,fold:w*.158}
      const top=3.7*n+2.76
      close.box('wood',0x471b14,0,top-.81,0,w*.68,1.93,l*.59)
      for(const sign of [-1,1]){
        const side=sign*(w*.34+.07)
        close.box('wood',0x281414,side,top-.66,0,.18,.29,l*.63)
        for(let i=-3;i<=3;i++)close.box('wood',0x351b14,side,top-.81,i*l*.089,.18,1.79,.17)
      }
      close.frame(0,top+cap.fold,-cap.l*.5,0,()=>roof(close,cap,1))
    })
  }
  const flank=close.finish('Silk quarter')
  // These roofs sit below the bright ridge. The western house catches the
  // blue key and its opposite is in the shadow cast by the starting roof.
  for(const m of flank.children){
    const {position,color}=m.geometry.attributes,lamp=m.material===mats.light
    for(let i=0;i<position.count;i++){
      const right=position.getX(i)>0
      const scale=m.isPoints?.046:lamp?.134:right?.25:1
      color.setXYZ(i,color.getX(i)*scale,color.getY(i)*scale*(lamp?.64:1),color.getZ(i)*scale*(lamp?.43:1))
    }
  }
  group.add(flank)
  settlements(group,mats,locations,flank)
  scene.add(group)
  return group
}
