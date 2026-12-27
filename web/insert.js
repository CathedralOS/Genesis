import {choices,insert} from '../src/transfer.js'
import {inlineSvg as svg} from '../src/render.js'

export function insertion({sample,source,accept,cancel}){
  const $=id=>document.getElementById('insert-'+id)
  const dialog=$('dialog'),pick=$('choice'),stage=$('stage'),apply=$('apply')
  const time=$('time'),at=$('at'),start=$('start'),timing=$('timing')
  const x=$('x'),y=$('y'),scale=$('scale'),solo=$('solo'),status=$('status')
  let dest,project,draft,drag
  function close(){
    dialog.close()
    stage.replaceChildren()
    pick.replaceChildren()
    project=dest=draft=drag=null
  }
  function dismiss(){
    close()
    cancel()
  }
  dialog.oncancel=e=>{e.preventDefault();dismiss()}
  $('close').onclick=$('cancel').onclick=dismiss
  function root(){return project.layers.find(l=>l.id===pick.value)}
  function draw(frame){
    if(!draft) return
    const doc=draft.doc
    const n=Math.max(Number(time.min),Math.min(Math.round(frame)||0,draft.last))
    at.value=time.value=n
    const view=solo.checked?{...doc,transparent:false,background:'#888888',layers:doc.layers.slice(dest.layers.length)}:doc
    stage.innerHTML=svg(view,n,sample,source)
  }
  function update(reset=false){
    const first=start.valueAsNumber
    const offset=reset?0:Number(time.value)-Number(time.min)
    draft=null
    status.classList.remove('warning')
    try{
      const opts={start:first,x:x.valueAsNumber,y:y.valueAsNumber,
        scale:scale.valueAsNumber/100,keepFrames:timing.value==='frames'}
      if(!Number.isFinite(opts.x) || !Number.isFinite(opts.y)) throw Error('Enter a base position')
      draft=insert(dest,project,pick.value,sample,opts)
      const {id,doc,last}=draft
      time.min=at.min=first
      time.max=at.max=last
      const delta=doc.frames-dest.frames
      status.textContent='Frames '+first+'–'+last+' · '+doc.fps+' fps'+(delta?' · Extends project by '+delta+' frames':'')
      const count=doc.layers.length-dest.layers.length
      $('result').textContent=id+' · '+count+(count===1?' layer':' layers')
      draw(first+offset)
    }catch(e){
      draft=null
      stage.replaceChildren()
      $('result').textContent=''
      status.classList.add('warning')
      status.textContent=e.message
    }
    apply.disabled=time.disabled=at.disabled=!draft
  }
  function reset(changed){
    const layer=root()
    x.value=layer.x
    y.value=layer.y
    scale.value=100
    $('detail').textContent=layer.type==='group'?layer.members.length+' members · Shared pivot':layer.type+' · Single layer'
    if(layer.locked) $('detail').textContent+=' · Locked'
    update(changed)
  }
  pick.onchange=()=>reset(true)
  $('reset').onclick=()=>reset(false)
  $('center').onclick=()=>{
    x.value=dest.width/2
    y.value=dest.height/2
    update()
  }
  for(const field of [x,y,scale,start,timing]) field.oninput=()=>update()
  solo.onchange=()=>draw(time.valueAsNumber)
  time.oninput=()=>draw(time.valueAsNumber)
  at.onchange=()=>draw(at.valueAsNumber)
  stage.onpointerdown=e=>{
    if(!draft || e.button!==0 || drag) return
    const ratio=dest.width/stage.firstChild.getBoundingClientRect().width
    drag={pointer:e.pointerId,cx:e.clientX,cy:e.clientY,x:x.valueAsNumber,y:y.valueAsNumber,ratio}
    stage.setPointerCapture(e.pointerId)
  }
  stage.onpointermove=e=>{
    if(e.pointerId!==drag?.pointer) return
    x.value=Math.round(drag.x+(e.clientX-drag.cx)*drag.ratio)
    y.value=Math.round(drag.y+(e.clientY-drag.cy)*drag.ratio)
    update()
  }
  stage.onpointerup=stage.onlostpointercapture=e=>{if(drag?.pointer===e.pointerId) drag=null}
  stage.onpointercancel=e=>{
    if(drag?.pointer!==e.pointerId) return
    x.value=drag.x
    y.value=drag.y
    drag=null
    update()
  }
  apply.onclick=()=>{
    if(!draft) return
    const {doc,id}=draft
    const frame=time.valueAsNumber
    close()
    accept(doc,id,frame)
  }
  return (doc,file,frame)=>{
    const options=choices(file)
    if(!options.length) throw Error('No visible artwork to insert')
    dest=doc
    stage.style.setProperty("--ratio",String(doc.width/doc.height))
    project=file
    $('name').textContent=file.title
    $('meta').textContent=file.width+' × '+file.height+' · '+file.frames+' frames · '+file.fps+' fps'
    for(const group of [true,false]){
      const items=options.filter(l=>(l.type==='group')===group)
      if(!items.length) continue
      const section=document.createElement('optgroup')
      section.label=group?'Groups':'Layers'
      for(const l of items) section.append(new Option(l.name?l.name+' · '+l.id:l.id,l.id))
      pick.append(section)
    }
    start.value=frame
    timing.value='seconds'
    timing.disabled=doc.fps===file.fps
    solo.checked=false
    reset(true)
    dialog.showModal()
  }
}
