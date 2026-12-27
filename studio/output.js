// Write sequential payloads, then fill the fixed-length prefix with final
// offsets. Small exports also work in browsers without direct file handles.
export async function output(name,type,estimate){
  let file
  if(estimate>=128*1024*1024&&globalThis.showSaveFilePicker){
    try{
      const handle=await showSaveFilePicker({suggestedName:name,types:[{description:type,accept:{[type]:[name.slice(name.lastIndexOf('.'))]}}]})
      file=await handle.createWritable()
    }catch(e){
      if(e.name!=='SecurityError'&&e.name!=='NotSupportedError') throw e
    }
  }
  return sink(type,file)
}
export function sink(type,file){
  const parts=[]
  let size=0
  return {
    async begin(header){
      size=header.size
      if(file) await file.write(header)
      else parts.push(header)
    },
    async write(chunk){
      if(file) await file.write(chunk)
      else parts.push(chunk)
    },
    async finish(header){
      if(header&&header.size!==size) throw Error('Output header changed size')
      if(file){
        if(header){await file.seek(0);await file.write(header)}
        await file.close()
      }else{
        if(header) parts[0]=header
        return new Blob(parts,{type})
      }
    },
    async abort(){
      parts.length=0
      if(file) await file.abort().catch(()=>{})
    }
  }
}
