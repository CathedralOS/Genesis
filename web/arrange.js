import {freeLayers} from '../src/group.js'
import {brief,createGroup,edit,propose} from '../src/document.js'
import {inlineSvg as svg} from '../src/render.js'
import {layerPicker} from './layer-search.js'

const round=n=>Math.round(n*1000)/1000

// A rotated group's DOM bounds can include the empty corners of its
// unrotated rectangle. Compute the extrema of each transformed ellipse.
// For cover images, use the clip rectangle instead of the source bitmap.
export function extent(group,layer){
  if(layer.type==='ellipse'){
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
    for(const ellipse of group.children){
      const {a,b,c,d,e,f}=ellipse.getScreenCTM()
      const x=Math.hypot(a*layer.width,c*layer.height)/2
      const y=Math.hypot(b*layer.width,d*layer.height)/2
      left=Math.min(left,e-x);right=Math.max(right,e+x)
      top=Math.min(top,f-y);bottom=Math.max(bottom,f+y)
    }
    return {left,right,top,bottom}
  }
  if(layer.type==='image' && layer.fit==='cover'){
    const {a,b,c,d,e,f}=group.getScreenCTM()
    const x=(Math.abs(a)*layer.width+Math.abs(c)*layer.height)/2
    const y=(Math.abs(b)*layer.width+Math.abs(d)*layer.height)/2
    return {left:e-x,right:e+x,top:f-y,bottom:f+y}
  }
  return group.getBoundingClientRect()
}

// Return the bounds before the active transform. Measure the rendered groups
// instead of approximating text, cropped artwork and Bézier curves by origin.
function measure(view,layers,{dx,dy,scale,pivot}){
  const canvas=view.getBoundingClientRect()
  const ratio=canvas.width/view.viewBox.baseVal.width
  const rects=Array.from(view.querySelectorAll('[data-layer]'))
    .filter(g=>layers.has(g.dataset.layer)).map(g=>extent(g,layers.get(g.dataset.layer)))
  if(!rects.length || !ratio) return null
  const left=Math.min(...rects.map(r=>r.left)),right=Math.max(...rects.map(r=>r.right))
  const top=Math.min(...rects.map(r=>r.top)),bottom=Math.max(...rects.map(r=>r.bottom))
  const x=(left-canvas.left)/ratio,y=(top-canvas.top)/ratio
  const w=(right-left)/ratio,h=(bottom-top)/ratio
  const cx=(x+w/2-pivot[0]-dx)/scale+pivot[0]
  const cy=(y+h/2-pivot[1]-dy)/scale+pivot[1]
  return {x,y,w,h,cx,cy,width:w/scale,height:h/scale,count:rects.length}
}

export function arranger({sample,source,download,accept,groupId}){
  const $=name=>document.getElementById('arrange-'+name)
  const dialog=$('dialog'),canvas=$('canvas'),status=$('status'),range=$('frame'),at=$('at')
  const apply=$('apply'),save=$('download'),compare=$('compare')
  const fields=['x','y','scale','px','py'].map($)
  const picker=layerPicker(update,'arrange')
  let session,drag

  function close(){
    session=drag=null
    canvas.replaceChildren()
    $('fixed').replaceChildren()
    picker.reset()
    dialog.close()
  }
  $('close').onclick=close
  dialog.oncancel=e=>{
    e.preventDefault()
    if(drag) cancel()
    else close()
  }
  function write(op){
    const {dx=0,dy=0,scale=1,pivot=[0,0]}=op
    const values=[dx,dy,Number((scale*100).toPrecision(15)),...pivot]
    fields.forEach((field,i)=>field.value=values[i])
    update()
  }
  function read(){
    const ids=session.proposal?.ids??picker.ids()
    const [dx,dy,percent,x,y]=fields.map(field=>field.valueAsNumber)
    return {op:'layout',ids,dx,dy,scale:percent/100,pivot:[x,y]}
  }
  function draw(){
    if(!session) return
    const {doc,next,op,original,frame}=session
    const shown=original || !next?doc:next
    canvas.innerHTML=svg(shown,frame,sample,source)
    const view=canvas.firstElementChild
    const ratio=Math.min(canvas.clientWidth/doc.width,canvas.clientHeight/doc.height)
    view.setAttribute('width',doc.width*ratio)
    view.setAttribute('height',doc.height*ratio)
    const active=new Set(op.ids)
    const selected=new Map(doc.layers.filter(l=>active.has(l.id)).map(l=>[l.id,l]))
    const bounds=measure(view,selected,original || !next?{pivot:[0,0],dx:0,dy:0,scale:1}:op)
    session.bounds=bounds
    const marker=(cls,x,y,w,h)=>{
      const box=document.createElement('div')
      box.className=cls
      Object.assign(box.style,{left:(canvas.clientWidth-doc.width*ratio)/2+x*ratio+'px',
        top:(canvas.clientHeight-doc.height*ratio)/2+y*ratio+'px'})
      if(w!==undefined) Object.assign(box.style,{width:w*ratio+'px',height:h*ratio+'px'})
      canvas.append(box)
    }
    if(bounds && !original){
      marker('arrange-outline',bounds.x,bounds.y,bounds.w,bounds.h)
      if(next) marker('arrange-pivot',...op.pivot)
    }
    for(const name of ['selection','place','fit']) $(name).disabled=!bounds || !next || original
    if(bounds && !bounds.width && !bounds.height) $('fit').disabled=true
    const absent=op.ids.length-(bounds?.count??0)
    status.classList.toggle('warning',!!session.error)
    status.textContent=session.error || (!op.ids.length?'Select layers in the list or on the canvas.':
      original?'Showing original artwork.':absent?absent+' selected layer'+(absent===1?' is':'s are')+' absent at this frame. All selected layers will change.':
      'Drag to move · Arrow keys nudge · Shift for 10 px')
    compare.textContent=original?'Show edits':'Show original'
    at.value=range.value=frame
  }
  new ResizeObserver(()=>{if(dialog.open) draw()}).observe(canvas)
  function update(){
    if(!session) return
    const {doc}=session
    const op=read()
    Object.assign(session,{op,original:false,next:null,error:null})
    if(op.ids.length){
      try{session.next=edit(doc,[op])}catch(error){session.error=error.message}
    }
    const changed=!!session.next && (op.dx!==0 || op.dy!==0 || op.scale!==1)
    compare.disabled=apply.disabled=save.disabled=!changed
    $('load').disabled=$('brief').disabled=!op.ids.length
    $('group').disabled=!session.next || !!session.proposal
    draw()
  }
  for(const input of fields){
    input.oninput=update
    input.onkeydown=e=>{if(e.key==='Enter') input.blur()}
  }
  function seek(frame){
    if(!Number.isInteger(frame) || frame<0 || frame>=session.doc.frames) frame=session.frame
    session.frame=frame
    draw()
  }
  range.oninput=()=>seek(range.valueAsNumber)
  at.onchange=()=>seek(at.valueAsNumber)
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  compare.onclick=()=>{session.original=!session.original;draw()}
  $('reset').onclick=()=>write(session.initial)
  $('center').onclick=()=>{
    const {doc}=session
    $('px').value=doc.width/2
    $('py').value=doc.height/2
    update()
  }
  $('selection').onclick=()=>{
    const {bounds:{cx,cy},op}=session
    write({...op,pivot:[round(cx),round(cy)]})
  }
  for(const action of ['place','fit']) $(action).onclick=()=>{
    const {doc,op,bounds:{cx,cy,width,height}}=session
    let scale=op.scale
    if(action==='fit'){
      const selected=doc.layers.filter(l=>op.ids.includes(l.id))
      const scales=selected.flatMap(l=>[l.scale??1,...(l.tracks?.scale??[]).map(k=>k.value)])
      const fit=0.9*Math.min(doc.width/width,doc.height/height)
      const limit=Math.min(1000,10/Math.max(...scales))
      scale=Math.floor(Math.min(fit,limit)*10000)/10000
    }
    write({...op,scale,pivot:[round(cx),round(cy)],dx:round(doc.width/2-cx),dy:round(doc.height/2-cy)})
  }
  function move(x,y){
    $('x').value=round(x)
    $('y').value=round(y)
    update()
  }
  canvas.onkeydown=e=>{
    if(!session.next || session.original || drag) return
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(!delta) return
    e.preventDefault()
    const step=e.shiftKey?10:1
    move(session.op.dx+delta[0]*step,session.op.dy+delta[1]*step)
  }
  canvas.onpointerdown=e=>{
    if(drag || e.button!==0 || !e.isPrimary || session.original) return
    const id=e.target.closest('[data-layer]')?.dataset.layer
    const {op,doc}=session
    canvas.focus({preventScroll:true})
    drag={pointer:e.pointerId,id,op,x:e.clientX,y:e.clientY,moved:false,
      ratio:doc.width/canvas.firstElementChild.getBoundingClientRect().width}
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(drag?.pointer!==e.pointerId || !drag.op.ids.length) return
    const {op,x,y,ratio}=drag
    if(!drag.moved && Math.hypot(e.clientX-x,e.clientY-y)<3) return
    if(!Number.isFinite(op.dx+op.dy)) return
    drag.moved=true
    move(op.dx+Math.round((e.clientX-x)*ratio),op.dy+Math.round((e.clientY-y)*ratio))
  }
  canvas.onpointerup=e=>{
    if(drag?.pointer!==e.pointerId) return
    const {moved,id}=drag
    drag=null
    if(!moved && id && !session.proposal && !picker.toggle(id)){
      status.textContent='Choose unlocked artwork outside existing groups.'
    }
  }
  function cancel(){
    const {op,moved}=drag
    drag=null
    if(moved) move(op.dx,op.dy)
  }
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.pointer===e.pointerId) cancel()}

  $('group').onclick=()=>{
    const {doc,op,frame}=session
    const id=groupId()
    let next
    try{
      next=createGroup(doc,id,op.ids,{...op,name:'Motion '+id.replace('group','')})
    }catch(error){
      status.textContent=error.message
      status.classList.add('warning')
      return
    }
    close()
    accept(next,id,frame)
  }
  apply.onclick=()=>{
    const {next,op,frame}=session
    close()
    accept(next,op.ids[0],frame)
  }
  async function exportFile(button,proposal){
    const {doc,op}=session
    button.disabled=true
    try{
      const info=await brief(doc,{layout:op.ids})
      if(session?.op!==op) return
      const payload=proposal?{base:info.base,ops:[op]}:info
      const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})
      download(blob,proposal?'.proposal.json':'.brief.json','Genesis-layout')
      status.textContent='Saved '+(proposal?'proposal':'brief')+' · '+op.ids.length+' selected'
    }catch(error){
      if(session?.op===op) status.textContent=error.message
    }finally{
      if(session?.op===op) button.disabled=false
    }
  }
  save.onclick=()=>exportFile(save,true)
  $('brief').onclick=()=>exportFile($('brief'),false)
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file || !session) return
    const {doc,op}=session
    $('load').disabled=true
    try{
      if(file.size>4194304) throw Error('Proposal too large')
      const patch=JSON.parse(await file.text())
      await propose(doc,patch,{layout:op.ids})
      if(session?.op!==op) return
      write(patch.ops[0])
      status.textContent='Loaded layout · Check the preview before applying.'
    }catch(error){
      if(session?.op===op){
        status.textContent=error.message
        status.classList.add('warning')
      }
    }finally{
      if(session?.op===op) $('load').disabled=false
    }
  }
  return (doc,frame,filter,ids,proposal)=>{
    session={doc,frame,proposal,initial:proposal??{pivot:[doc.width/2,doc.height/2]}}
    picker.reset(freeLayers(doc),filter,false,ids)
    $('group').hidden=!!proposal
    $('options').hidden=!!proposal
    $('fixed').hidden=!proposal
    $('handoff').hidden=!!proposal
    if(proposal){
      $('fixed').textContent='Moving '+ids.length+' together'
      for(const id of ids){
        const row=document.createElement('div')
        row.textContent=id
        $('fixed').append(row)
      }
    }
    $('description').textContent='Click to toggle ungrouped artwork. Create group keeps a shared pivot and motion controls.'
    $('title').textContent=proposal?'Adjust proposed layout':'Arrange layers'
    $('reset').textContent=proposal?'Reset proposal':'Reset'
    at.max=range.max=doc.frames-1
    dialog.showModal()
    write(session.initial)
  }
}
