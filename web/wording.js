import {visibleLayers} from '../src/group.js'
import {brief,editableText,textLayers,entranceLength,layerRange,replaceText} from '../src/document.js'
import {inlineSvg as svg} from '../src/render.js'

// A private draft until Apply. The preview is local and shows the entire
// composition. The downloaded proposal contains only the changed text.
export function wording({sample,source,download,commit}){
  const $=id=>document.getElementById(id)
  const dialog=$('wording'),fields=$('word-fields'),picture=$('word-picture')
  const status=$('word-status'),time=$('word-frame'),compare=$('word-compare')
  const save=$('word-download'),apply=$('word-apply'),check=$('word-check')
  let session
  function close(){
    session=null
    fields.replaceChildren()
    picture.replaceChildren()
    status.textContent=check.textContent=''
    dialog.close()
  }
  dialog.oncancel=e=>{e.preventDefault();close()}
  $('word-close').onclick=close
  apply.onclick=()=>{
    const {next}=session
    close()
    commit(next)
  }
  save.onclick=async()=>{
    const current=session
    const {doc,ops}=current
    save.disabled=true
    try{
      const {base}=await brief(doc,ops.map(op=>op.id))
      if(current!==session || current.ops!==ops) return
      const payload=new Blob([JSON.stringify({base,ops},null,2)],{type:'application/json'})
      download(payload,'.proposal.json','Genesis-text')
      status.textContent='Review using Text only · '+ops.map(op=>op.id).join(', ')
    }catch(error){
      if(current===session && current.ops===ops) status.textContent=error.message
    }finally{
      if(current===session && current.ops===ops) save.disabled=false
    }
  }
  function render(){
    const {doc,next,ops,original}=session
    const frame=time.valueAsNumber
    $('word-time').textContent='Frame '+frame
    compare.textContent=original?'Show edits':'Show original'
    picture.innerHTML=svg(original||!next?doc:next,frame,sample,source)
    const box=picture.firstElementChild.getBoundingClientRect()
    const outside=[],absent=[]
    for(const {id} of ops){
      const layer=picture.querySelector('[data-layer="'+id+'"]')
      if(!layer || Number(layer.getAttribute('opacity'))===0){
        absent.push(id)
        continue
      }
      const b=layer.getBoundingClientRect()
      if(b.left<box.left-0.5 || b.right>box.right+0.5 || b.top<box.top-0.5 || b.bottom>box.bottom+0.5)
        outside.push(id)
    }
    check.classList.toggle('warning',!!outside.length)
    check.textContent=!next?'Showing original until the text is valid.':
      [outside.length?'May extend off canvas · '+outside.join(', '):'',
       absent.length?'Out of view at this frame · '+absent.join(', '):''].filter(Boolean).join('  /  ') ||
       'Scrub to check the wording against the artwork.'
  }
  time.oninput=render
  compare.onclick=()=>{session.original=!session.original;render()}
  function update(){
    const {doc,inputs}=session
    const ops=[]
    for(const [layer,input] of inputs){
      if(layer.text!==input.value) ops.push({op:'set',id:layer.id,values:{text:input.value}})
    }
    session.ops=ops
    session.original=false
    session.next=null
    try{
      session.next=ops.length?replaceText(doc,ops,ops.map(op=>op.id)):doc
      status.textContent=ops.length?ops.length+' layer'+(ops.length===1?'':'s')+' changed · One undo step':'No changes yet'
    }catch(error){status.textContent=error.message}
    status.classList.toggle('warning',!session.next)
    apply.disabled=compare.disabled=save.disabled=!session.next || !ops.length
    render()
  }
  return (doc,frame,proposal,scope)=>{
    $('word-title').textContent=proposal?'Adjust proposed text':'Edit text'
    const layers=proposal?textLayers(doc,scope):visibleLayers(doc).filter(editableText)
    const inputs=new Map()
    session={doc,inputs}
    picture.style.setProperty("--word-width",48*doc.width/doc.height+"dvh")
    picture.style.setProperty("--word-mobile",23*doc.width/doc.height+"dvh")
    time.max=doc.frames-1
    time.value=frame
    for(const layer of layers.toReversed()){
      const row=document.createElement('section')
      const heading=document.createElement('div')
      heading.className='line'
      const label=document.createElement('label')
      label.textContent=layer.name||layer.id
      label.title=layer.id
      const {first,last,fadeIn,lead=0}=layerRange(layer,doc.frames)
      const at=Math.min(last,first+Math.max(0,entranceLength(layer)-lead,fadeIn-lead))
      const jump=document.createElement('button')
      jump.textContent='Frame '+at
      jump.title='Show '+layer.id+' at frame '+at
      jump.onclick=()=>{time.value=at;render()}
      const input=document.createElement('textarea')
      input.id='word-'+layer.id+'-input'
      label.htmlFor=input.id
      input.rows=Math.min(6,layer.text.split('\n').length)
      input.wrap='off'
      input.value=proposal?proposal.layers.find(l=>l.id===layer.id).text:layer.text
      input.oninput=update
      inputs.set(layer,input)
      heading.append(label,jump)
      row.append(heading,input)
      fields.append(row)
    }
    dialog.showModal()
    fields.scrollTop=0
    update()
  }
}
