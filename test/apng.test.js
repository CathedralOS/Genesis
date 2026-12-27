import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { animation } from '../src/apng.js'

const doc={frames:3,fps:24,width:3,height:2}
const still=PNG.sync.write({width:3,height:2,data:Buffer.alloc(24,42)})
async function collect(first,last,render){
  const chunks=[]
  for await (const chunk of animation(doc,first,last,render)) chunks.push(chunk)
  return Buffer.concat(chunks)
}

test('invalid frame ranges cannot start rendering',async()=>{
  let calls=0
  for(const range of [[0,3],[1,0],[-1,0],[0.5,2],[0,NaN]]) {
    await assert.rejects(collect(...range,()=>{calls++;return still}),/range/)
  }
  assert.equal(calls,0)
})

test('muxer checks dimensions and CRC before reusing PNG data',async()=>{
  const damaged=Buffer.from(still)
  damaged[damaged.length-1]^=1
  await assert.rejects(collect(0,1,()=>damaged),/damaged/)
  await assert.rejects(collect(0,1,()=>still.subarray(0,4)),/signature/)
  const other=PNG.sync.write({width:2,height:3,data:Buffer.alloc(24,42)})
  await assert.rejects(collect(0,1,i=>i?other:still),/matching/)
})

test('one-frame animation preserves the default image in static decoders',async()=>{
  const clip=await collect(2,2,frame=>{assert.equal(frame,2);return still})
  assert.deepEqual(PNG.sync.read(clip).data,PNG.sync.read(still).data)
})
