import {clamp} from './route.js'
const bindings={
  KeyW:'up',ArrowUp:'up',KeyS:'down',ArrowDown:'down',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',
  Space:'jump',KeyE:'hook',KeyF:'parry',KeyQ:'burst',KeyJ:'strike',KeyK:'parry',KeyL:'burst',
  ShiftLeft:'roll',ShiftRight:'roll',KeyC:'resetView',KeyR:'retry',Escape:'pause',KeyP:'pause',KeyT:'studio',KeyM:'mute',KeyH:'hud',KeyI:'guide',KeyV:'lens'
}
const padKeys=['jump','roll','strike','burst','parry','hook','parry','strike','resetView','pause']
const actions=['jump','roll','strike','parry','hook']
const commands=['pause','mute','studio','hud','guide','retry','resetView','lens']
const activePad=()=>Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected)
const padId=p=>p.index+':'+p.id
const buttons=p=>padKeys.map((_,i)=>!!p.buttons[i]?.pressed)
export class Controls{
  constructor(canvas,ui,unlock){
    this.held=new Set();this.queue=new Set();this.sources=new Map()
    this.look={x:0,y:0};this.stick={x:0,y:0};this.usedPad=false;this.padMoving=false
    this.pressed=new Set();this.lastPad=[];this.padId=null;this.padDetached=false
    this.ui=ui;this.unlock=unlock
    this.canvas=canvas;this.pointer=null;this.inPlay=true;this.stickId=null
    this.canCapture=false;this.locked=false;this.lockPending=false
    this.sensitivity=1;this.wantsCapture=false;this.lostAt=-1e5
    this.syncLock=()=>{
      const owns=document.pointerLockElement===canvas
      if(this.locked===owns&&!this.lockPending)return
      // A fast Escape can arrive before Chrome dispatches the initial change.
      // Both change events then observe an already empty pointerLockElement.
      const was=this.locked||this.lockPending
      this.locked=owns;this.lockPending=false
      this.pointer=null;this.look.x=this.look.y=0
      if(owns&&!this.canCapture){this.release();return}
      if(owns){
        this.wantsCapture=true
        canvas.focus({preventScroll:true})
        this.ui('locked')
      }else if(was&&this.canCapture){
        this.lostAt=performance.now()
        this.clear()
        this.ui('lostPointer')
      }
    }
    document.addEventListener('pointerlockchange',this.syncLock)
    document.addEventListener('pointerlockerror',()=>this.failed())
    document.addEventListener('mousemove',e=>{
      if(!this.canCapture||document.pointerLockElement!==canvas)return
      const dx=e.movementX||0,dy=e.movementY||0
      this.look.x+=dx*.0029*this.sensitivity
      this.look.y+=dy*.00255*this.sensitivity
    })
    canvas.tabIndex=-1
    addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return
      const b=bindings[e.code]
      if(e.code==='Escape'&&performance.now()-this.lostAt<190)return
      if(e.target?.matches?.('select,input')&&e.code.startsWith('Arrow'))return
      if(b){
        if(e.target?.matches?.('button,input,select')&&(e.key===' '||e.key==='Enter'))return
        e.preventDefault()
        if(!e.repeat&&!this.pressed.has(e.code)){
          if(this.canCapture&&e.isTrusted&&['up','left','down','right','jump','hook','strike'].includes(b))
            this.capture()
          this.unlock();this.usedPad=false;this.pressed.add(e.code);this.down(e.code,b)
        }
      }
    })
    addEventListener('keyup',e=>{
      this.pressed.delete(e.code)
      this.up(e.code)
    })
    addEventListener('blur',()=>this.clear())
    canvas.addEventListener('contextmenu',e=>e.preventDefault())
    let mouseId=null
    const beginDrag=(e,id,mouse)=>{
      this.pointer={x:e.clientX,y:e.clientY,id,button:e.button,mouse,drag:e.button===1}
      canvas.setPointerCapture(id)
    }
    // Pointer events only report the first button down and last up in a chord.
    // Track each mouse button separately, even when the pointer is locked.
    canvas.addEventListener('mousedown',e=>{
      if(e.sourceCapabilities?.firesTouchEvents)return
      e.preventDefault()
      this.unlock();this.usedPad=false
      if(!this.inPlay)return
      const locked=document.pointerLockElement===canvas
      if(locked&&!this.locked)this.syncLock()
      // The click that captures the pointer must never spend a grapple.
      if(!locked&&e.button===0&&this.capture())return
      if(e.button===0)this.down('mouse0','strike')
      if(e.button===2)this.down('mouse2','parry')
      if(e.button===1){
        if(locked)this.press('resetView')
        else if(!this.pointer&&mouseId!==null)beginDrag(e,mouseId,true)
      }
    })
    addEventListener('mouseup',e=>{
      if(e.sourceCapabilities?.firesTouchEvents)return
      this.up('mouse'+e.button)
      if(!e.buttons)mouseId=null
      if(this.pointer?.mouse&&this.pointer.button===e.button)this.pointer=null
    })
    canvas.addEventListener('pointerdown',e=>{
      const mouse=e.pointerType==='mouse'
      if(mouse)mouseId=e.pointerId
      if(mouse&&(document.pointerLockElement===canvas||this.inPlay&&e.button!==1))return
      if(this.pointer||e.button===2)return
      if(!mouse){e.preventDefault();this.unlock();this.usedPad=false}
      beginDrag(e,e.pointerId,mouse)
    })
    canvas.addEventListener('pointermove',e=>{
      let p=this.pointer
      if(!p||e.pointerId!==p.id)return
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      if(p.drag||dx*dx+dy*dy>18){
        p.drag=true;p.x=e.clientX;p.y=e.clientY
        this.look.x-=dx*.005;this.look.y-=dy*.0038
      }
    })
    const stopDrag=e=>{if(e.pointerId===this.pointer?.id)this.pointer=null}
    canvas.addEventListener('pointerup',stopDrag)
    canvas.addEventListener('lostpointercapture',stopDrag)
    canvas.addEventListener('pointercancel',e=>{
      stopDrag(e)
      if(e.pointerType==='mouse'){mouseId=null;this.up('mouse0',true);this.up('mouse2',true)}
    })
  }
  capture(){
    if(!this.canCapture||!this.canvas.requestPointerLock||this.lockRejected)return false
    if(document.pointerLockElement===this.canvas||this.lockPending)return true
    this.lockPending=true
    try{
      const requested=this.canvas.requestPointerLock()
      requested?.catch(()=>this.failed())
      return true
    }catch{this.failed();return true}
  }
  failed(){
    if(!this.lockPending)return
    this.lockPending=false;this.lockRejected=true
    if(this.canCapture)this.ui('noPointer')
  }
  release(){
    this.canCapture=false;this.lockRejected=false;this.lockPending=false
    this.up('mouse0',true);this.up('mouse2',true)
    if(document.pointerLockElement===this.canvas)document.exitPointerLock()
  }
  playing(allow,tryAgain=false){
    if(!allow){this.release();return}
    this.canCapture=true
    if(tryAgain&&this.wantsCapture)this.capture()
  }
  press(b){
    if(commands.includes(b))this.ui(b)
    else this.queue.add(b)
  }
  // A physical source owns one action. Overlapping bindings share a hold, so
  // releasing a key while its mouse or pad alias is down cannot drop a line.
  down(source,b){
    if(this.sources.has(source))return
    if(commands.includes(b)){this.ui(b);return}
    this.sources.set(source,b)
    if(this.held.has(b))return
    this.held.add(b);this.press(b)
  }
  up(source,canceled=false){
    const b=this.sources.get(source)
    if(!b)return
    this.sources.delete(source)
    for(const other of this.sources.values())if(other===b)return
    this.held.delete(b)
    if(canceled){
      if(!this.queue.has(b+'Released'))this.queue.delete(b)
    }else if(actions.includes(b))this.queue.add(b+'Released')
  }
  useTouch(container){
    const stick=container.querySelector('[data-stick]')
    this.stickEl=stick
    const update=(e)=>{
      const b=stick.getBoundingClientRect()
      const x=(e.clientX-b.x)/b.width*2-1,y=(e.clientY-b.y)/b.height*2-1
      const l=Math.max(1,Math.hypot(x,y))
      this.stick.x=x/l;this.stick.y=y/l
      stick.firstElementChild.style.transform='translate('+this.stick.x*65+'%,'+this.stick.y*65+'%)'
    }
    stick.onpointerdown=e=>{
      e.preventDefault()
      if(this.stickId!==null)return
      this.unlock();this.usedPad=false;this.stickId=e.pointerId
      stick.setPointerCapture(e.pointerId);update(e)
    }
    stick.onpointermove=e=>{if(this.stickId===e.pointerId)update(e)}
    stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{
      if(this.stickId!==e.pointerId)return
      this.stickId=null;this.stick.x=this.stick.y=0;stick.firstElementChild.style.transform=''
    }
    for(const b of container.querySelectorAll('[data-input]')){
      b.onpointerdown=e=>{
        e.preventDefault();this.unlock();this.usedPad=false
        b.setPointerCapture(e.pointerId)
        this.down('touch'+e.pointerId,b.dataset.input)
      }
      b.onpointerup=e=>this.up('touch'+e.pointerId)
      b.onpointercancel=b.onlostpointercapture=e=>this.up('touch'+e.pointerId,true)
    }
  }
  poll(dt){
    // The browser can queue pointerlockchange until after a fixed game step.
    if(this.locked!==(document.pointerLockElement===this.canvas))this.syncLock()
    const pad=activePad()
    const axes=this.axes={x:0,y:0}
    if(this.padId!==null&&(!pad||padId(pad)!==this.padId)){
      padKeys.forEach((_,i)=>this.up('pad'+i,true))
      this.padId=null;this.padDetached=true;this.usedPad=false;this.padMoving=false
    }
    if(!pad)return
    this.padId=padId(pad)
    const dead=n=>Math.abs(n)>.17?n:0
    axes.x=dead(pad.axes[0]);axes.y=dead(pad.axes[1])
    const dx=dead(pad.axes[2]),dy=dead(pad.axes[3])
    const moving=!!(axes.x||axes.y||dx||dy)
    // Show pad hints on first stick movement. A held stick should not steal
    // the hints back immediately after the player switches to keys or mouse.
    if(moving&&!this.padMoving)this.usedPad=true
    this.padMoving=moving
    this.look.x+=dx*dt*2.25
    this.look.y+=dy*dt*1.65
    const last=this.lastPad,now=this.lastPad=buttons(pad)
    if(this.padDetached){this.padDetached=false;return}
    // Resolve new sources first so changing from X to RT in one poll keeps
    // the action held. Start may synchronously clear controls via the menu.
    padKeys.forEach((k,i)=>{
      if(now[i]&&!last[i]){this.unlock();this.usedPad=true;this.down('pad'+i,k)}
    })
    padKeys.forEach((_,i)=>{if(!now[i]&&last[i])this.up('pad'+i)})
  }
  read(angle){
    const h=k=>Number(this.held.has(k))
    const f=clamp(h('up')-h('down')-this.stick.y-(this.axes?.y||0),-1,1)
    const r=clamp(h('right')-h('left')+this.stick.x+(this.axes?.x||0),-1,1)
    const i={angle,f,r}
    for(const b of actions){
      i[b+'Held']=this.held.has(b)
      i[b+'Released']=this.queue.has(b+'Released')
    }
    for(let k of this.queue)i[k]=true
    this.queue.clear()
    return i
  }
  clear(){
    this.pointer=null;this.stickId=null;this.queue.clear();this.held.clear();this.pressed.clear();this.sources.clear()
    if(this.stickEl)this.stickEl.firstElementChild.style.transform=''
    this.look.x=this.look.y=this.stick.x=this.stick.y=0
    this.axes={x:0,y:0}
    // A held pad button is a level on every poll. Snapshot on menu/blur so
    // neither a phantom press nor a release survives resuming mid-hold.
    const pad=activePad()
    if(pad){this.lastPad=buttons(pad);this.padId=padId(pad);this.padDetached=false}
  }
}
