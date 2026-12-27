import {createElement,Play,Pause} from 'lucide'
import {anchors,defaultPlacement,placement,reframe,settings,targets} from '../src/reframe.js'
import {parents} from '../src/group.js'
import {inlineSvg} from '../src/render.js'

const round=n=>Math.round(n*100)/100

export function reframeEditor({sample,source,download,apply}){
  const $=name=>document.getElementById('reframe-'+name)
  const dialog=$('dialog'),target=$('target'),preset=$('preset'),board=$('board'),art=$('art')
  const at=$('at'),time=$('time'),player=$('play'),status=$('status'),guide=$('guide')
  const width=$('width'),height=$('height'),zoom=$('zoom'),slide=$('scale')
  const pick=$('pick'),compare=$('compare')
  let live,raf,drag

  function pause(){
    if(!raf) return
    cancelAnimationFrame(raf)
    raf=null
    player.replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    live=drag=null
    dialog.close()
    for(const el of [target,art,$('exceptions')]) el.replaceChildren()
  }
  $('close').onclick=$('cancel').onclick=close
  dialog.oncancel=e=>{e.preventDefault();if(drag) cancelDrag();else if(live.picking) picking(false);else close()}

  function selection(){
    return live.plan.overrides.find(o=>o.id===target.value)
  }
  function current(){return selection()??live.plan.base}
  function replace(rule){
    if(!target.value){
      live.plan.base=rule
      return
    }
    const rules=live.plan.overrides
    const i=rules.findIndex(o=>o.id===target.value)
    if(!rule){
      if(i!==-1) rules.splice(i,1)
    }else if(i===-1) rules.push({...rule,id:target.value})
    else rules[i]={...rule,id:target.value}
    if(i===-1 || !rule) badges()
  }
  function badges(){
    const list=$('exceptions')
    list.replaceChildren()
    for(const {id} of live.plan.overrides){
      const button=document.createElement('button')
      button.title='Edit placement for '+id
      button.textContent=id
      button.dataset.id=id
      button.onclick=()=>{target.value=id;choose()}
      list.append(button)
    }
  }
  function sync(){
    const id=target.value,rule=current()
    $('mode').value=rule.mode
    for(const key of ['zoom','dx','dy']) $(key).value=rule[key]
    slide.value=rule.zoom
    for(const b of $('anchor').children) b.setAttribute('aria-pressed',b.dataset.anchor===rule.anchor)
    for(const b of $('exceptions').children) b.setAttribute('aria-pressed',b.dataset.id===id)
    $('reset').textContent=id?'Use default':'Reset'
    $('reset').disabled=!!id && !selection()
    $('detail').textContent=!id?'Includes hidden and locked artwork. Individual placements stay independent.':
      selection()?'Own placement · Relative to the original canvas.':'Follows the default until you change a setting.'
  }
  function choose(){
    picking(false)
    sync()
    update()
  }
  target.onchange=choose
  function hint(){
    $('hint').textContent=live.original?'Original canvas · '+live.doc.width+' × '+live.doc.height:
      live.picking?'Click an unlocked layer to edit its placement. Group members select their group.':
      'Drag to move '+(target.value||'artwork using the default')+' · Offsets use output pixels'
    board.classList.toggle('picking',live.picking)
    board.classList.toggle('original',live.original)
    pick.setAttribute('aria-pressed',live.picking)
    compare.textContent=live.original?'Show result':'Show original'
  }
  function picking(on){
    live.picking=on
    hint()
  }
  pick.onclick=()=>{pause();picking(!live.picking)}
  function guides(){
    $('grid').hidden=!['thirds','both'].includes(guide.value)
    $('inset').hidden=!['inset','both'].includes(guide.value)
  }
  guide.onchange=guides
  function outside(on){
    $('outside').setAttribute('aria-pressed',on)
    board.classList.toggle('outside',on)
  }
  $('outside').onclick=()=>outside(!board.classList.contains('outside'))
  function draw(value){
    const doc=live.original?live.doc:live.next
    if(!doc) return
    const frame=Math.min(doc.frames-1,Math.max(0,Math.round(value)||0))
    live.frame=frame
    time.value=at.value=frame
    board.style.setProperty('--ratio',doc.width/doc.height)
    board.classList.toggle('transparent',!!doc.transparent)
    art.innerHTML=inlineSvg(doc,frame,sample,source)
  }
  compare.onclick=()=>{
    live.original=!live.original
    pick.disabled=live.original || !live.roots.size
    picking(false)
    draw(live.frame)
  }
  function message(text,error=false){
    status.textContent=text
    status.classList.toggle('invalid',error)
  }
  function update(){
    pause()
    live.original=false
    picking(false)
    const {doc,plan}=live
    live.next=null
    try{
      const next=reframe(doc,plan)
      const {scale}=placement(doc,plan,current())
      $('factor').textContent=round(scale*100)+'% of source'
      const count=plan.overrides.length
      message(plan.width+' × '+plan.height+' px · '+count+' individual placement'+(count===1?'':'s')+' · '+doc.fps+' fps')
      live.next=next
      draw(live.frame)
    }catch(error){
      message(error.message,true)
      live.next=null
      $('factor').textContent=''
      art.replaceChildren()
    }
    board.hidden=!live.next
    for(const el of [$('copy'),$('save'),$('apply'),compare,time,at]) el.disabled=!live.next || !!drag
    player.disabled=compare.disabled || doc.frames===1
    pick.disabled=compare.disabled || !live.roots.size
  }
  function dimensions(){
    live.plan.width=width.valueAsNumber
    live.plan.height=height.valueAsNumber
    update()
  }
  width.oninput=height.oninput=()=>{preset.value='';dimensions()}
  preset.onchange=()=>{
    if(!preset.value) return
    const [w,h]=preset.value==='source'?[live.doc.width,live.doc.height]:preset.value.split('x')
    width.value=w
    height.value=h
    dimensions()
  }
  $('swap').onclick=()=>{
    const w=width.value
    width.value=height.value
    height.value=w
    preset.value=''
    dimensions()
  }
  function change(values){
    replace({...current(),...values})
    sync()
    update()
  }
  for(const name of anchors){
    const button=document.createElement('button')
    button.dataset.anchor=name
    button.title='Anchor '+name
    button.setAttribute('aria-label',button.title)
    button.onclick=()=>change({anchor:name})
    $('anchor').append(button)
  }
  $('mode').onchange=()=>change({mode:$('mode').value})
  slide.oninput=()=>change({zoom:slide.valueAsNumber})
  for(const key of ['zoom','dx','dy']) $(key).oninput=()=>{
    // Keep incomplete numeric input in place while typing a minus or a decimal.
    replace({...current(),[key]:$(key).valueAsNumber})
    if(key==='zoom') slide.value=zoom.value
    $('reset').disabled=false
    if(target.value) $('detail').textContent='Own placement · Relative to the original canvas.'
    update()
  }
  $('reset').onclick=()=>{replace(target.value?null:{...defaultPlacement});choose()}

  time.oninput=at.onchange=e=>{pause();draw(e.target.valueAsNumber)}
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  player.onclick=()=>{
    if(raf) return pause()
    picking(false)
    const {doc,frame}=live,start=performance.now()
    function tick(now){
      const n=(frame+Math.floor(Math.max(0,now-start)*doc.fps/1000))%doc.frames
      if(live.frame!==n) draw(n)
      raf=requestAnimationFrame(tick)
    }
    player.replaceChildren(createElement(Pause))
    raf=requestAnimationFrame(tick)
  }

  board.onpointerdown=e=>{
    if(!live.next || live.original || e.button!==0 || drag) return
    pause()
    if(live.picking || e.altKey){
      const member=e.target.closest('[data-layer]')?.dataset.layer
      const root=live.owners.get(member)?.id??member
      if(!live.roots.has(root)){
        message('Pick visible unlocked artwork or choose a placement from the list.',true)
        return
      }
      target.value=root
      choose()
      return
    }
    const scale=live.plan.width/board.getBoundingClientRect().width
    drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,scale,rule:current(),inherited:target.value && !selection()}
    board.setPointerCapture(e.pointerId)
  }
  board.onpointermove=e=>{
    if(e.pointerId!==drag?.pointer) return
    const {rule,x,y,scale}=drag
    if(e.clientX===x && e.clientY===y && !drag.moved) return
    drag.moved=true
    change({dx:round(rule.dx+(e.clientX-x)*scale),dy:round(rule.dy+(e.clientY-y)*scale)})
  }
  function cancelDrag(){
    replace(drag.inherited?null:drag.rule)
    drag=null
    choose()
  }
  board.onpointercancel=e=>{if(e.pointerId===drag?.pointer) cancelDrag()}
  board.onpointerup=board.onlostpointercapture=e=>{
    if(e.pointerId!==drag?.pointer) return
    drag=null
    update()
  }

  function install(plan){
    live.plan=plan
    width.value=plan.width
    height.value=plan.height
    preset.value=plan.width===live.doc.width && plan.height===live.doc.height?'source':
      Array.from(preset.options).find(o=>o.value===plan.width+'x'+plan.height)?.value??''
    target.value=''
    badges()
    choose()
  }
  $('load').onclick=()=>{pause();$('file').click()}
  $('file').onchange=async()=>{
    const file=$('file').files[0]
    $('file').value=''
    if(!file || !live) return
    const session=live
    const token=live.loading={}
    try{
      if(file.size>256*1024) throw Error('Reframe plans must fit within 256 KiB.')
      const data=JSON.parse(await file.text())
      if(session!==live || live.loading!==token) return
      const plan=settings(live.doc,data)
      reframe(live.doc,plan)
      install(plan)
    }catch(error){
      if(session===live && live.loading===token) message('Plan unchanged. '+error.message,true)
    }
  }
  function save(value,ext){
    download(new Blob([JSON.stringify(value)],{type:'application/json'}),'-'+live.plan.width+'x'+live.plan.height+ext)
  }
  $('save').onclick=()=>save(live.plan,'.reframe.json')
  $('copy').onclick=()=>save(live.next,'.genesis.json')
  $('apply').onclick=()=>{
    const {next,frame}=live
    close()
    apply(next,frame)
  }
  return (doc,frame)=>{
    const roots=targets(doc).toReversed()
    live={doc,frame,roots:new Set(roots.map(l=>l.id)),owners:parents(doc.layers)}
    target.add(new Option('Canvas default',''))
    for(const group of [true,false]){
      const layers=roots.filter(l=>(l.type==='group')===group)
      if(!layers.length) continue
      const section=document.createElement('optgroup')
      section.label=group?'Groups':'Ungrouped layers'
      for(const l of layers) section.append(new Option(l.name?l.name+' · '+l.id:l.id,l.id))
      target.append(section)
    }
    $('info').textContent=doc.width+' × '+doc.height
    time.max=at.max=doc.frames-1
    outside(true)
    guide.value='off'
    guides()
    install(settings(doc,{reframe:1,width:doc.width,height:doc.height}))
    dialog.showModal()
  }
}
