import {tableEditor} from './table.js'
import {parseBatch} from '../src/table.js'
import {proofEditor} from './proof.js'
import {createElement,Play,Pause,X} from 'lucide'
import {maxDocument} from '../src/assets.js'
import {importStill} from './image.js'
import {storedArchive} from '../src/frames.js'
import {inlineSvg,svg} from '../src/render.js'
import {prepareTemplate,fieldChoices,fillVariant,reviewBatch,checkLibrary,maxVariants,maxReply,validKey} from '../src/template.js'
import {canvasFrame} from './canvas.js'

const json=value=>new Blob([JSON.stringify(value)],{type:'application/json'})
const el=(tag,text)=>{
  const node=document.createElement(tag)
  if(text!==undefined) node.textContent=text
  return node
}
const initial=()=>[{name:'Variant 1',values:{}}]
const address=pair=>pair.join(' · ')
async function read(file,max,parse=JSON.parse){
  if(file.size>max) throw Error('File exceeds '+max/1048576+' MiB')
  return parse(new TextDecoder('utf8',{fatal:true}).decode(await file.arrayBuffer()))
}

export function templateEditor({sample,source,download,apply,cancel}){
  const $=name=>document.getElementById('tpl-'+name)
  const dialog=$('dialog'),target=$('target'),key=$('key'),time=$('time'),paper=$('paper')
  let live,raf,busy=false
  const row=()=>live.rows[live.index]
  const template=()=>live.template
  const batch=()=>({base:live.prepared.brief.base,variants:live.rows})
  function status(message,error=false){
    $('status').textContent=message
    $('status').classList.toggle('invalid',error)
  }
  function pause(){
    if(!raf) return
    cancelAnimationFrame(raf)
    raf=null
    $('play').replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    dialog.close()
    paper.replaceChildren()
    $('chips').replaceChildren()
    cancel()
  }
  $('close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();if(!busy) close()}

  async function run(action){
    if(busy) return
    pause()
    busy=dialog.inert=true
    try{await action()}catch(error){status(error.message,true)}
    finally{busy=dialog.inert=false}
  }
  function file(button,input,action){
    $(button).onclick=()=>$(input).click()
    $(input).onchange=()=>{
      const selected=$(input).files[0]
      $(input).value=''
      if(selected) run(()=>action(selected))
    }
  }
  function draw(){
    const doc=live.master?live.doc:live.preview
    paper.innerHTML=inlineSvg(doc,Number(time.value),sample,source)
    $('at').textContent=time.value+' / '+time.max
    $('compare').setAttribute('aria-pressed',live.master)
  }
  time.oninput=()=>{pause();draw()}
  $('play').onclick=()=>{
    if(raf) return pause()
    const start=performance.now(),first=Number(time.value)
    function tick(t){
      const n=(first+Math.floor(Math.max(0,t-start)*live.doc.fps/1000))%live.doc.frames
      if(n!==Number(time.value)){time.value=n;draw()}
      raf=requestAnimationFrame(tick)
    }
    $('play').replaceChildren(createElement(Pause))
    raf=requestAnimationFrame(tick)
  }
  $('compare').onclick=()=>{live.master=!live.master;update()}

  function update(){
    let valid=!!live.prepared && live.edit
    live.preview=live.doc
    try{
      if(valid){
        if(!row().name.trim() || live.rows.some(r=>r!==row() && r.name.trim()===row().name.trim()))
          throw Error('Each variant needs a distinct name')
        live.preview=fillVariant(live.prepared,row().values)
        status(live.master?'Showing master':live.rows.length+' '+(live.rows.length===1?'variant':'variants')+' · Check text fit before export')
      }else status(live.prepared?'Open Variants to try your fields.':'Choose a field or load a template.')
    }catch(error){
      valid=false
      status(error.message,true)
    }
    for(const id of ['export','write','format','duplicate','row','proof']) $(id).disabled=!valid
    $('duplicate').disabled=!valid || live.rows.length>=maxVariants
    $('apply').disabled=!valid || live.master
    $('delete').disabled=live.rows.length===1
    $('compare').disabled=!live.edit
    for(const id of ['brief','variants','save','import','table']) $(id).disabled=!live.prepared
    draw()
  }
  function remove(title,action){
    const button=el('button')
    button.title=title
    button.setAttribute('aria-label',title)
    button.append(createElement(X))
    button.onclick=()=>run(action)
    return button
  }

  function selected(){return live.available[target.value]}
  function matches(){
    const c=selected()
    return c?live.available.filter(item=>item.type===c.type && item.value===c.value):[]
  }
  function choose(){
    const c=selected(),count=matches().length
    $('limit-wrap').hidden=c?.type!=='text'
    $('limit').value=512
    $('link-wrap').hidden=count<2
    $('link-wrap').querySelector('span').textContent='Link all '+count+' matching properties'
    $('link').checked=false
    $('add').disabled=!c || template().fields.length>=64
  }
  target.onchange=choose
  function design(){
    const {fields,images={}}=template()
    const bound=new Set(fields.flatMap(f=>f.targets.map(address)))
    live.available=live.choices.filter(c=>!bound.has(address([c.id,c.property])))
    target.replaceChildren()
    for(const [i,c] of live.available.entries()){
      const value=c.type==='image'?'PNG':c.value.slice(0,38)
      target.add(new Option(address([c.id,c.property,value]),i))
    }
    if(!live.available.length) target.add(new Option('No properties available',''))
    const i=live.available.findIndex(c=>c.id===live.selected)
    if(i!==-1) target.value=i
    choose()
    key.value=$('label').value=''
    $('list').replaceChildren()
    for(const f of fields){
      const item=el('div'),label=el('div')
      label.append(el('b',f.key),el('small',f.targets.map(address).join(', ')))
      item.append(label,remove('Remove '+f.key,async()=>{
        await setTemplate({...template(),fields:fields.filter(g=>g!==f)})
        for(const r of live.rows) delete r.values[f.key]
      }))
      $('list').append(item)
    }
    $('library').hidden=!live.choices.some(c=>c.type==='image') && !Object.keys(images).length
    $('chips').replaceChildren()
    for(const [name,data] of Object.entries(images)){
      const tag=el('div'),img=el('img')
      img.src=source(data)
      img.alt=''
      tag.append(img,el('small',name),remove('Remove '+name,async()=>{
        const remaining={...images}
        delete remaining[name]
        const used=live.prepared?.brief.fields.some(f=>f.type==='image' &&
          live.rows.some(r=>r.values[f.key]===name))
        if(used) throw Error('An existing variant uses this image')
        await setTemplate({...template(),images:remaining})
      }))
      $('chips').append(tag)
    }
  }
  async function setTemplate(next,replace=false){
    const prepared=next.fields?.length || replace?await prepareTemplate(live.doc,next):null
    if(!prepared) await checkLibrary(next.images??{})
    live.template=next
    live.prepared=prepared
    if(replace || !prepared){live.rows=initial();live.index=0}
    show(false)
  }
  $('add').onclick=()=>run(async()=>{
    const list=$('link').checked?matches():[selected()]
    const field={key:key.value.trim(),targets:list.map(c=>[c.id,c.property])}
    if(selected().type==='text') field.limit=Number($('limit').value)
    await setTemplate({...template(),fields:[...template().fields,field]})
  })
  file('image','png',async file=>{
    const label=$('label').value.trim(),images=template().images??{}
    if(!validKey(label) || Object.hasOwn(images,label)) throw Error('Enter a unique image label starting with a letter')
    if(Object.keys(images).length>=32) throw Error('Use up to 32 images')
    const encoded=await importStill(file)
    await setTemplate({...template(),images:{...images,[label]:encoded}})
  })
  file('load','file',async file=>setTemplate(await read(file,maxDocument),true))
  $('save').onclick=()=>download(json(template()),'.template.json')
  $('brief').onclick=()=>download(json(live.prepared.brief),'.brief.json','Genesis')
  file('import','response',async file=>{
    if(!live.prepared) throw Error('Load a template first')
    const input=await read(file,maxReply,text=>parseBatch(live.prepared.brief,text))
    reviewBatch(live.prepared,input)
    live.rows=input.variants
    live.index=0
    show(true)
  })

  function edit(){
    const current=row(),selector=$('row')
    selector.replaceChildren(...live.rows.map((r,i)=>new Option((i+1)+' · '+r.name,i)))
    selector.value=live.index
    $('name').value=current.name
    $('values').replaceChildren()
    for(const f of live.prepared.brief.fields){
      const label=el('label'),line=el('div'),hint=el('small')
      line.className='line'
      line.append(el('b',f.key),el('div'),hint)
      const input=el(f.type==='image'?'select':f.lines>1?'textarea':'input')
      input.setAttribute('aria-label',f.key)
      if(f.type==='image') input.append(new Option('Master artwork',''),...f.choices.map(v=>new Option(v,v)))
      if(f.type==='color') input.type='color'
      if(f.lines>1) input.rows=Math.min(f.lines,5)
      input.value=Object.hasOwn(current.values,f.key)?current.values[f.key]:f.value??''
      const describe=()=>{hint.textContent=f.type==='text'?input.value.length+' / '+f.limit:
        f.type==='color'?input.value:f.choices.length+' choices'}
      describe()
      input.oninput=()=>{
        if(input.value===(f.value??'')) delete current.values[f.key]
        else current.values[f.key]=input.value
        describe()
        live.master=false
        update()
      }
      label.append(line,input)
      $('values').append(label)
    }
  }
  $('name').oninput=()=>{
    row().name=$('name').value
    $('row').selectedOptions[0].textContent=(live.index+1)+' · '+row().name
    update()
  }
  $('row').onchange=()=>{live.index=Number($('row').value);show(true)}
  $('reset').onclick=()=>{row().values={};show(true)}
  $('duplicate').onclick=()=>{
    let n=live.rows.length+1
    while(live.rows.some(r=>r.name.trim()==='Variant '+n)) n++
    live.rows.push({name:'Variant '+n,values:{...row().values}})
    live.index=live.rows.length-1
    show(true)
  }
  $('delete').onclick=()=>{
    live.rows.splice(live.index,1)
    live.index=Math.max(0,live.index-1)
    show(true)
  }
  function show(editing){
    live.edit=editing
    live.master=false
    $('design').hidden=editing
    $('edit').hidden=!editing
    $('fields').setAttribute('aria-pressed',!editing)
    $('variants').setAttribute('aria-pressed',editing)
    if(editing) edit()
    else design()
    update()
  }
  $('fields').onclick=()=>show(false)
  $('variants').onclick=()=>show(true)
  const table=tableEditor({sample,source,download,accept:(rows,index,frame)=>{
    live.rows=rows
    live.index=index
    time.value=frame
    show(true)
  }})
  $('table').onclick=()=>{
    pause()
    table(live.prepared,live.rows,live.index,Number(time.value))
  }
  const proof=proofEditor({sample,download,choose:(i,at,field)=>{
    time.value=at
    live.index=i
    show(true)
    if(field) $('values').querySelector('[aria-label="'+field+'"]').focus()
  }})
  $('proof').onclick=()=>{
    pause()
    try{
      const input=batch()
      proof(live.prepared,input,reviewBatch(live.prepared,input),Number(time.value))
    }catch(error){status(error.message,true)}
  }
  $('write').onclick=()=>run(()=>{
    reviewBatch(live.prepared,batch())
    download(json(batch()),'.variants.json')
  })
  $('apply').onclick=()=>run(()=>{
    const {doc}=reviewBatch(live.prepared,batch())[live.index]
    const frame=Number(time.value)
    close()
    apply(doc,frame)
  })
  $('export').onclick=()=>run(async()=>{
    const rows=reviewBatch(live.prepared,batch())
    const png=$('format').value==='png',frame=Number(time.value)
    const canvas=el('canvas')
    canvas.width=live.doc.width
    canvas.height=live.doc.height
    const parts=[]
    let size=0
    for await(const part of storedArchive(rows.length,async i=>{
      const {doc,filename}=rows[i]
      status('Preparing '+(i+1)+' / '+rows.length)
      const data=png?await canvasFrame(canvas,new Blob([svg(doc,frame,sample)],{type:'image/svg+xml'})):json(doc)
      return [filename+(png?'.png':'.genesis.json'),new Uint8Array(await data.arrayBuffer())]
    })){
      size+=part.length
      if(size>128*1024*1024) throw Error('ZIP exceeds 128 MiB. Use fewer variants or the CLI.')
      parts.push(part)
    }
    download(new Blob(parts,{type:'application/zip'}),png?'-frame-'+frame+'.zip':'-projects.zip')
    status('Saved '+rows.length+' '+(png?'stills':'projects'))
  })

  return (doc,frame,selected)=>{
    if(live?.doc!==doc) live={doc,choices:fieldChoices(doc),template:{template:1,fields:[]},index:0,rows:initial()}
    live.selected=selected
    time.max=doc.frames-1
    time.value=frame
    paper.style.setProperty('--ratio',doc.width/doc.height)
    paper.classList.toggle('transparent',!!doc.transparent)
    dialog.showModal()
    show(!!live.edit)
  }
}
