// One saved journey and permanent discoveries. The entire profile stays in this browser.
const KEY='lanternfall.profile.1'
const defaults=()=>({level:2,muted:false,calm:false,slow:false,hints:true,capture:true,sensitivity:1,travel:0,cranes:[],best:null,checkpoint:null})
export function clockText(seconds){
  const sec=Math.max(0,Math.floor(seconds||0))
  return Math.floor(sec/60)+':'+(sec%60).toString().padStart(2,'0')
}
export class Profile{
  constructor(persist=true){
    this.persist=persist
    let state
    try{if(persist)state=JSON.parse(localStorage.getItem(KEY))}catch{this.persist=false}
    this.loaded=!!state
    this.data={...defaults(),...state}
    if(![0,1,2].includes(this.data.level))this.data.level=2
    if(!Array.isArray(this.data.cranes))this.data.cranes=[]
    this.data.travel=Number.isInteger(this.data.travel)?this.data.travel:0
  }
  write(){
    try{if(this.persist)localStorage.setItem(KEY,JSON.stringify(this.data))}catch{this.persist=false}
  }
  save(snapshot){
    this.data.travel=Math.max(this.data.travel,snapshot.index)
    this.data.cranes=[...new Set([...this.data.cranes,...snapshot.seals])]
    this.data.checkpoint=snapshot
    this.write()
  }
  begin(game){
    this.data.checkpoint=null
    this.write()
    game.reset()
  }
  travel(game,index){
    if(index>this.data.travel||!game.route[index])return false
    const won=game.route.slice(0,index).filter(s=>s.duel).map(s=>s.id)
    game.reset({version:1,index,opened:won,wins:won.length,flame:100,revisit:true})
    this.save(game.save())
    return true
  }
  win(game){
    this.data.travel=game.index
    this.data.cranes=[...new Set([...this.data.cranes,...game.seals])]
    this.data.checkpoint=null
    if(!game.revisit&&(!this.data.best||game.elapsed<this.data.best))this.data.best=game.elapsed
    this.write()
  }
}
