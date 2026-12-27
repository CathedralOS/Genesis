import {hasCopies,listCopies,saveCopy,readCopy,deleteCopy} from './recovery-db.js'

export function recovery({state,pause,notify,restore,download}){
  const $=id=>document.getElementById(id)
  const dialog=$('recovery-dialog'),icon=$('recovery'),list=$('copies')
  const toggle=$('recovery-toggle'),message=$('recovery-message')
  let session={enabled:false},available=false,busy=false

  function indicator(){
    const {enabled,pending,writing,error}=session
    const status=error?'error':enabled?(pending||writing?'writing':'on'):available?'available':'off'
    const label={
      on:'Recovery copy up to date',writing:'Updating recovery copy',off:'Local recovery is off',
      available:'Local recovery copies available',error:'Recovery stopped. Use Save to keep your work.'
    }[status]
    icon.dataset.status=status
    icon.title=label
    icon.setAttribute('aria-label',label)
  }
  function stop(target,error){
    clearTimeout(target.timer)
    target.error=error.message
    target.enabled=false
    target.entry=null
    target.pending=null
    if(session===target){
      indicator()
      if(!dialog.open) notify(error.message)
    }else notify('Previous recovery copy could not be updated.')
  }

  // Each project has its own queue. Keep the latest accepted edit while an
  // earlier write commits. Never read the preview or a canvas drag draft.
  function flush(target=session){
    clearTimeout(target.timer)
    if(target.writing) return target.writing
    if(!target.enabled || !target.pending) return
    target.writing=(async()=>{
      while(target.pending){
        const snapshot=target.pending
        target.pending=null
        target.entry=await saveCopy(snapshot,target.entry)
        available=true
      }
    })().catch(error=>stop(target,error)).finally(()=>{
      target.writing=null
      indicator()
    })
    indicator()
    return target.writing
  }
  function changed(){
    if(!session.enabled) return
    session.pending=state()
    clearTimeout(session.timer)
    session.timer=setTimeout(flush,250)
    indicator()
  }
  function switchProject(entry){
    // Finish the pending snapshot of the old document under its own ID.
    flush()
    session={enabled:!!entry,entry}
    indicator()
  }
  addEventListener('pagehide',()=>flush())
  document.addEventListener('visibilitychange',()=>{if(document.hidden) flush()})

  function element(tag,text){
    const node=document.createElement(tag)
    if(text!==undefined) node.textContent=text
    return node
  }
  function action(title,click){
    const button=element('button',title)
    button.onclick=()=>perform(click)
    return button
  }
  function row(entry){
    const item=element('li')
    const active=session.entry?.id===entry.id
    const label=element('div')
    const title=element('strong',entry.title)
    title.title=entry.title
    const when=new Date(entry.updated).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
    label.append(title,element('small',when+' · Frame '+entry.frame+' · '+entry.width+' × '+entry.height))
    const buttons=element('div')
    const open=action(active && session.enabled?'Current':'Restore',async()=>{
      const snapshot=await readCopy(entry)
      if(restore(snapshot,entry)) dialog.close()
    })
    open.disabled=active && session.enabled
    const file=action('Download',async()=>{
      const {doc}=await readCopy(entry)
      download(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),'.genesis.json',doc.title)
    })
    const remove=action('Delete',async()=>{
      if(!confirm('Delete this browser copy of “'+entry.title+'”? The current project and downloaded files will stay intact.')) return
      await deleteCopy(entry)
      if(active) switchProject()
    })
    remove.className='delete-copy'
    buttons.append(open,file,remove)
    item.append(label,buttons)
    return item
  }
  async function perform(operation){
    if(busy) return
    busy=true
    $('recovery-panel').inert=true
    $('recovery-close').disabled=true
    message.textContent=''
    toggle.disabled=true
    try{
      await flush()
      if(operation){
        try{ await operation() }catch(error){ message.textContent=error.message }
      }
      if(!dialog.open) return
      const entries=await listCopies()
      available=!!entries.length
      if(session.entry && !entries.some(e=>e.id===session.entry.id && e.version===session.entry.version)){
        stop(session,Error('This copy changed elsewhere. Use Save or turn on a separate copy.'))
      }
      list.replaceChildren(...entries.map(row))
      $('no-copies').hidden=available
      toggle.disabled=false
    }catch(error){
      message.textContent=error.message
    }finally{
      if(!message.textContent) message.textContent=session.error||''
      $('recovery-state').textContent=session.enabled?'On for this project':session.entry?'Updates paused':'Off for this project'
      toggle.textContent=session.enabled?'Pause':session.entry?'Resume':'Turn on'
      toggle.classList.toggle('primary',!session.enabled)
      $('recovery-panel').inert=false
      $('recovery-close').disabled=false
      busy=false
      indicator()
    }
  }
  toggle.onclick=()=>perform(async()=>{
    if(session.enabled){
      session.enabled=false
    }else{
      session.error=null
      session.enabled=true
      changed()
      await flush()
    }
  })
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  dialog.onclose=()=>list.replaceChildren()
  $('recovery-close').onclick=()=>dialog.close()
  icon.onclick=()=>{
    pause()
    list.replaceChildren()
    $('no-copies').hidden=true
    dialog.showModal()
    perform()
  }
  indicator()
  hasCopies().then(found=>{
    if(found && !session.entry){available=true;indicator()}
  }).catch(()=>{}) // Browsers can block storage. Save and Open remain usable.
  return {changed,switchProject}
}
