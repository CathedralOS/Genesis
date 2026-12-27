// Both renderers already encode still PNG. Reuse the compressed scanlines
// verbatim, assigning each complete frame an exact 1/fps delay.
const signature = Uint8Array.of(137,80,78,71,13,10,26,10)
const crcTable = Uint32Array.from({length:256}, (_,byte)=>{
  let v=byte
  for(let bit=0;bit<8;bit++) v=(v>>>1)^((v&1)?0xedb88320:0)
  return v
})
export function crc(bytes) {
  let v=0xffffffff
  for(let i=0;i<bytes.length;i++) v=(v>>>8)^crcTable[(v^bytes[i])&255]
  return (v^0xffffffff)>>>0
}
function chunk(name, data, seq) {
  const numbered=seq!==undefined
  const length=data.length+(numbered?4:0)
  const buffer=new Uint8Array(12+length)
  const view=new DataView(buffer.buffer)
  view.setUint32(0,length)
  for(let i=0;i<4;i++) buffer[4+i]=name.charCodeAt(i)
  if(numbered) view.setUint32(8,seq)
  buffer.set(data,numbered?12:8)
  view.setUint32(8+length,crc(buffer.subarray(4,8+length)))
  return buffer
}
export function still(png,width,height,strict=false) {
  if(!signature.every((v,i)=>v===png[i])) throw Error('Invalid PNG signature')
  const view=new DataView(png.buffer,png.byteOffset,png.byteLength)
  let header
  const parts=[]
  for(let at=8;at+12<=png.length;){
    const length=view.getUint32(at)
    const end=at+8+length
    if(end+4>png.length || crc(png.subarray(at+4,end))!==view.getUint32(end))
      throw Error('Incomplete or damaged PNG chunk')
    const tag=String.fromCharCode(...png.subarray(at+4,at+8))
    const payload=png.subarray(at+8,end)
    if(tag==='IHDR'){
      if(at!==8 || length!==13 || view.getUint32(at+8)!==width || view.getUint32(at+12)!==height ||
          payload[8]!==8 || ![2,6].includes(payload[9]) || payload[10] || payload[11] || payload[12])
        throw Error('Expected matching non-interlaced RGB or RGBA PNG')
      header=payload
    }else if(tag==='IDAT') {
      if(!header || parts.length>=16384) throw Error('Invalid or excessive PNG data chunks')
      parts.push(payload)
    }
    else if(tag==='IEND' && !length && end+4===png.length && header && parts.length)
      return {header,parts}
    else if(strict || tag[0]===tag[0].toUpperCase() || ['tRNS','acTL','fcTL','fdAT'].includes(tag))
      throw Error('Unexpected PNG chunk '+tag)
    at=end+4
  }
  throw Error('Missing PNG frame data')
}

// Consumers can stream the result with backpressure or collect it as a Blob.
export async function* animation(doc,first,last,render) {
  if(!Number.isInteger(first) || !Number.isInteger(last) || first<0 || last<first || last>=doc.frames)
    throw Error('Expected an inclusive frame range within the document')
  const {width,height,fps}=doc
  let sequence=0,format
  for(let frame=first;frame<=last;frame++){
    const {header,parts}=still(await render(frame),width,height)
    if(frame===first){
      format=header[9]
      yield signature
      yield chunk('IHDR',header)
      const play=new Uint8Array(8)
      new DataView(play.buffer).setUint32(0,last-first+1) // zero plays loops forever
      yield chunk('acTL',play)
    } else if(header[9]!==format) throw Error('PNG pixel format changed mid-animation')
    const control=new Uint8Array(26)
    const fields=new DataView(control.buffer)
    fields.setUint32(0,sequence++)
    fields.setUint32(4,width)
    fields.setUint32(8,height)
    fields.setUint16(20,1)
    fields.setUint16(22,fps)
    // Position (0,0), dispose NONE, blend SOURCE. No dependence on prior pixels.
    yield chunk('fcTL',control)
    for(const data of parts){
      yield frame===first?chunk('IDAT',data):chunk('fdAT',data,sequence++)
    }
  }
  yield chunk('IEND',new Uint8Array())
}

// Preserve only the pixel payload. Embedded images have no ancillary fields.
export function cleanPng(png,width,height) {
  const {header,parts}=still(png,width,height)
  return new Blob([signature,chunk('IHDR',header),...parts.map(p=>chunk('IDAT',p)),chunk('IEND',new Uint8Array())],{type:'image/png'})
}
