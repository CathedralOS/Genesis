// Store PNGs verbatim in a deterministic ZIP32 stream. Each local header
// has a known length and CRC, so a writer only retains the central index.
import {crc} from './apng.js'
const encode=str=>new TextEncoder().encode(str)
const name=frame=>'frame-'+String(frame).padStart(5,'0')+'.png'

function header(length,...entries){
  const bytes=new Uint8Array(length)
  const view=new DataView(bytes.buffer)
  for(const [at,value,wide] of entries){
    if(wide) view.setUint32(at,value,true)
    else view.setUint16(at,value,true)
  }
  return bytes
}
function record(file,data,offset){
  const filename=encode(file)
  const fields=[[0,20],[8,33],[10,crc(data),true],[14,data.length,true],[18,data.length,true],[22,filename.length]]
  const local=header(30+filename.length,[0,0x04034b50,true],...fields.map(([at,...rest])=>[at+4,...rest]))
  const central=header(46+filename.length,[0,0x02014b50,true],[4,20],[42,offset,true],...fields.map(([at,...rest])=>[at+6,...rest]))
  local.set(filename,30)
  central.set(filename,46)
  return {local,central}
}
function footer(count,size,offset){
  return header(22,[0,0x06054b50,true],[8,count],[10,count],[12,size,true],[16,offset,true])
}
function manifest({width,height,fps},first,last){
  return encode(JSON.stringify({genesisFrames:1,width,height,fps,first,last})+'\n')
}

export async function* frameArchive(doc,first,last,render){
  if(!Number.isInteger(first) || !Number.isInteger(last) || first<0 || last<first || last>=doc.frames)
    throw Error('Choose an inclusive range inside the composition')
  if(last-first+1>65534) throw Error('Choose up to 65534 frames per ZIP')
  const count=last-first+2
  yield* storedArchive(count,async i=>{
    const f=first+i-1
    return i===0?['sequence.json',manifest(doc,first,last)]:[name(f),await render(f)]
  })
}

// Only flat filenames created by Genesis are allowed in output archives.
export async function* storedArchive(count,entry){
  if(!Number.isInteger(count) || count<1 || count>65535) throw Error('Invalid ZIP entry count')
  let offset=0,size=0
  const index=[]
  for(let i=0;i<count;i++){
    const [file,data]=await entry(i)
    if(!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,126}$/.test(file)) throw Error('Invalid ZIP entry name')
    const {local,central}=record(file,data,offset)
    offset+=local.length+data.length
    size+=central.length
    if(offset+size+22>0xffffffff) throw Error('ZIP exceeds 4 GiB. Export smaller ranges.')
    index.push(central)
    yield local
    yield data
  }
  yield* index
  yield footer(index.length,size,offset)
}

// Accept only our own stored layout, with fixed names, sizes and checksums.
// Read in memory and never write paths from a ZIP to disk.
export function openFrames(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  let at=0
  const index=[]
  function expect(condition){
    if(!condition) throw Error('Expected an intact Genesis frame ZIP. For other archives, extract the numbered PNGs first.')
  }
  function compare(data){
    expect(data.every((value,i)=>bytes[at+i]===value))
    at+=data.length
  }
  function entry(file,limit){
    expect(at+30<=bytes.length)
    const n=view.getUint32(at+18,true),start=at+30+file.length
    expect(n>0 && n<=limit && start+n<=bytes.length)
    const data=bytes.subarray(start,start+n)
    const {local,central}=record(file,data,at)
    compare(local)
    at+=n
    index.push(central)
    return data
  }
  const data=entry('sequence.json',256)
  const info=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(data))
  const {first,last,fps,width,height}=info
  expect([first,last,fps,width,height].every(Number.isInteger) && first>=0 && first<=last && last<=65535 &&
    fps>=1 && fps<=120 && width>0 && width<=4096 && height>0 && height<=4096)
  const canonical=manifest(info,first,last)
  expect(data.length===canonical.length && canonical.every((v,i)=>v===data[i]))
  if(last-first+1>256) throw Error('Import up to 256 frames at a time')
  const files=[]
  for(let f=first;f<=last;f++){
    const png=entry(name(f),8*1024*1024)
    files.push({name:name(f),size:png.length,read:()=>png})
  }
  const offset=at
  for(const central of index) compare(central)
  compare(footer(index.length,at-offset,offset))
  expect(at===bytes.length)
  return {files,info}
}

// Read the exact flat, uncompressed archive produced by storedArchive.
// Validate names, CRCs, index and offsets before exposing any entry.
export function openStored(bytes,allowed){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const result=new Map(),index=[]
  let at=0
  function check(ok){if(!ok) throw Error('Expected an intact Genesis project ZIP')}
  function checkBytes(data){
    check(data.every((b,i)=>bytes[at+i]===b))
    at+=data.length
  }
  while(at+30<=bytes.length&&v.getUint32(at,true)===0x04034b50){
    const n=v.getUint32(at+18,true),len=v.getUint16(at+26,true),start=at+30+len
    check(len<=127&&start+n<=bytes.length&&index.length<65535)
    const file=new TextDecoder('utf8',{fatal:true}).decode(bytes.subarray(at+30,start))
    check(allowed(file)&&!result.has(file))
    const data=bytes.subarray(start,start+n)
    const {local,central}=record(file,data,at)
    checkBytes(local);at+=n
    result.set(file,data);index.push(central)
  }
  const offset=at
  for(const central of index) checkBytes(central)
  checkBytes(footer(index.length,at-offset,offset))
  check(at===bytes.length)
  return result
}
