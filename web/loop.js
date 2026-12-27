import {timings} from '../src/pace.js'

// These bounds live with the playhead, outside the document and its history.
// All controls use inclusive frame numbers, just like the export dialog.
export function loopRange(doc,frame,action,current){
  const end=doc.frames-1
  const {first=0,last=end}=current??{}
  if(action==='first') return {first:frame,last:frame>last?end:last}
  if(action==='last') return {first:frame<first?0:first,last:frame}
  if(action==='around') return {first:Math.max(0,frame-doc.fps),last:Math.min(end,frame+doc.fps-1)}
  if(action==='shot' || action==='guides'){
    const cuts=action==='shot'?timings(doc).cuts:doc.guides?.map(g=>g.frame)??[]
    return {first:cuts.findLast(f=>f<=frame)??0,last:(cuts.find(f=>f>frame)??doc.frames)-1}
  }
  if(action==='all') return {first:0,last:end}
  if(action==='clear') return null
  throw Error('Unknown loop command')
}

export function loopShortcut(event,run){
  if(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false
  const action={KeyI:'first',KeyO:'last',KeyL:'around'}[event.code]
  if(!action) return false
  event.preventDefault()
  if(!event.repeat) run(action)
  return true
}

export function shadeLoop(element,doc,range){
  element.hidden=!range
  if(!range) return
  const step=100/Math.max(1,doc.frames-1)
  element.style.left=Math.max(0,(range.first-.5)*step)+'%'
  element.style.right=Math.max(0,(doc.frames-1.5-range.last)*step)+'%'
}

// The timeline and proposal comparison share one range. Each surface
// controls its own playback and current frame.
export function loopControls(root,read,change){
  const get=name=>root.querySelector('[data-loop="'+name+'"]')
  root.append(document.getElementById('loop-template').content.cloneNode(true))
  function run(action,n){
    const {doc,frame,range}=read()
    change(loopRange(doc,n??frame,action,range),n)
  }
  for(const b of root.querySelectorAll('button')) b.onclick=()=>run(b.dataset.mark??b.dataset.loop)
  for(const name of ['first','last']){
    const input=get(name)
    input.onchange=()=>{
      const n=input.valueAsNumber
      if(Number.isInteger(n) && input.validity.valid) run(name,n)
      else show()
    }
    input.onkeydown=e=>{
      if(e.key==='Escape') show()
      if(e.key==='Enter' || e.key==='Escape'){e.preventDefault();input.blur()}
    }
  }
  function show(){
    const {doc,range}=read()
    root.hidden=!range
    if(!range) return
    for(const name of ['first','last']){
      const input=get(name)
      input.max=doc.frames-1
      input.value=range[name]
    }
    const count=range.last-range.first+1
    get('guides').hidden=!doc.guides?.length
    get('length').textContent=count+' f · '+(count/doc.fps).toFixed(2)+' s'
  }
  return {show,run,shortcut:event=>loopShortcut(event,run)}
}
