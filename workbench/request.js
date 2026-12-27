import {storedArchive} from '../src/frames.js'
import {canvas} from './render.js'
import {brief} from './edits.js'
import {download} from '../studio/ui.js'

const png=async img=>new Uint8Array(await (await new Promise(ok=>img.toBlob(ok))).arrayBuffer())
export async function requestImage(n,draw,count,cents,note){
  const text=brief(n,count,cents,note)
  const img=await draw(n.id)
  const mask=canvas(n.w,n.h),ctx=mask.getContext('2d')
  const pixels=img.getContext('2d').getImageData(0,0,n.w,n.h)
  const a=pixels.data
  let holes=false
  for(let i=0;i<a.length;i+=4){
    const v=255-a[i+3]
    if(v) holes=true
    a[i]=a[i+1]=a[i+2]=v;a[i+3]=255
  }
  if(holes) ctx.putImageData(pixels,0,0)
  else{ctx.fillStyle='white';ctx.fillRect(0,0,n.w,n.h)}
  const items=[['edit.brief',new TextEncoder().encode(text)],['source.png',await png(img)],['mask.png',await png(mask)]]
  const chunks=[]
  for await(const part of storedArchive(items.length,i=>items[i])) chunks.push(part)
  download(n.id+'-edit.zip',new Blob(chunks,{type:'application/zip'}))
}
