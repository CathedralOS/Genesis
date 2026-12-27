import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rateMode} from '../src/motion.js'

const module=new WebAssembly.Module(readFileSync('build/animation/genesis_motion.wasm'))

// Two messages with nonzero high bytes and a truncated third. Supply partial
// reads even in the middle of a u16, as a pipe or a WASI host is free to do.
function stream(limit) {
  const input=Buffer.alloc(31)
  ;[276,361,500,rateMode,0,0,1,10,512,rateMode,0,0,276,361,500].forEach(
    (word,i)=>input.writeUInt16LE(word,2*i))
  let cursor=0
  const output=[],reads=[]
  function io(fd,iovec,count,actual) {
    assert.equal(count,1)
    const memory=new DataView(instance.exports.memory.buffer)
    const start=memory.getUint32(iovec,true),size=memory.getUint32(iovec+4,true)
    const bytes=new Uint8Array(memory.buffer,start,size)
    if(fd===0) {
      reads.push(size)
      const n=Math.min(limit,size,input.length-cursor)
      bytes.set(input.subarray(cursor,cursor+n))
      cursor+=n
      memory.setUint32(actual,n,true)
    } else {
      assert.equal(fd,1)
      output.push(...bytes)
      memory.setUint32(actual,size,true)
    }
    return 0
  }
  const instance=new WebAssembly.Instance(module,{wasi_snapshot_preview1:{fd_read:io,fd_write:io}})
  instance.exports._start()
  assert.equal(cursor,input.length)
  assert.deepEqual(output,[126,1,51,0]) // 382 and 51, little endian
  return reads
}

test('Omega accepts short reads at every byte boundary and discards incomplete records',()=>{
  for(let n=1;n<12;n++) stream(n)
})
test('Omega reads whole motion records when available',()=>{
  assert.deepEqual(stream(12),[12,12,12,5])
})
