import {MathUtils,Skeleton,Vector3} from 'three'

// Metres along the head joint. The live armature, face shader coordinates
// and expression keys all stay in the same space as the original scan.
export const courierDrop=.024,keeperDrop=.020

// The bell helmet replaces the portrait and retains its measured rim.
export function headDrop(actor){
  return !actor.keeper?courierDrop:actor.regalia?.id===2&&!actor.base?0:keeperDrop
}

export function portraitPoint(actor,out,y=0){
  return actor.bone('Head').localToWorld(out.set(0,y-headDrop(actor),0))
}

// Raise the inside facing at the base of the V. The ends vanish beneath
// the crossed lapels. Leave the shoulders and the back of the neck alone.
const smooth=MathUtils.smoothstep
const fold=(x,y,z)=>(1-smooth(Math.abs(x),.012,.09))*smooth(y,1.35,1.427)*
  smooth(-z,.005,.061)*(1-smooth(-z,.095,.132))
function fitFacing(mesh){
  const geo=mesh.geometry=mesh.geometry.clone()
  const {position,normal}=geo.attributes
  const lift=new Vector3(0,.031,.006),p=new Vector3(),n=new Vector3(),slope=new Vector3()
  const e=.0001
  for(let i=0;i<position.count;i++){
    const {x,y,z}=p.fromBufferAttribute(position,i)
    const t=fold(x,y,z)
    if(!t)continue
    p.addScaledVector(lift,t)
    position.setXYZ(i,p.x,p.y,p.z)
    // Apply the inverse transpose of the local deformation to the packed
    // source normal, preserving the crease and the stitched edge.
    slope.set(fold(x+e,y,z)-t,fold(x,y+e,z)-t,fold(x,y,z+e)-t).divideScalar(e)
    n.fromBufferAttribute(normal,i)
    n.addScaledVector(slope,-n.dot(lift)/(1+slope.dot(lift))).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
  }
}

// The rolled collar shares up to 94% head weight. Moving the joint alone
// would collapse the shoulder. Only the portrait and attached pieces need
// a new inverse bind. The scan's own weight gradient anchors the lower
// neck to the chest, while the jaw and hair translate as a unit.
export function fitPortrait(root,keeper,chains=[]){
  const palettes=new Map()
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    if(mesh.name==='Moth_Doublet'||mesh.name==='Heron_Doublet')fitFacing(mesh)
    const {assemblyLayer:layer,isHair}=mesh.userData
    if(layer!=='Skull'&&layer!=='Mask'&&!isHair&&
      !/^(Moth|Heron)_(Hair|Visor|Lining)$/.test(mesh.name))return
    const skin=mesh.skeleton
    let fitted=palettes.get(skin)
    if(!fitted){
      const i=skin.bones.findIndex(b=>b.name==='Head')
      if(i<0)return
      const inverses=skin.boneInverses.slice()
      inverses[i]=inverses[i].clone()
      inverses[i].elements[13]-=keeper?keeperDrop:courierDrop
      fitted=new Skeleton(skin.bones,inverses)
      palettes.set(skin,fitted)
    }
    mesh.skeleton=fitted
    if(layer==='Skull'){
      for(const {chain} of chains){
        if(chain.bone.name==='Head')chain.bind=fitted.boneInverses[fitted.bones.indexOf(chain.bone)]
      }
    }
  })
}
