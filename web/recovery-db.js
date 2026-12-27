import {validate} from '../src/document.js'
import {maxDocument,checkPixels} from '../src/assets.js'

const name='genesis-recovery'
const unavailable='Browser storage is unavailable here. Use Save to download your project.'
const conflict='Another tab changed or deleted this copy. Your project is still open. Save a file or turn on a separate recovery copy.'

// Keep the small library index separate from the potentially large artwork.
// A write transaction covers both stores and the version check.
function connect(){
  return new Promise((resolve,reject)=>{
    let request
    try{ request=indexedDB.open(name,1) }catch{ return reject(Error(unavailable)) }
    let blocked=false
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('index',{keyPath:'id',autoIncrement:true})
      request.result.createObjectStore('snapshots')
    }
    request.onblocked=()=>{
      blocked=true
      reject(Error('Close other Genesis tabs and retry.'))
    }
    request.onerror=()=>reject(Error(unavailable))
    request.onsuccess=()=>{
      const db=request.result
      if(blocked) return db.close()
      db.onversionchange=()=>db.close()
      resolve(db)
    }
  })
}

async function transaction(mode,action){
  const db=await connect()
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['index','snapshots'],mode)
      let result,error
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject((error||tx.error)?.name==='QuotaExceededError'
        ?Error('Browser storage is full. Save a file and free some space before retrying.')
        :error||Error('Could not access a recovery copy. Use Save to download your project.'))
      const fail=reason=>{error=reason;tx.abort()}
      try{ action(tx.objectStore('index'),tx.objectStore('snapshots'),value=>{result=value},fail) }
      catch(reason){ fail(reason) }
    })
  }finally{db.close()}
}

export async function listCopies(){
  const entries=await transaction('readonly',(index,_,done)=>{
    const request=index.getAll()
    request.onsuccess=()=>done(request.result)
  })
  return entries.sort((a,b)=>b.updated-a.updated || b.id-a.id)
}

// A first visit shouldn't create a database before someone opts in.
export async function hasCopies(){
  if(!indexedDB.databases) return false
  const databases=await indexedDB.databases()
  if(!databases.some(d=>d.name===name)) return false
  return (await listCopies()).length>0
}

function ifCurrent(index,entry,fail,action){
  const req=index.get(entry.id)
  req.onsuccess=()=>{
    if(!req.result || req.result.version!==entry.version) return fail(Error(conflict))
    try{ action(req.result) }catch(reason){ fail(reason) }
  }
}

export async function saveCopy({doc,frame,selected},entry){
  const data=new Blob([JSON.stringify(doc)],{type:'application/json'})
  if(data.size>maxDocument) throw Error('Recovery copy exceeds 16 MiB. Use Save to download your project.')
  // IDs can be reused if the database is cleared while another tab is open.
  const version=crypto.getRandomValues(new Uint32Array(4)).join('-')
  const info={title:doc.title,frame,selected,width:doc.width,height:doc.height,updated:Date.now(),version}
  return transaction('readwrite',(index,snapshots,done,fail)=>{
    if(!entry){
      const add=index.add(info)
      add.onsuccess=()=>{
        try{ snapshots.add(data,add.result) }catch(reason){ return fail(reason) }
        done({...info,id:add.result})
      }
    }else ifCurrent(index,entry,fail,()=>{
      const next={...info,id:entry.id}
      index.put(next)
      snapshots.put(data,entry.id)
      done(next)
    })
  })
}

export async function readCopy(entry){
  const {info,data}=await transaction('readonly',(index,snapshots,done,fail)=>{
    ifCurrent(index,entry,fail,info=>{
      const req=snapshots.get(entry.id)
      req.onsuccess=()=>done({info,data:req.result})
    })
  })
  if(!(data instanceof Blob) || data.size>maxDocument) throw Error('Missing or oversized recovery data.')
  const doc=await checkPixels(validate(JSON.parse(await data.text())))
  const frame=Number.isInteger(info.frame) && info.frame>=0 && info.frame<doc.frames?info.frame:0
  const selected=doc.layers.some(l=>l.id===info.selected)?info.selected:null
  return {doc,frame,selected}
}

export function deleteCopy(entry){
  return transaction('readwrite',(index,snapshots,done,fail)=>{
    ifCurrent(index,entry,fail,()=>{
      index.delete(entry.id)
      snapshots.delete(entry.id)
      done()
    })
  })
}
