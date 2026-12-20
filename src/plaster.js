import * as T from 'three'

// The albedo carries the lime, chalk and exposed aggregate. The auxiliary
// texture stores local height variation (R) and signed tangent slopes (GB).
// Reuse the global material so light, weather and camera changes stay live.
export async function buildPlaster(mats) {
  const material=mats.plaster
  const loader=new T.TextureLoader()
  const [albedo,atlas]=await Promise.all(
    ['limewash','limewash-slope'].map(key=>loader.loadAsync('textures/'+key+'.webp')))
  for(const tex of [albedo,atlas]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.anisotropy=8
  }
  albedo.colorSpace=T.SRGBColorSpace
  const u=material.uniforms
  u.albedo.value=albedo
  u.atlas.value=atlas
  u.reference.value.set(.44737,.34574,.24304)
  u.richness.value=.96
  u.size.value=.512
  u.relief.value=.81
  u.power.value=.89
  u.gloss.value=.041
  return material
}
