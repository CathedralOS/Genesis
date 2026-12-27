import {pixels} from './core.js'
import {storedArchive} from '../src/frames.js'
import {canvas} from './render.js'
import {brief} from './edits.js'
import {download} from '../studio/ui.js'

const png=async img=>new Uint8Array(await (await new Promise(ok=>img.toBlob(ok))).arrayBuffer())
export async function requestImage(n,draw,count,cents,note){
  const text=brief(n,count,cents,note)
  const img=await draw(n.id)
  const mask=canvas(n.w,n.h),ctx=mask.getContext('2d')
  const image=img.getContext('2d').getImageData(0,0,n.w,n.h)
  pixels(12,[],image.data)
  ctx.putImageData(image,0,0)
  const items=[['edit.brief',new TextEncoder().encode(text)],['source.png',await png(img)],['mask.png',await png(mask)]]
  const chunks=[]
  for await(const part of storedArchive(items.length,i=>items[i])) chunks.push(part)
  download(n.id+'-edit.zip',new Blob(chunks,{type:'application/zip'}))
}
