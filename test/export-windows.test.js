import test from 'node:test'
import assert from 'node:assert/strict'
import {sink} from '../studio/output.js'
import {waveHeader,writeWave} from '../workbench/wave.js'
import {webmMux} from '../web/webm.js'

test('a long WAV writes bounded sample windows, including a partial tail',async()=>{
  const count=701*48000+23,segments=[]
  let at=0
  const out=sink('audio/wav',{write:part=>segments.push(part.size),close(){}})
  await writeWave(count,(start,length)=>{
    assert.equal(at,start)
    assert.ok(length<=48000*8)
    at+=length
    return {length,getChannelData:()=>new Float32Array(length)}
  },out,()=>{},new AbortController().signal)
  assert.equal(at,count)
  assert.equal(segments[0],44)
  assert.equal(segments.reduce((a,b)=>a+b,0),44+count*4)
})
test('RF64 header represents sample counts above the RIFF limit',async()=>{
  const count=48000*60*60*12
  const bytes=await waveHeader(count).arrayBuffer(),v=new DataView(bytes)
  assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RF64')
  assert.equal(v.getBigUint64(20,true),BigInt(72+count*4))
  assert.equal(v.getBigUint64(28,true),BigInt(count*4))
  assert.equal(v.getBigUint64(36,true),BigInt(count))
  assert.equal(v.getUint32(76,true),0xffffffff)
})
test('streaming WebM emits clusters larger in aggregate than 256 MiB and rewrites offsets',async()=>{
  const mux=webmMux({width:16,height:16,count:260,view:{fps:1}})
  const writes=[]
  const out=sink('video/webm',{write:part=>writes.push(part.size),seek:pos=>assert.equal(pos,0),close(){}})
  await out.begin(mux.header())
  const data=new Blob([new Uint8Array(2*1024*1024)])
  for(let i=0;i<130;i++) await out.write(mux.cluster([{key:true,time:i*2000,data}]))
  const index=mux.index()
  await out.write(index)
  await out.finish(mux.header(index.size))
  assert.equal(writes[0],writes.at(-1))
  assert.equal(writes.length,133)
  assert.ok(writes.reduce((a,b)=>a+b,0)>256*1024*1024)
})
test('abort stops a WAV render between windows and closes the pending write',async()=>{
  const controller=new AbortController()
  let aborted=false
  const out=sink('audio/wav',{write(){controller.abort()},abort:async()=>{aborted=true}})
  await assert.rejects(writeWave(1,()=>assert.fail(),out,()=>{},controller.signal),{name:'AbortError'})
  await out.abort()
  assert.ok(aborted)
})
