import { still } from './apng.js'

export const maxFile = 8*1024*1024
export const maxDocument = 16*1024*1024
const maxChars = 4*Math.ceil(maxFile/3)
const dimensions = new Map()
let cachedChars = 0

// Inspect before invoking an image codec. Reject animation and transparency
// keys rather than silently changing which pixels a saved still represents.
export function readPng(bytes,strict=false) {
  if (bytes.length<45 || bytes.length>maxFile) throw Error('Expected a PNG up to 8 MiB')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const width=view.getUint32(16),height=view.getUint32(20)
  if (Math.min(width,height)<1 || Math.max(width,height)>4096) throw Error('PNG dimensions must be 1–4096')
  const {header,parts}=still(bytes,width,height,strict)
  return {width,height,channels:header[9]===6?4:3,parts}
}

export function base64(bytes) {
  if (bytes.toBase64) return bytes.toBase64()
  const blocks=[]
  for (let i=0;i<bytes.length;i+=16384) blocks.push(String.fromCharCode(...bytes.subarray(i,i+16384)))
  return btoa(blocks.join(''))
}

export function imageBytes(encoded) {
  if(typeof encoded!=='string' || encoded.length>maxChars || encoded.length%4 || /[^A-Za-z0-9+/=]/.test(encoded))
    throw Error('Invalid embedded PNG')
  const text=atob(encoded)
  const bytes=new Uint8Array(text.length)
  for(let i=0;i<bytes.length;i++) bytes[i]=text.charCodeAt(i)
  return bytes
}

export function imageInfo(encoded) {
  if(dimensions.has(encoded)) return dimensions.get(encoded)
  const {width,height}=readPng(imageBytes(encoded),true)
  // Repeated transform edits share immutable base64 strings.
  while (cachedChars+encoded.length>maxChars+8192 || dimensions.size>=8192) {
    const oldest=dimensions.keys().next().value
    cachedChars-=oldest.length
    dimensions.delete(oldest)
  }
  const info=Object.freeze({width,height})
  dimensions.set(encoded,info)
  cachedChars+=encoded.length
  return info
}

export function imageRefs(layers){
  const refs=new Set()
  for(const layer of layers) if(layer.type==='image'){
    if(layer.sequence) for(const id of layer.sequence) refs.add(id)
    else refs.add(layer.asset)
  }
  return [...refs]
}

export function attach(assets,encoded){
  for(const [id,value] of Object.entries(assets)) if(value===encoded) return id
  let n=1
  while(Object.hasOwn(assets,'img'+n)) n++
  assets['img'+n]=encoded
  return 'img'+n
}

export function checkAssets(doc) {
  const refs=new Set(imageRefs(doc.layers))
  if (!('assets' in doc) && !refs.size) return
  if (!doc.assets || typeof doc.assets!=='object' || Array.isArray(doc.assets))
    throw Error('Missing image assets')
  const entries=Object.entries(doc.assets)
  if(entries.length!==refs.size) throw Error('Missing or unused image asset')
  const sizes=new Map()
  let bytes=0, pixels=0
  for (const [id,data] of entries) {
    if (!refs.has(id) || !/^img[1-9]\d{0,4}$/.test(id) || typeof data!=='string') throw Error('Invalid image asset '+id)
    bytes+=data.length/4*3-(data.endsWith('==')?2:data.endsWith('=')?1:0)
    if(bytes>maxFile) throw Error('Images exceed 8 MiB in total')
    const {width,height}=imageInfo(data)
    sizes.set(id,width+'x'+height)
    pixels+=width*height
    if(pixels>16777216) throw Error('Images exceed 16 megapixels in total')
  }
  for(const l of doc.layers) if(l.sequence && l.sequence.some(id=>sizes.get(id)!==sizes.get(l.asset)))
    throw Error(l.id+' needs matching image dimensions')
}

// Validate compressed data once on document entry. The streamed check keeps
// malformed data from silently rendering as a missing layer in either host.
export async function checkPixels(doc) {
  for(const encoded of Object.values(doc.assets??{})) {
    const {width,height,channels,parts}=readPng(imageBytes(encoded),true)
    const stride=width*channels+1
    const stream=new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))
    const reader=stream.getReader()
    let count=0, nextFilter=0
    try {
      for(;;) {
        const {done,value}=await reader.read()
        if(done) break
        if(count+value.length>height*stride) throw Error('Oversized PNG payload')
        while(nextFilter<count+value.length) {
          if(value[nextFilter-count]>4) throw Error('Invalid PNG row filter')
          nextFilter+=stride
        }
        count+=value.length
      }
      if(count!==height*stride) throw Error('Truncated PNG pixels')
    } finally { await reader.cancel().catch(()=>{}) }
  }
  return doc
}
