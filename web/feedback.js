import {reviewProposal} from '../src/review.js'
import {revision} from '../src/document.js'
import {checkComment,feedback,makeNotes,maxNoteBytes,maxNotes,readNotes} from '../src/feedback.js'

const $=id=>document.getElementById('feedback-'+id)
const pick=id=>document.getElementById('pick-'+id)
const label=({first,last})=>first===last?'Frame '+first:'Frames '+first+'–'+last
const json=value=>new Blob([JSON.stringify(value,null,2)],{type:'application/json'})

// Keep comments through Back → Review edits, limited to the same live
// proposal. A project load, discard or apply drops the proposal reference.
export function feedbackPanel({sample,download,getLoop,pause,seek,restore,read,compare}){
  const drafts=new WeakMap()
  const text=$('text'),status=$('status'),panel=$('panel')
  let draft,signature,editing,range=false,version=0
  function busy(active){
    pick('apply').disabled=pick('save').disabled=active
    $('load').disabled=$('compare').disabled=active
  }
  function show(open){
    pause()
    panel.hidden=!open
    pick('edits').hidden=pick('list').hidden=open
    $('toggle').setAttribute('aria-pressed',open)
    draw()
  }
  $('toggle').onclick=()=>show(panel.hidden)
  $('back').onclick=()=>read().revised?back():show(false)
  function reset(){
    editing=undefined
    range=false
    text.value=''
    status.textContent=''
  }
  function match(){return !!signature && (!draft.notes.length || draft.proposal===signature)}
  function location(){
    if(editing!==undefined) return draft.notes[editing]
    if(range && getLoop()) return getLoop()
    const {frame}=read()
    return {first:frame,last:frame}
  }
  function head(){
    if(panel.hidden || !draft) return
    const {frame}=read(),loop=getLoop()
    if(!loop) range=false
    $('frame').textContent=editing===undefined?'Frame '+frame:label(location())
    $('frame').setAttribute('aria-pressed',!range)
    $('frame').disabled=editing!==undefined
    $('loop').hidden=!loop || editing!==undefined
    $('loop').setAttribute('aria-pressed',range)
    if(loop) $('loop').textContent='Loop '+loop.first+'–'+loop.last
    for(const [i,card] of Array.from($('list').children).entries()){
      const {first,last}=draft.notes[i]
      card.classList.toggle('current',frame>=first && frame<=last)
    }
  }
  $('frame').onclick=()=>{range=false;head()}
  $('loop').onclick=()=>{range=true;head()}
  function row(item,i){
    const card=document.createElement('div'),body=document.createElement('p')
    const action=(name,run)=>{
      const b=document.createElement('button')
      b.textContent=name
      b.onclick=run
      card.append(b)
    }
    action(label(item),()=>seek(item.first))
    action('Edit',()=>{
      pause()
      editing=i
      text.value=item.text
      range=false
      draw()
      text.focus()
    })
    action('Delete',()=>{
      if(!confirm('Delete the note at '+label(item)+'?')) return
      draft.notes.splice(i,1)
      reset()
      draw()
    })
    body.textContent=item.text
    card.append(body)
    return card
  }
  function draw(){
    const {doc,revised}=read()
    const count=draft.notes.length,valid=match(),other=count>0 && !valid
    $('toggle').textContent=count?'Notes · '+count:'Notes'
    $('marks').replaceChildren()
    if(valid) for(const item of draft.notes){
      const mark=document.createElement('span')
      mark.style.left=100*item.first/doc.frames+'%'
      mark.style.width=100*(item.last+1-item.first)/doc.frames+'%'
      $('marks').append(mark)
    }
    panel.classList.toggle('checking',!!revised)
    $('toggle').hidden=!!revised
    $('compose').hidden=!valid || !!revised
    $('compare').disabled=!valid || !count
    $('load').hidden=$('request').hidden=!!revised
    $('back').textContent=revised?'‹ Return to notes':'‹ Edits'
    $('help').hidden=!!revised
    $('details').hidden=!revised
    $('details').open=false
    $('details').querySelector('pre').textContent=revised?JSON.stringify(revised.patch.ops,null,2):''
    $('mismatch').hidden=!other
    $('load').disabled=!signature
    $('request').disabled=!valid || !count
    $('save').disabled=!count
    $('add').textContent=editing!==undefined?'Update':'Add note'
    $('cancel').hidden=editing===undefined
    $('add').disabled=count>=maxNotes && editing===undefined
    $('list').replaceChildren(...(valid?draft.notes.map(row):[]))
    if(other) status.textContent='Your notes belong to another selection. Restore those edits or save the notes separately.'
    else if(!valid) status.textContent='Choose valid edits before adding notes.'
    else if($('add').disabled) status.textContent='Up to 64 notes per proposal.'
    head()
  }
  function saveComment(){
    if(!match() || $('add').disabled) return
    try{
      const {first,last}=location()
      const item=checkComment(read().doc,{first,last,text:text.value.trim()})
      if(editing===undefined) draft.notes.push(item)
      else draft.notes[editing]=item
      draft.notes.sort((a,b)=>a.first-b.first || a.last-b.last)
      draft.proposal=signature
      draft.keep=read().keep
      reset()
      draw()
    }catch(error){status.textContent=error.message}
  }
  $('add').onclick=saveComment
  $('cancel').onclick=()=>{reset();draw()}
  text.onfocus=pause
  text.onkeydown=e=>{
    if(e.key==='Enter' && (e.metaKey || e.ctrlKey)){e.preventDefault();saveComment()}
  }
  $('restore').onclick=()=>restore(draft.keep)
  $('clear').onclick=()=>{
    if(!confirm('Clear all notes for the previous selection?')) return
    draft.notes=[]
    reset()
    draw()
  }
  const file=()=>makeNotes(read().doc,read().patch.base,draft.proposal,draft.notes)
  $('save').onclick=()=>download(json(file()),'.review.notes.json','Genesis')
  $('request').onclick=async()=>{
    const id=version
    const {doc,scope,result}=read()
    try{
      const reply=await feedback(doc,result.patch,file(),scope,sample)
      if(id===version) download(json(reply),'.revision-request.json','Genesis')
    }catch(error){if(id===version) status.textContent=error.message}
  }
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    const input=e.target.files[0],id=++version
    e.target.value=''
    if(!input) return
    const {doc,result,keep}=read()
    try{
      if(input.size>maxNoteBytes) throw Error('Use review notes up to 256 KiB')
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await input.arrayBuffer())
      const checked=await readNotes(doc,result.patch,JSON.parse(raw))
      if(id!==version || (draft.notes.length || text.value) && !confirm('Replace your current notes?')) return
      Object.assign(draft,{notes:checked.notes,proposal:checked.proposal,keep})
      reset()
      draw()
      seek(draft.notes[0].first)
    }catch(error){if(id===version) status.textContent=error.message}
  }
  async function select(){
    const id=++version,{patch,result}=read()
    signature=null
    if(!draft){
      draft=drafts.get(patch)??{notes:[]}
      drafts.set(patch,draft)
    }
    reset()
    draw()
    if(!result?.patch) return
    const digest=await revision(result.patch)
    if(id!==version) return
    signature=digest
    status.textContent=''
    draw()
  }
  function back(){
    ++version
    busy(false)
    status.textContent=''
    compare(null)
    draw()
  }
  $('compare').onclick=()=>{
    pause()
    $('reply').click()
  }
  $('reply').onchange=async e=>{
    const input=e.target.files[0]
    e.target.value=''
    if(!input || !match() || !draft.notes.length) return
    const id=++version,{doc,scope}=read()
    busy(true)
    status.textContent='Checking revision…'
    try{
      if(input.size>4194304) throw Error('Use a replacement proposal up to 4 MiB')
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await input.arrayBuffer())
      const patch=JSON.parse(raw)
      // Revalidate the replacement against the unchanged document and the
      // exact original authority. Never layer replies on top of one another.
      const review=await reviewProposal(doc,patch,scope,sample)
      if(id!==version || panel.hidden) return
      status.textContent=''
      compare({doc:review.full,patch,frames:review.items.flatMap(item=>item.frames)})
      draw()
      $('scroll').scrollTop=0
    }catch(error){
      if(id!==version) return
      if(read().revised) back()
      status.textContent='Revision rejected. '+error.message
      $('scroll').scrollTop=0
    }finally{
      if(id===version){
        busy(false)
        if(panel.hidden) status.textContent=''
      }
    }
  }
  function close(){
    ++version
    draft=signature=null
    reset()
    panel.hidden=true
    pick('edits').hidden=pick('list').hidden=false
    $('toggle').hidden=false
    $('toggle').setAttribute('aria-pressed',false)
    $('marks').replaceChildren()
    $('details').querySelector('pre').textContent=''
    $('list').replaceChildren()
  }
  return {select,head,close,back}
}
