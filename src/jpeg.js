import {maxFile} from './assets.js'

export const isJpeg=bytes=>bytes[0]===0xff && bytes[1]===0xd8

// Bound the frame before passing the file to either decoder. Walk the entire
// envelope so a tolerant codec cannot silently accept a cut-off download,
// an appended second image or a later replacement frame header.
export function readJpeg(bytes){
  if(!isJpeg(bytes) || bytes.length>maxFile) throw Error('Expected a JPEG up to 8 MiB')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let pos=2,frame,scans=0
  while(pos<bytes.length){
    if(bytes[pos++]!==0xff) break
    while(bytes[pos]===0xff) pos++
    const marker=bytes[pos++]
    if(marker===0xd9 && pos===bytes.length && scans) return frame
    if(pos+2>bytes.length) break
    const size=view.getUint16(pos)
    if(size<2 || pos+size>bytes.length) break
    if(marker>=0xc0 && marker<=0xc2){
      if(frame || size<8) break
      const channels=bytes[pos+7]
      if(bytes[pos+2]!==8 || (channels!==1 && channels!==3))
        throw Error('Use an 8-bit grayscale or three-channel JPEG')
      if(size!==8+3*channels) break
      const height=view.getUint16(pos+3),width=view.getUint16(pos+5)
      if(!width || !height || width>4096 || height>4096) throw Error('JPEG dimensions must be 1–4096')
      frame={width,height,channels}
    }else if(marker===0xda){
      if(!frame || size<8 || bytes[pos+2]>frame.channels || size!==6+2*bytes[pos+2]) break
      scans++
      pos+=size
      // Stuffed FF bytes and restart markers belong to the entropy stream.
      while(pos<bytes.length){
        if(bytes[pos]!==0xff){pos++;continue}
        while(bytes[pos+1]===0xff) pos++
        const code=bytes[pos+1]
        if(code!==0 && !(code>=0xd0 && code<=0xd7)) break
        pos+=2
      }
      continue
    }else if(!(marker>=0xe0 && marker<=0xef) && ![0xfe,0xdb,0xc4,0xdd].includes(marker)){
      throw Error('Unsupported JPEG marker. Use a baseline or progressive JPEG')
    }
    pos+=size
  }
  throw Error('Incomplete or invalid JPEG')
}

export function checkPhotoSize(frame,width,height){
  if(!((frame.width===width && frame.height===height) || (frame.height===width && frame.width===height)))
    throw Error('Unexpected decoded JPEG dimensions')
}
