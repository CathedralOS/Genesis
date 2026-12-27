import {kind,mediaPath} from '../studio/project.js'
import {files,decode,clearFiles,url} from '../studio/storage.js'
import {clearSound,buffer} from '../studio/audio.js'
import {key,download} from '../studio/ui.js'
import {storedArchive,openStored} from '../src/frames.js'
import {read,write} from './model.js'

export const parse=text=>read(text,decode)
export function idFor(p,prefix){
  let i=1
  while(p.nodes.has(prefix+i)) i++
  return prefix+i
}
export async function ingest(p,file){
  const ext=file.name.split('.').pop().toLowerCase()
  const path=key('m')+'.'+ext
  if(!mediaPath.test(path)) throw Error('Unsupported file '+file.name)
  const op=kind(path).toLowerCase()
  const n={id:idFor(p,op),op,label:file.name.replace(/[\x00-\x1f]/g,' ').trim(),file:path,raw:1}
  files.set(path,URL.createObjectURL(file))
  try{
    if(op==='audio'){
      const sound=await buffer(path),ms=Math.max(1,Math.round(sound.duration*1000))
      Object.assign(n,{raw:Math.ceil(ms*p.fps/1000),ms,start:0,end:ms,gain:100,fadeIn:0,fadeOut:0})
    }else if(op==='image'){
      const img=new Image()
      img.src=url(path);await img.decode()
      Object.assign(n,{w:img.naturalWidth,h:img.naturalHeight,strokes:[]})
    }else{
      const el=document.createElement('video')
      el.src=url(path);el.muted=true
      await new Promise((ok,fail)=>{el.onloadeddata=ok;el.onerror=()=>fail(Error('Cannot decode '+file.name))})
      if(!Number.isFinite(el.duration)) throw Error('Movie needs a finite duration')
      const sound=await buffer(path).then(()=>1,()=>0)
      Object.assign(n,{w:el.videoWidth,h:el.videoHeight,raw:Math.ceil(el.duration*p.fps),sound})
    }
    p.nodes.set(n.id,n)
    return n
  }catch(e){URL.revokeObjectURL(url(path));files.delete(path);throw e}
}
const paths=p=>new Set([...p.nodes.values()].map(n=>n.file).filter(Boolean))
export async function archive(p){
  const manifest=new TextEncoder().encode(write(p)),media=[...paths(p)],parts=[]
  for await(const part of storedArchive(media.length+1,async i=>{
    if(!i) return ['project.genesis',manifest]
    const name=media[i-1],response=await fetch(url(name))
    if(!response.ok) throw Error('Missing '+name)
    return [name,new Uint8Array(await response.arrayBuffer())]
  })) parts.push(part)
  download(p.title+'.zip',new Blob(parts,{type:'application/zip'}))
}
export async function openProject(list){
  const data=new Map()
  if(list.length===1&&/\.zip$/i.test(list[0].name)){
    const zip=openStored(new Uint8Array(await list[0].arrayBuffer()),s=>s==='project.genesis'||mediaPath.test(s))
    for(const [name,bytes] of zip) data.set(name,new File([bytes],name))
  }else{
    const manifests=list.filter(f=>f.name.endsWith('.genesis'))
    if(manifests.length!==1) throw Error('Select one Genesis project with its media')
    const root=manifests[0].webkitRelativePath.slice(0,-manifests[0].name.length)
    for(const file of list) if(!root||file.webkitRelativePath===root+file.name) data.set(file.name,file)
  }
  const manifest=[...data.values()].find(f=>f.name.endsWith('.genesis'))
  if(!manifest) throw Error('Missing project.genesis')
  const p=parse(await manifest.text())
  for(const file of paths(p)) if(!data.has(file)) throw Error('Missing '+file+' · open the entire project folder')
  resetFiles()
  for(const file of paths(p)) files.set(file,URL.createObjectURL(data.get(file)))
  return p
}
export function resetFiles(){clearFiles();clearSound()}
let revision
const uploaded=new Set()
export async function pull(){
  const r=await fetch('/project',{headers:{'If-None-Match':revision??''}})
  if(r.status===304) return
  if(!r.ok) throw Error('Project is unavailable')
  const p=parse(await r.text())
  return {p,tag:r.headers.get('ETag')}
}
export function accept(tag){revision=tag}
export async function commit(p){
  for(const path of paths(p)){
    if(!files.has(path)||uploaded.has(path)) continue
    const body=await (await fetch(url(path))).blob()
    const res=await fetch('/media/'+path,{method:'PUT',headers:{'X-Genesis':'1'},body})
    if(!res.ok) throw Error('Could not save '+path)
    uploaded.add(path)
  }
  const res=await fetch('/project',{method:'PUT',headers:{'If-Match':revision,'X-Genesis':'1'},body:write(p)})
  if(!res.ok) throw Error(await res.text()||'Disk revision changed')
  revision=res.headers.get('ETag')
}
