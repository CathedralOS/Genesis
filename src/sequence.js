import {placeImage,validate} from './document.js'
import {attach,maxFile,base64,readPng,checkPixels} from './assets.js'
import {openFrames} from './frames.js'

export const maxIncoming=64*1024*1024
export function numbered(files){
  if(files.length<2 || files.length>256) throw Error('Choose 2–256 numbered PNGs')
  const items=files.map(file=>{
    const match=/^(.*?)(\d+)\.png$/i.exec(file.name)
    if(!match || !Number.isSafeInteger(+match[2])) throw Error('Use PNGs ending in frame numbers, such as shot-001.png')
    return {file,stem:match[1],n:+match[2]}
  }).sort((a,b)=>a.n-b.n)
  for(const [i,item] of items.entries()){
    if(item.stem!==items[0].stem) throw Error('Choose one filename prefix')
    if(item.n!==items[0].n+i) throw Error('Missing or repeated frame near '+item.file.name)
  }
  return items.map(item=>item.file)
}

// The host supplies a file reader and a PNG normalizer. Check input budgets
// before decoding. The normal document budgets count only unique assets.
export async function readSequence(files,normalize,{signal,progress}={}){
  let info
  if(files.length===1 && /\.zip$/i.test(files[0].name)){
    if(files[0].size>maxIncoming) throw Error('Choose a ZIP under 64 MiB')
    const archive=openFrames(await files[0].read())
    info=archive.info
    files=archive.files
  }
  files=numbered(files)
  if(files.reduce((sum,file)=>sum+file.size,0)>maxIncoming) throw Error('Choose up to 64 MiB of source PNGs')
  const frames=[],seen=new Set()
  let width,height,total=0
  for(const [i,file] of files.entries()){
    signal?.throwIfAborted()
    progress?.(i,files.length)
    if(file.size>maxFile) throw Error('Each frame must fit in 8 MiB')
    const data=await file.read()
    const png=readPng(data)
    width??=info?.width??png.width
    height??=info?.height??png.height
    if(png.width!==width || png.height!==height) throw Error(file.name+' must be '+width+' × '+height+' px')
    const clean=await normalize(data,width,height)
    const encoded=base64(clean)
    if(!seen.has(encoded)){
      seen.add(encoded)
      total+=clean.length
      if(total>maxFile) throw Error('Sequence exceeds 8 MiB. Use fewer frames or a smaller export size.')
      if(width*height*seen.size>16777216) throw Error('Sequence exceeds 16 megapixels. Reduce the dimensions or frame count.')
      await checkPixels({assets:{frame:encoded}})
    }
    frames.push(encoded)
  }
  signal?.throwIfAborted()
  return {frames,width,height,total,fps:info?.fps,first:files[0].name,last:files.at(-1).name}
}

export function placeSequence(doc,clip,{start=0,fps=clip.fps??doc.fps,mode='loop',reverse=false,offset=0,replace,extend=false}={}){
  if(!Number.isInteger(start) || start<0 || start>65535) throw Error('Choose a start frame between 0 and 65535')
  if(!Number.isInteger(fps) || fps<1 || fps>120) throw Error('Choose a whole source fps from 1 to 120')
  if(replace!==undefined && (extend || start)) throw Error('Replacement keeps the original layer timing')
  const duration=Math.ceil(clip.frames.length*doc.fps/fps)
  const frames=extend?Math.max(doc.frames,start+duration):doc.frames
  if(frames>65536 || start>=frames) throw Error('Choose a start and duration within the composition')
  const result=placeImage({...doc,frames},clip.frames[0],replace)
  const layer=replace===undefined?result.layers.at(-1):result.layers.find(l=>l.id===replace)
  const sequence=clip.frames.map(data=>attach(result.assets,data))
  const playback={fps,mode,reverse,offset}
  const next={...layer,sequence,playback}
  if(replace===undefined && start) next.span={first:start}
  const layers=result.layers.map(l=>l===layer?next:l)
  return {doc:validate({...result,layers}),id:layer.id,duration}
}
