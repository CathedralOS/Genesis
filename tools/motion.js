// Validate the compiler output before replacing the working module. Early
// Omega WASI backends could return the right byte count with the wrong data.
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {sampler,rateMode,passageMode} from '../src/motion.js'

mkdirSync('build/animation',{recursive:true})
const staging=mkdtempSync('build/motion-')
try {
  execFileSync(process.env.OMEGA || 'omega', [
    'build','--offline','--target','wasm32_wasi','--build-dir',staging,'motion/build.omg'
  ],{stdio:['ignore','inherit','inherit']})
  const module=join(staging,'genesis_motion.wasm')
  const sample=sampler(readFileSync(module))
  const [half,rate]=sample([[1,0,2,0],[276,361,500,rateMode]])
  if(half!==32767/65535 || rate!==382)
    throw Error('Omega WASI motion check failed. Use an Omega build with full-width byte sequence reads and writes. See README.md under Build.')
  const pcm=sample.pcm(Uint8Array.of(0,64,0,64,0,64),1,150,8000,1,1,0,3)
  if(pcm.join()!=='0,0,0,12,0,0') throw Error('Omega WASI PCM fade check failed')
  const edges=sample([100,100,100,0,0,0,0,0].map((n,i)=>[n,100,5,passageMode,Number(i===0)]))
  if(edges.join()!=='0,0,1,0,0,0,0,2') throw Error('Omega WASI sound boundary check failed')
  renameSync(module,'build/animation/genesis_motion.wasm')
} finally {
  rmSync(staging,{recursive:true,force:true})
}
