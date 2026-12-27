import {streams} from '../src/motion.js'

const encoder=new TextEncoder(),decoder=new TextDecoder()
export function clock(wasm){
  const run=streams(wasm)
  return rows=>{
    const input=new Uint8Array(rows.length*54),view=new DataView(input.buffer)
    rows.forEach(({frames,rule},i)=>{
      const base=i*54
      if(!Number.isInteger(frames)||frames<1||frames>0xffffffff) throw Error('Invalid source duration')
      view.setUint32(base,frames,true)
      const bytes=encoder.encode(rule+'\n')
      if(bytes.length>48) throw Error('Range is too long')
      input[base+4]=bytes.length
      input.set(bytes,base+5)
    })
    const out=run(input,new Uint8Array(rows.length*58)),result=new DataView(out.buffer)
    return rows.map(({rule},i)=>{
      const p=i*58
      if(!out[p+8]||!out[p+9]) throw Error('Invalid cut “'+rule+'”')
      const canonical=decoder.decode(out.subarray(p+10,p+10+out[p+9]-1))
      return {first:result.getUint32(p,true),length:result.getUint32(p+4,true),rule:canonical,
        freeze:out[p+8]===2,conflict:out[p+8]===3}
    })
  }
}
