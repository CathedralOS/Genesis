import {inlineSvg} from '../src/render.js'
import {color} from '../src/paint.js'
import {batchCsv,tableHeaders,tableRows,rowsToBatch,importTable,pasteCells,readCell} from '../src/table.js'
import {validVariantName,validateValue,fillVariant,reviewBatch,maxReply,maxVariants} from '../src/template.js'

const el=(tag,text)=>{
  const node=document.createElement(tag)
  if(text!==undefined) node.textContent=text
  return node
}

export function tableEditor({sample,source,download,accept}){
  const $=id=>document.getElementById('table-'+id)
  const dialog=$('dialog'),strip=$('strip'),time=$('time')
  const head=$('grid').tHead,body=$('grid').tBodies[0]
  let live,observer,editing
  const prepared=()=>live.prepared
  const brief=()=>prepared().brief
  const batch=()=>rowsToBatch(brief(),live.rows)
  const cell=(i,j)=>body.rows[i].cells[j+1].querySelector('textarea')
  function status(text,error=false){
    $('status').textContent=text
    $('status').classList.toggle('invalid',error)
  }
  function close(){
    observer?.disconnect()
    dialog.close()
    for(const node of [strip,head,body]) node.replaceChildren()
    live=observer=editing=null
  }
  $('close').onclick=$('cancel').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}

  // A snapshot shares unchanged strings, but owns its rows. Keystrokes
  // in one cell coalesce until focus changes or a block is pasted.
  function snapshot(){
    const {rows,index,col,external}=live
    return {rows:rows.map(row=>row.slice()),index,col,external}
  }
  function remember(input){
    if(!input || editing!==input){
      live.undo.push(snapshot())
      if(live.undo.length>40) live.undo.shift()
      live.redo.length=0
    }
    editing=input
  }
  function restore(from,to){
    if(!from.length) return
    to.push(snapshot())
    Object.assign(live,from.pop())
    build()
  }
  $('undo').onclick=()=>restore(live.undo,live.redo)
  $('redo').onclick=()=>restore(live.redo,live.undo)
  dialog.onkeydown=e=>{
    if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase()==='z'){
      e.preventDefault()
      $(e.shiftKey?'redo':'undo').click()
    }
  }

  function select(i,j){
    live.index=i
    live.col=j
    for(const [k,item] of Array.from(strip.children).entries()){
      item.setAttribute('aria-pressed',i===k)
      body.rows[k].classList.toggle('current',i===k)
    }
    strip.children[i].scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function focus(i,j){
    const input=cell(i,j)
    input.focus({preventScroll:true})
    input.scrollIntoView({block:'nearest',inline:'nearest'})
    input.select()
  }
  function preview(i){
    const item=strip.children[i],image=item.firstChild
    image.replaceChildren()
    if(!live.visible.has(i) || live.errors[i]) return
    try{
      const {values}=rowsToBatch(brief(),[live.rows[i]]).variants[0]
      const doc=fillVariant(prepared(),values)
      image.innerHTML=inlineSvg(doc,Number(time.value),sample,source)
    }catch(error){
      live.errors[i]=error.message
      image.textContent='Check row'
      state()
    }
  }
  function frame(){
    $('at').textContent=time.value
    for(const i of live.visible) preview(i)
  }
  time.oninput=frame
  function state(){
    const count=live.rows.length
    const invalid=live.errors.findIndex(Boolean)
    $('save').disabled=$('accept').disabled=invalid!==-1
    $('copy').disabled=$('add').disabled=count===maxVariants
    $('delete').disabled=count===1
    $('undo').disabled=!live.undo.length
    $('redo').disabled=!live.redo.length
    $('count').textContent=count+' / '+maxVariants
    $('accept').textContent=live.external?'Use external rows':'Use rows'
    if(invalid!==-1) status('Row '+(invalid+1)+' · '+live.errors[invalid],true)
    else status(live.external?'No revision in this table. Review before linking it to this master.':
      'Use rows replaces the draft. The project stays unchanged.')
  }
  function check(changed){
    const input=batch()
    const names=input.variants.map(r=>r.name.trim())
    for(const [i,row] of input.variants.entries()){
      const prior=live.errors[i]
      const item=strip.children[i]
      const errors=[]
      const mark=(j,error)=>{
        const input=cell(i,j)
        input.setAttribute('aria-invalid',!!error)
        input.title=error || input.value || input.placeholder
        if(error) errors.push(error)
      }
      mark(0,!validVariantName(row.name)?'Use a name of 1–64 characters':
        names.indexOf(names[i])!==i?'Choose a distinct name':'')
      if(changed===i || changed===undefined || prior){
        for(const [j,field] of brief().fields.entries()){
          const value=Object.hasOwn(row.values,field.key)?row.values[field.key]:undefined
          let error=''
          try{if(value!==undefined) validateValue(field,value)}catch(e){error=e.message}
          mark(j+1,error)
          if(field.type==='color'){
            const swatch=cell(i,j+1).previousSibling
            swatch.value=color(value)?value:field.value
          }
        }
      }
      live.errors[i]=errors[0]
      item.lastChild.textContent=(i+1)+' · '+row.name
      item.classList.toggle('invalid',!!errors.length)
      if(errors.length) item.firstChild.textContent='Check row'
      else if(changed===i || prior || changed===undefined) preview(i)
    }
    state()
  }

  function addCell(tr,i,j,field){
    const td=el('td'),input=el('textarea')
    input.rows=field?.lines>1?Math.min(field.lines,4):1
    input.wrap='off'
    input.spellcheck=false
    input.value=live.rows[i][j]
    input.placeholder=field?.value??(field?'Master image':'Required')
    input.setAttribute('aria-label','Row '+(i+1)+' '+(field?.key??'name'))
    if(field?.type==='color'){
      const swatch=el('input')
      swatch.type='color'
      swatch.setAttribute('aria-label','Pick '+field.key+' for row '+(i+1))
      swatch.onfocus=()=>select(i,j)
      swatch.oninput=()=>{input.value=swatch.value;input.oninput()}
      swatch.onblur=()=>{editing=null}
      td.append(swatch)
      td.className='colour'
    }else if(field?.type==='image'){
      const choices=el('select')
      choices.setAttribute('aria-label','Choose '+field.key+' for row '+(i+1))
      choices.append(new Option('Master image',''),...field.choices.map(v=>new Option(v,v)))
      choices.value=input.value
      choices.onfocus=()=>select(i,j)
      choices.onchange=()=>{input.value=choices.value;input.oninput();editing=null}
      td.append(choices)
      td.className='image'
    }
    if(field?.type==='text') td.className=field.limit<=16?'short':'long'
    td.append(input)
    tr.append(td)
    input.onfocus=()=>select(i,j)
    input.onblur=()=>{editing=null}
    input.oninput=()=>{
      remember(input)
      live.rows[i][j]=input.value
      if(field?.type==='image') td.firstChild.value=input.value
      check(i)
    }
    input.onkeydown=e=>{
      if(e.isComposing || e.key!=='Enter' || e.shiftKey && field?.lines>1) return
      e.preventDefault()
      const to=i+(e.shiftKey?-1:1)
      if(live.rows[to]) focus(to,j)
    }
    input.onpaste=e=>{
      const text=e.clipboardData.getData('text/plain')
      if(!text.includes('\t') && (!/[\r\n]/.test(text) || field?.lines>1)) return
      e.preventDefault()
      try{
        const next=pasteCells(live.rows,i,j,text)
        remember()
        live.rows=next
        build()
      }catch(error){status(error.message,true)}
    }
  }
  function build(){
    editing=null
    observer?.disconnect()
    strip.replaceChildren()
    head.replaceChildren()
    body.replaceChildren()
    const columns=tableHeaders(brief())
    const header=el('tr')
    header.append(el('th','#'))
    for(const [j,key] of columns.entries()){
      const th=el('th'),f=brief().fields[j-1]
      th.append(el('b',key),el('small',!f?'Required':f.type==='text'?f.lines+' line'+(f.lines>1?'s':'')+' · '+f.limit:
        f.type==='color'?'Hex color':f.choices.length+' images'))
      th.title=key
      header.append(th)
    }
    head.append(header)
    live.visible=new Set()
    live.errors=[]
    // Only keep visible posters mounted, even with 32 complex versions.
    const current=observer=new IntersectionObserver(entries=>{
      if(current!==observer) return
      for(const {target,isIntersecting} of entries){
        const i=Number(target.dataset.index)
        if(isIntersecting) live.visible.add(i)
        else live.visible.delete(i)
        if(!live.errors[i]) preview(i)
      }
    },{root:strip})
    for(const [i] of live.rows.entries()){
      const tr=el('tr')
      tr.append(el('th',i+1))
      for(let j=0;j<columns.length;j++) addCell(tr,i,j,brief().fields[j-1])
      body.append(tr)
      const item=el('button')
      item.dataset.index=i
      item.append(el('div'),el('span'))
      item.onclick=()=>focus(i,live.col)
      strip.append(item)
      observer.observe(item)
    }
    check()
    focus(live.index,live.col)
  }
  function add(copy){
    remember()
    const row=copy?live.rows[live.index].slice():Array(brief().fields.length+1).fill('')
    let n=live.rows.length+1
    while(live.rows.some(cells=>cells[0].trim()==='Variant '+n)) n++
    row[0]='Variant '+n
    live.index=live.rows.push(row)-1
    live.col=0
    build()
  }
  $('add').onclick=()=>add(false)
  $('copy').onclick=()=>add(true)
  $('delete').onclick=()=>{
    remember()
    live.rows.splice(live.index,1)
    live.index=Math.min(live.index,live.rows.length-1)
    build()
  }
  $('open').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0]
    $('file').value=''
    if(!file) return
    const current=live
    const ticket=++live.ticket
    try{
      if(file.size>maxReply) throw Error('Table exceeds 4 MiB')
      const text=new TextDecoder('utf8',{fatal:true}).decode(await file.arrayBuffer())
      if(live!==current || ticket!==live.ticket) return
      const {rows,bound}=importTable(brief(),text,{manual:true})
      remember()
      Object.assign(live,{rows,index:0,col:0,external:!bound})
      build()
    }catch(error){if(live===current && ticket===live.ticket) status(error.message,true)}
  }
  $('save').onclick=()=>{
    try{
      const csv=batchCsv(prepared(),batch())
      download(new Blob([csv],{type:'text/csv;charset=utf-8'}),'.variants.csv')
    }catch(error){status(error.message,true)}
  }
  $('accept').onclick=()=>{
    try{
      const input=batch()
      reviewBatch(prepared(),input)
      const index=live.index,at=Number(time.value)
      close()
      accept(input.variants,index,at)
    }catch(error){status(error.message,true)}
  }
  return (prepared,variants,index,at)=>{
    const {doc,brief}=prepared
    live={prepared,rows:tableRows(brief,variants),index,col:0,external:false,undo:[],redo:[],ticket:0}
    strip.classList.toggle('wide',doc.width>=doc.height)
    strip.style.setProperty('--ratio',doc.width/doc.height)
    time.max=doc.frames-1
    time.value=at
    $('at').textContent=at
    dialog.showModal()
    build()
  }
}
