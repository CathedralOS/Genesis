import {parse,write} from './project.js'
import {clock} from './clock.js'
import wasm from '../build/clock/genesis_clock.wasm'
import {storedArchive} from '../src/frames.js'
import {download,dialog,modal,$} from './ui.js'

export const decode=clock(wasm)
export const files=new Map()
export const url=file=>files.get(file)||'/media/'+file
let revision=''
const MIME={jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',png:'image/png',wav:'audio/wav',mp4:'video/mp4',webm:'video/webm'}
export function sample(){
  const [text,images]=$('#sample').textContent.split('\n\n')
  $('#sample').remove()
  for(const row of images.trim().split('\n')){
    const [file,bytes]=row.split(' ')
    files.set(file,URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:MIME[file.split('.').at(-1)]})))
  }
  return parse(text,decode)
}
export async function readDisk(skip){
  const base=revision
  const response=await fetch('/project',{headers:{'If-None-Match':revision}})
  if(response.status===304) return
  if(!response.ok) throw Error('Cannot read project')
  const next=parse(await response.text(),decode)
  if(skip()||base!==revision) return
  revision=response.headers.get('ETag')
  return next
}
export async function persist(p,imports=[]){
  for(const {path,file} of imports){
    if(LIVE){
      const response=await fetch('/media/'+path,{method:'PUT',headers:{'X-Genesis':'1'},body:file})
      if(!response.ok) throw Error('Could not save '+file.name)
    }else files.set(path,URL.createObjectURL(file))
  }
  if(!LIVE) return
  const response=await fetch('/project',{method:'PUT',headers:{'If-Match':revision,'X-Genesis':'1'},body:write(p)})
  if(!response.ok) throw Error(await response.text()||'Project changed. Reload before saving.')
  revision=response.headers.get('ETag')
}
export function clearFiles(){
  for(const value of files.values()) URL.revokeObjectURL(value)
  files.clear()
}
export async function openFolder(selection){
  const manifests=selection.filter(f=>f.name.endsWith('.genesis'))
  if(manifests.length!==1) throw Error('Choose a folder with one .genesis file')
  const manifest=manifests[0],p=parse(await manifest.text(),decode)
  const root=manifest.webkitRelativePath.slice(0,-manifest.name.length)
  const paths=new Map(selection.map(f=>[f.webkitRelativePath,f]))
  for(const m of p.media.values()) if(!paths.has(root+m.file)) throw Error('Missing '+m.file)
  clearFiles()
  for(const {file} of p.media.values()) if(!files.has(file)) files.set(file,URL.createObjectURL(paths.get(root+file)))
  return p
}
export async function saveFolder(p){
  const media=[...new Set([...p.media.values()].map(m=>m.file))],parts=[],text=write(p)
  modal('Saving project','<progress id="saving" max="'+Math.max(media.length,1)+'" value="0"></progress>')
  const progress=$('#saving')
  for await(const part of storedArchive(media.length+1,async i=>{
    if(!i) return ['project.genesis',new TextEncoder().encode(text)]
    const file=media[i-1],response=await fetch(url(file))
    if(!response.ok) throw Error('Missing '+file)
    if(!dialog.open||progress!==$('#saving')) throw new DOMException('Cancelled','AbortError')
    progress.value=i
    return [file,new Uint8Array(await response.arrayBuffer())]
  })) parts.push(part)
  download(p.title+'.zip',new Blob(parts,{type:'application/zip'}))
  dialog.close()
}
