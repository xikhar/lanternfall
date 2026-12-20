import {Vector3} from 'three'
import {clamp,local,chapters,totalSeals} from './route.js'
import {track,RELEASE,clipNames,houses} from './choreography.js'
import {wallReady} from './parkour.js'
import {clockText} from './profile.js'

const find=id=>document.getElementById(id)
const icon='<img src="./lantern.svg" width="19" height="25" alt="">'
const action=(cmd,name,hint='')=>'<button data-do="'+cmd+'">'+name+(hint?'<kbd>'+hint+'</kbd>':'<span class="arrow">›</span>')+'</button>'
const numeral=['I','II','III','IV','V']
const pad={E:'RB',J:'X',Q:'Y',F:'LB',Shift:'B',Space:'A',Esc:'Start',C:'View',D:'→',W:'↑',S:'↓',A:'←'}
const key=k=>'<kbd>'+k+'</kbd>'
const stop=(cmd,text)=>'<button class="sub" data-do="'+cmd+'">‹ &nbsp; '+text+'</button>'
const stats=(...values)=>'<div class="stats">'+values.map(([value,desc])=>'<div><span>'+desc+'</span><strong>'+value+'</strong></div>').join('')+'</div>'
const progress=n=>String(n).padStart(2,'0')
const frameText=f=>String(+f.toFixed(3))
const frameAt=(studio,phase)=>(studio.source?.start??0)+studio.fps*studio.duration*studio.timelineAt(phase)
const target=new Vector3()
function visible(e,show){if(e.hidden===!!show)e.hidden=!show}
function html(e,value){
  if(e.content!==value){e.innerHTML=value;e.content=value}
  visible(e,!!value)
}
// A thrust can arrive on the first contact sample. A sweeping edge needs
// another fraction of a beat to travel from the side into the player's guard.
export function guardCue(a){
  if(!a?.active)return false
  const lead=a.pose.endsWith('Thrust')?.315:.268
  return a.hits.some(([start,center],j)=>!(a.delivered&(1<<j))&&
    a.age>=start*a.duration-lead&&a.age<center*a.duration+.03)
}
// During play the route is taught by the scenery and the control itself.
// No labels, banners, instruction sentences or timing notifications.
function hint(g,touch,padActive){
  if(g.finished||g.dead||g.act?.name==='storm')return
  const s=g.section,k=g.keeper,t=g.traverse,f=g.flight,a=local(s,g.p,g.time)
  const label=code=>padActive?(pad[code]||code):code
  const give=(buttons,hot=false,release=false)=>[buttons.map(code=>{
    if(!padActive&&['J','E','F'].includes(code)){
      const side=code==='F'?'right':'left'
      return '<kbd class="mouse '+side+'" aria-label="'+(release?'Release ':'')+side+' mouse button"><i></i></kbd>'
    }
    return key(label(code))
  }).join('')+(release?'<span class="lift" aria-hidden="true">↑</span>':''),hot,buttons]
  if(t?.pose==='Ledge')return give(['Space'])
  if(t)return
  if(f){
    if(g.relayReady)return give(['E'],true)
    if(f.mode==='tether'){
      if(f.t>=RELEASE[0]&&f.t<=RELEASE[1]&&f.omega>0)return give(['E'],true,true)
      return give(['E'])
    }
    return
  }
  if(g.atBell)return give(['E'],true)
  if(g.fight&&k){
    if(g.pair?.read){
      const {frame,threat}=g.pair
      if(frame>=threat-10&&frame<threat)return give(['F'],true)
      if(frame>=threat-14&&frame<threat)return give(['Shift'])
      return
    }
    if(g.pair||g.act?.name==='hurt')return
    if(g.counter>0)return give(k.lastDuet===g.parries-1?['J']:['F','J'],true)
    if(g.waves.some(w=>!w.hit&&w.r<Math.hypot(g.p.x-w.x,g.p.z-w.z))&&g.grounded)return give(['Space'],true)
    if(!g.parryWait&&guardCue(k.attack))return give(['F'],true)
    if(g.bloom&&g.grounded&&(!g.act||g.act.name==='brace'))return give(g.bloom>=2?['Q']:['F','J'],true)
    if(k.state==='bow')return give(['J','F','Shift'])
    if((k.state==='recover'||k.state==='stun')&&!g.act)return give(['J'])
    return
  }
  if(g.aiming)return give(['E'],true)
  if(s.exit==='jump'&&g.grounded&&s.l-a.v<3.4)return give(['Space'],s.l-a.v<=1.98)
  if(s.wall&&a.v>s.wall[0]-5.06&&a.v<s.wall[0]+1.5&&g.grounded)
    return give(['D','Space'],wallReady(g,a))
  for(const [kind,v,sign]of s.hazards||[]){
    const gap=v-a.v
    if(sign&&sign*a.u<0||gap<.08||gap>6.15||g.tripped.has((s.hazards||[]).findIndex(h=>h[1]===v)))continue
    // The first stride out of a clean release is still accelerating.
    // Time the keys to the speed of the next step, including slide entry.
    const approach=g.boost>0&&g.speed>3.4?Math.max(g.speed,7.82):g.speed
    if(kind==='low'&&g.grounded)return give(['Space'],gap<Math.max(2.56,.54+approach*.505))
    if(kind!=='low'&&!g.act)return give(['Shift'],gap<Math.max(1.83,.5+(kind==='weight'?g.speed*.333:approach*.452)))
  }
  if(g.index===0&&g.elapsed<2.6&&!touch)return give(padActive?['LS']:['W','A','S','D'])
}
export class Interface{
  constructor(g,profile,controls,choice,enabled=true){
    this.g=g;this.profile=profile;this.controls=controls;this.choice=choice;this.enabled=enabled
    this.view='play';this.show=true;this.lens=false;this.sectionIndex=g.section.district
    this.isTouch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&innerWidth<840
    this.count=totalSeals(g.route)
    for(let id of ['screen','hud','hint','health','anchor','touch','versus','petals','sheet','lab','veil','watch','hp','speaker','hitVignette'])this[id]=find(id)
    this.screen.classList.toggle('isTouch',this.isTouch)
    this.screen.addEventListener('click',e=>{
      const b=e.target.closest('[data-do]')
      if(!b||b.disabled)return
      this.controls.unlock()
      this.choice(b.dataset.do)
      if(e.detail&&this.view==='play')b.blur()
    })
    this.controls.useTouch(this.touch)
    this.sync()
  }
  sync(){
    const {g,profile,view}=this
    const play=view==='play'
    visible(this.screen,this.enabled)
    visible(this.hud,play&&(this.show||this.isTouch)&&!g.dead&&!g.finished)
    this.hud.classList.toggle('essential',!this.show)
    visible(this.touch,play&&this.isTouch&&!g.dead&&!g.finished)
    visible(this.veil,view!=='studio'&&(!play||g.dead))
    visible(this.sheet,!play&&view!=='studio')
    visible(this.lab,view==='studio')
    visible(find('topControls'),!this.controls.locked||this.view!=='play')
    const muted=profile.data.muted
    this.speaker.classList.toggle('muted',muted)
    this.speaker.setAttribute('aria-label',muted?'Turn sound on':'Mute sound')
  }
  event(e,g){
    if(!this.enabled)return
    if(e.type==='fall'){
      this.veil.className='fall';this.veil.textContent=''
      this.sync()
    }
    if(e.type==='spawn')this.restore()
    if(e.type==='victory')this.sync()
  }
  restore(){
    this.veil.className='';this.veil.textContent=''
    this.hitVignette.style.opacity='0'
    this.sync()
  }
  hudFrame(camera,hero){
    if(!this.enabled||this.view!=='play')return
    const g=this.g,p=this.profile.data
    if(g.dead||g.finished)return
    const s=g.section,k=g.keeper
    const [message,hot,keys]=this.show&&p.hints?hint(g,this.isTouch,this.controls.usedPad)||[]:[]
    this.hitVignette.style.opacity=g.pulse*.93+(g.act?.name==='hurt'?.44*(1-g.act.age/g.act.dur):0)
    if(this.isTouch){
      const hit=this.touch.querySelector('[data-input=strike]')
      const evade=this.touch.querySelector('[data-input=roll]')
      if(evade&&evade.textContent!==(g.fight?'Dodge':'Slide'))evade.textContent=g.fight?'Dodge':'Slide'
      const label=g.fight?'Cut':g.atBell?'Ring':'Hook'
      if(hit.textContent!==label)hit.textContent=label
      const burst=this.touch.querySelector('[data-input=burst]')
      const spend=g.bloom>=2?'Storm':'Burst'
      if(burst.textContent!==spend)burst.textContent=spend
      visible(burst,g.fight)
      visible(this.touch.querySelector('[data-input=parry]'),g.fight)
      this.touch.classList.toggle('wallReady',!!hot&&keys.includes('D')&&keys.includes('Space'))
      const touch={E:'strike',J:'strike',F:'parry',Q:'burst',Space:'jump',Shift:'roll'}
      for(const b of this.touch.querySelectorAll('[data-input]')){
        b.classList.toggle('ready',!!hot&&keys.some(key=>touch[key]===b.dataset.input))
      }
    }
    if(!this.show)return
    const flame=Math.ceil(g.flame)
    if(this.flame!==flame){
      this.health.lastElementChild.textContent=flame
      this.health.classList.toggle('low',flame<=25)
      this.flame=flame
    }
    const a=g.anchor
    let show=a&&(!g.flight||g.relayReady)&&!g.fight&&g.act?.name!=='storm'
    if(show){
      target.copy(a).project(camera)
      show=target.z<1&&target.z>0&&Math.abs(target.x)<.974&&Math.abs(target.y)<.954
    }
    visible(this.anchor,show)
    if(show){
      this.anchor.style.left=(target.x*.5+.5)*100+'%'
      this.anchor.style.top=(.5-target.y*.5)*100+'%'
      this.anchor.classList.toggle('active',!!g.aiming)
    }
    visible(this.versus,g.fight)
    this.health.classList.toggle('dueling',!!g.fight)
    if(g.fight&&k){
      this.versus.setAttribute('aria-label',k.title||s.name)
      this.hp.style.width=clamp(k.hp/k.max)*100+'%'
      this.versus.style.setProperty('--poise',clamp(k.poise/k.school.break))
      const strain=clamp(Math.max(g.posture,g.guardLoad))
      this.health.style.setProperty('--strain',strain)
      this.health.classList.toggle('exposed',strain>.73||g.breath>0)
      for(let i=0;i<3;i++)this.petals.children[i].classList.toggle('got',i<g.bloom)
    }
    this.hint.classList.toggle('hot',!!hot)
    html(this.hint,this.isTouch?'':message||'')
    if(this.lens){
      const touches=hero.support?.contacts
      const pins=['L','R'].map(side=>touches?.[side]?.locking?side:'·').join(' ')
      this.watch.textContent=hero.name+'   '+Math.round(hero.phase*100)+'%\nBoots   '+pins+'\n'+Math.round(g.speed*10)/10+' m/s'
    }
    visible(this.watch,this.lens)
  }
  menu(view,studio){
    this.view=view
    this.sync()
    this.veil.className='';this.veil.textContent=''
    if(view==='play'){document.activeElement?.blur();return}
    if(view==='studio'){this.studioPanel(studio);return}
    const g=this.g,p=this.profile.data
    let head='',title='',body=''
    const chapter=g.section.district,back=stop('back','Back')
    const nav=rows=>'<nav>'+rows.join('')+'</nav>'
    const row=(name,options)=>'<div class="row">'+name+'<span class="keys">'+options.map(key).join('')+'</span></div>'
    const item=(cmd,text,detail)=>'<button data-do="'+cmd+'">'+text+'<em>'+detail+'</em></button>'
    const navTo=(label,text)=>'<button class="primary" data-do="'+label+'">'+text+'<span class="arrow">→</span></button>'
    if(view==='pause'){
      head='Chapter '+numeral[chapter]+' &nbsp; · &nbsp; '+chapters[chapter]
      title='Lanternfall'
      body='<div class="where">'+g.section.name+'</div>'+
        nav([navTo('play','Continue'),action('retry','Retry this crossing','R'),action('route','Journey'),action('guide','Controls','I'),action('studio','Motion studio','T'),action('options','Settings')])+
        stats([clockText(g.elapsed),'Time'],[g.wins+' / 4','Gates'],[g.seals.size+' / '+this.count,'Cranes'])
    }
    if(view==='guide'){
      head='Field guide';title='Controls'
      const tutorial=(heading,rows)=>'<div class="guide"><h3>'+heading+'</h3>'+rows.map(([desc,keys])=>row(desc,keys)).join('')+'</div>'
      if(this.isTouch){
        body=tutorial('Through the city',[
          ['Move with your left thumb. Drag the view with your right.',['Stick']],
          ['Tap at a gold arrow or to climb a ledge.',['Jump']],
          ['Hold to catch the gold ring. Lift your thumb on the upswing.',['Hook']],
          ['Lean with the stick. Hold again to catch another ring.',['Stick']],
          ['Tap again in open air for a flip.',['Jump']],
          ['Steer right and jump into a wall marked with gold chevrons.',['Jump']],
          ['Run straight through a timber rail to vault.',['Stick']],
          ['Skim under high silk or pass a hanging lamp.',['Slide']]
        ])+tutorial('Under the moon gate',[
          ['Tap up to three times for a combo.',['Cut']],
          ['Turn a blade when it flashes.',['Parry']],
          ['Keep guard after a parry and tap Cut for a duel. Steer to vary the first duel.',['Parry + Cut']],
          ['Spend one petal for Blossom. Save two or three for Petal Storm.',['Burst','Storm']],
          ['Jump an expanding wave.',['Jump']]
        ])+'<p>Tap Ring at the bell to complete the journey. Use the pause button to replay a crossing or open the motion studio.</p>'+back
      }else body=tutorial('Through the city',[
        ['Run and steer. Hold right click to walk.',['W A S D']],
        ['Look around and recenter',[p.capture?'Mouse':'Drag','C']],
        ['Jump at gold arrows. The same key climbs a ledge.',['Space']],
        ['Hold to catch a gold ring. Let go as you swing upward.',['Left mouse','E']],
        ['Pump forward, brake or drift sideways.',['W','S','A D']],
        ['Backflip from the ground.',['Shift + Space']],
        ['Flip in open air with room to land.',['Space again']],
        ['Press and hold again to catch a second ring.',['Left mouse']],
        ['Wall run beside the gold chevrons.',['W + D + Space']],
        ['Vault a timber rail by running straight through.',['W']],
        ['Slide on the ground, pass a lamp or duck under silk.',['Shift']]
      ])+tutorial('Under the moon gate',[
        ['Chain cuts. Keep moving to circle the opponent.',['Left mouse']],
        ['Parry on the flash. Hold to guard.',['Right mouse']],
        ['Release guard after a parry and counter.',['Left click']],
        ['Lift the blade, then cut across.',['S + Left','Left']],
        ['Evade in the direction you are moving.',['Shift']],
        ['Drive forward or spin out of a sidestep.',['Shift + Left']],
        ['Jump a wave, then strike to plunge.',['Space + Left']],
        ['Spend one petal for Blossom. Save two or three for Petal Storm.',['Q']],
        ['After the counter window, hold guard and click to spend petals.',['Right + Left']]
      ])+tutorial('Duels',[
        ['After a parry, keep holding guard and cut to start a duel.',['Right + Left']],
        ['Against the Reed, add a direction for a spin or an aerial attack.',['A / D','W']],
        ['Time cuts as the blade returns. Recover between combinations.',['Left']],
        ['When a keeper turns your blade, parry the flash or sidestep.',['Right','Shift']],
        ['Break out of the exchange.',['Shift']]
      ])+tutorial('Journey',[
        ['Restart the current crossing.',['R']],
        ['Menu, controls and motion studio.',['Esc','I','T']],
        ['Sound, interface and joint overlay.',['M','H','V']]
      ])+'<p>Click the view or start running to capture the mouse. Esc releases it and pauses play. With capture off, drag the middle button to look around.</p><p>Carry your flame to the last bell and click to ring it. Recover missed cranes by revisiting a crossing in Journey.</p>'+
        '<p>On a controller, move with the left stick. A jumps, B dodges, X cuts, LB parries, RB grapples and Y releases petals.</p>'+back
    }
    if(view==='options'){
      head='Lanternfall';title='Settings'
      const on=x=>x?'On':'Off'
      body=nav([
        item('quality','Graphics',['Performance','Balanced','High'][p.level]),
        item('mute','Sound',on(!p.muted)),
        item('calm','Reduced camera motion',on(p.calm)),
        item('slow','Slow motion',on(p.slow)),
        ...(this.isTouch?[]:[item('capture','Mouse look',p.capture?'Captured':'Drag'),item('sensitivity','Sensitivity',Math.round(p.sensitivity*100)+'%')]),
        item('hints','Control hints',on(p.hints)),
        item('hud','Interface',on(this.show)),
        item('lens','Live joint overlay',on(this.lens))
      ])+'<p>'+(this.profile.persist?'Progress saves at each crossing on this browser.':'Progress is available for this session.')+'</p>'+back
    }
    if(view==='route'){
      head='Journey';title='The night road'
      body=stats([p.cranes.length+' / '+this.count,'Cranes found'],[p.best?clockText(p.best):'—','Best journey'])
      for(let j=0;j<chapters.length;j++){
        body+='<h3>'+numeral[j]+' &nbsp; '+chapters[j]+'</h3><nav class="sections">'
        for(let s of g.route.filter(step=>step.district===j)){
          const known=s.id<=p.travel
          const seals=s.seals?.length||0
          const n=p.cranes.filter(v=>String(v).startsWith(s.id+'-')).length
          body+='<button data-do="section-'+s.id+'" '+(known?'':'disabled')+'><span class="tag">'+progress(s.id+1)+'</span>'+
            (known?s.name:'Undiscovered')+'<em>'+(known?(seals?n+' / '+seals+' cranes':s.duel?'Duel':''):'')+'</em>'+(known?' ›':'')+'</button>'
        }
        body+='</nav>'
      }
      body+=nav([action('confirm','New journey')])+back
    }
    if(view==='confirm'||view==='revisit'){
      head='Journey';title=view==='revisit'?'Revisit this crossing?':'Begin again?'
      const warning=find('render-studio')?'Only the preview in this tab will restart. Your saved journey stays untouched.':
        'This replaces your current checkpoint. Your best time and crane collection stay with you.'+(view==='revisit'?' Revisited crossings do not count toward your best time.':'')
      body='<p>'+warning+'</p>'+
        nav([navTo(view==='revisit'?'travel':'new',view==='revisit'?g.route[this.selected].name:'Start from the ridge'),action('route','Cancel')])
    }
    if(view==='win'){
      head=g.revisit?'Crossing revisited':'Journey complete';title='The bell of dawn'
      body='<p>The gates are open. Your flame has reached the bell.</p>'+
        stats([clockText(g.elapsed),'Time'],[g.seals.size+' / '+this.count,'Cranes'],[g.falls,'Falls'])+
        stats([g.perfect,'Releases'],[g.parries,'Parries'],[g.wins,'Gates'])+
        nav([navTo('new','Run again'),action('route','Journey'),action('studio','Motion studio','T')])
    }
    this.sheet.className=view==='guide'?'wide':''
    this.sheet.innerHTML='<div class="menu"><small>'+icon+head+'</small><h2>'+title+'</h2>'+body+'</div>'
    if(this.isTouch)for(let k of this.sheet.querySelectorAll('nav kbd'))k.remove()
    this.sheet.scrollTop=0
  }
  studioPanel(studio){
    const options=(values,current)=>values.map(opt=>'<option value="'+opt+'"'+(opt===current?' selected':'')+'>'+opt.replace(/([a-z])([A-Z])/g,'$1 $2')+'</option>').join('')
    const picks=studio.paired?houses.map((h,i)=>{
      const choices=studio.actions.filter(n=>track[n].rival===i).map(n=>
        '<option value="'+n+'">'+h.title+' · '+(n.startsWith('Read')?'Parry · ':'')+track[n].title+'</option>').join('')
      return choices?'<optgroup label="'+h.title+'">'+choices+'</optgroup>':''
    }).join(''):options(studio.actions,studio.clip)
    const b=(cmd,text)=>'<button data-do="'+cmd+'">'+text+'</button>'
    this.lab.innerHTML='<div class="titleMark">Lanternfall</div><h2>Motion studio</h2>'+
      '<button data-do="back" class="labexit" title="Return (Esc)" aria-label="Return">✕</button>'+
      '<div class="tabs">'+b('courier','Courier')+b('keeper','Keeper')+b('duet','Duels')+'</div>'+
      '<label for="clip">Action</label><select id="clip">'+picks+'</select><p id="prompt"></p>'+
      '<div class="splitline"><label for="timeline">Playback</label><div class="clock" id="phase">0%</div></div>'+
      '<div class="tracking"><input id="timeline" min="0" max="1000" type="range" value="0" aria-label="Action phase"><div id="markers"></div></div>'+
      '<div class="labbuttons">'+b('previous','−1f')+b('toggle','Pause')+b('next','+1f')+b('rate','1×')+'</div>'+
      '<div class="labbuttons" id="beatList"></div>'+
      '<label>Layers</label><div class="switches">'+b('coat','Outerwear')+b('hair','Hair')+b('wind','Wind')+'</div>'+
      '<label>Motion</label><div class="switches">'+b('ik','IK')+b('joints','Joints')+b('volumes','Hit zones')+'</div>'+
      '<div class="data">'+[['source','Reference'],['feet','Footwork'],['hand','Hands'],['window','Timing'],['cue','Cue']].map(([name,label])=>'<div><span>'+label+'</span><b id="data-'+name+'"></b></div>').join('')+'</div>'+
      '<div class="focus"><label for="focus">Camera</label><select id="focus">'+options(['Figure','Face','Hand','Foot'],studio.focus)+'</select></div>'+
      '<div class="labbuttons">'+b('out','−')+b('auto','Orbit')+b('in','+')+b('resetView','Reset')+'</div>'+
      '<p>Drag to orbit. '+(this.isTouch?'Use + and − to zoom.':'Scroll to zoom.')+' Drag the timeline to hold a pose.</p>'+stop('back','Return')
    find('timeline').oninput=e=>{studio.scrub(e.target.value/1000);this.refreshStudio(studio)}
    find('clip').onchange=e=>{studio.clip=e.target.value;studio.speed=studio.lastSpeed||1;studio.next();this.refreshStudio(studio);e.target.blur()}
    find('focus').onchange=e=>{
      studio.focus=e.target.value;studio.zoom=1;studio.auto=false
      studio.angle={Hand:-1.37,Face:-.19,Foot:-1.07,Figure:.34}[studio.focus]
      studio.tilt=studio.focus==='Foot'?.24:studio.focus==='Hand'?.13:.034
      this.refreshStudio(studio);e.target.blur()
    }
    this.refreshStudio(studio)
  }
  refreshStudio(studio){
    const set=(name,value)=>this.lab.querySelector('[data-do="'+name+'"]').setAttribute('aria-pressed',String(!!value))
    for(let k of ['auto','joints','ik','volumes','hair','wind'])set(k,studio[k])
    set('courier',studio.current===0);set('keeper',studio.current===1);set('coat',!studio.base)
    const btn=(name,value)=>this.lab.querySelector('[data-do="'+name+'"]').textContent=value
    set('duet',studio.paired)
    btn('auto',studio.paired?'Film lens':'Orbit')
    for(let k of ['wind','ik'])this.lab.querySelector('[data-do="'+k+'"]').disabled=studio.paired
    btn('toggle',studio.speed?'Pause':'Play')
    btn('rate',(studio.speed||studio.lastSpeed||1)+'×')
    find('clip').value=studio.clip;find('focus').value=studio.focus
    const info=track[studio.clip]
    find('prompt').textContent=info.trigger
    const ref=studio.source
    const name=ref?.source.replace(/^05-petalblade-kling$/,'petalblade').replaceAll('-',' ').replace(/^./,v=>v.toUpperCase())
    find('data-source').textContent=ref?(ref.kind==='gesture'?'Gesture · ':'')+name+' · '+frameText(ref.start)+'–'+frameText(ref.end)+'f':'Rig · 60 fps'
    for(const [cmd,side] of [['previous','Previous'],['next','Next']]){
      const el=this.lab.querySelector('[data-do="'+cmd+'"]')
      el.title=side+(ref?' source':' rig')+' frame at '+studio.fps+' fps'
      el.setAttribute('aria-label',el.title)
    }
    const beatList=find('beatList')
    html(beatList,studio.paired?info.markers.map(m=>{
      const f=Math.round(m.at*120)
      return '<button data-do="beat-'+f+'" title="Go to '+m.event+' on frame '+f+'">'+f+'f</button>'
    }).join(''):'')
    find('data-feet').textContent=info.feet
    find('data-hand').textContent=Object.entries(info.hands).map(([side,goal])=>side+' '+goal).join('  ·  ')||'Free'
    const zone=info.hit||info.guard||(info.lock?.R||info.lock?.L)?.slice(1,3)
    const [left,right]=zone?zone.map(f=>100*studio.timelineAt(f)):[]
    find('markers').innerHTML=info.markers.map(m=>'<i style="left:'+100*studio.timelineAt(m.at)+'%"></i>').join('')+(zone?'<b style="left:'+left+'%;width:'+(right-left)+'%"></b>':'')
  }
  studioFrame(studio,t){
    const info=track[studio.clip],phase=studio.clipPhase
    const range=info.hit||info.guard||(info.lock?.R||info.lock?.L)?.slice(1,3)
    const ms=Math.round(studio.elapsed*1000),timeline=find('timeline')
    if(document.activeElement!==timeline||studio.speed)timeline.value=Math.round(1000*t)
    const frame=studio.speed?Math.round(studio.frameNumber):frameText(studio.frameNumber)
    const label='Frame '+frame+'  ·  '+ms+' ms'
    find('phase').textContent=label
    timeline.setAttribute('aria-valuetext',label)
    const timing=find('data-window')
    timing.classList.toggle('active',!!range&&phase>=range[0]-1e-8&&phase<=range[1]+1e-8)
    timing.textContent=studio.paired?'24 fps  ·  '+info.markers.length+' marks':range?(info.hit?'Hit':info.guard?'Parry':'Plant')+' '+range.map(f=>Math.round(frameAt(studio,f))).join('–')+'f':(info.loop?'Loop':'One shot')+' · '+studio.fps+' fps'
    const marker=info.markers.filter(m=>m.at<=phase+1e-8).at(-1)
    const cue=find('data-cue')
    cue.textContent=marker?[marker.side,marker.event.replace(/[A-Z]/g,v=>' '+v.toLowerCase()),' · ',Math.round(frameAt(studio,marker.at))+'f'].join(' '):'—'
    cue.classList.toggle('active',!!marker&&Math.abs(t-studio.timelineAt(marker.at))<.06)
  }
}
