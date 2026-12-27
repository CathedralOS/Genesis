// Check the same wire bytes through the interpreter and the compiled module.
// Use a short batch here so this stays within the interpreter's work budget.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {sampler,rateMode,sequenceMode,lineMode,phraseMode,passageMode,cutMode,intervalMode} from '../src/motion.js'

test('Psi and WASI agree across guarded exits, partial records and detector state',()=>{
  const requests=[
    [7,7,7,0], [1,0,2,0], [276,361,500,rateMode], [276,0,500,rateMode],
    [65535,65535,65535,cutMode], [9,5,10,intervalMode,2,2],
    [4,0,0,lineMode,0,0], [5,0,1,lineMode,3,4],
    [7,1,0,sequenceMode,3,2], [7,1,1,sequenceMode,3,2],
    ...[5,5,5,0,0,0,0,0].map((n,i)=>[n,2,5,passageMode,Number(i===0)]),
    [5,2,4,phraseMode,1], [5,2,4,phraseMode], [5,2,4,phraseMode]
  ]
  const input=Buffer.alloc(12*requests.length+5)
  requests.forEach((request,i)=>request.forEach((n,k)=>input.writeUInt16LE(n,12*i+2*k)))
  const psi=spawnSync(process.env.OMEGA||'omega',['run','--target','wasm32_wasi','motion/build.omg'],{input,timeout:30000})
  assert.ifError(psi.error)
  assert.equal(psi.status,0,psi.stderr.toString())
  assert.equal(psi.stdout.length,requests.length*2)
  const sample=sampler(readFileSync('build/animation/genesis_motion.wasm'))
  const words=sample(requests).map((value,i)=>[rateMode,cutMode,sequenceMode,phraseMode,passageMode].includes(requests[i][3])?value:Math.round(value*65535))
  assert.deepEqual(words.map((_,i)=>psi.stdout.readUInt16LE(i*2)),words)
  assert.deepEqual(words.slice(-11,-3),[0,0,1,0,0,0,0,2])
  assert.deepEqual(words.slice(-3),[0,0,1])
})

test('Psi and WASI agree on a stereo PCM range with overlapping fades and a wide position',()=>{
  const pcm=Buffer.alloc(20)
  ;[-32768,32767,1,-1,-6789,5483,0,-1,-32768,32767].forEach((n,i)=>pcm.writeInt16LE(n,2*i))
  const input=Buffer.alloc(24+pcm.length)
  ;[2,177,48000,65529,2000,1].forEach((n,i)=>input.writeUInt16LE(n,2*i))
  ;[65536,65541,5].forEach((n,i)=>input.writeUInt32LE(n,12+i*4))
  pcm.copy(input,24)
  const psi=spawnSync(process.env.OMEGA||'omega',['run','--target','wasm32_wasi','motion/build.omg'],{input,timeout:30000})
  assert.ifError(psi.error)
  assert.equal(psi.status,0,psi.stderr.toString())
  const sample=sampler(readFileSync('build/animation/genesis_motion.wasm'))
  const out=sample.pcm(pcm,2,177,48000,2000,1,65536,65541)
  assert.deepEqual(psi.stdout,Buffer.from(out))
  assert.equal(psi.stdout.readInt16LE(0),-4833)
  assert.equal(psi.stdout.readUInt32LE(16),0)
})
