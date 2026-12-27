import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {streams} from '../src/motion.js'

const program=fileURLToPath(new URL('../build/engine-native/omega-program'+(process.platform==='win32'?'.exe':''),import.meta.url))
function native(input,output){
  const result=execFileSync(program,[],{input,maxBuffer:output.length+4096})
  if(result.length!==output.length) throw Error('Incomplete native Omega response')
  output.set(result)
}
const mode=process.env.GENESIS_ENGINE??'wasm'
if(!['native','wasm'].includes(mode)) throw Error('GENESIS_ENGINE must be native or wasm')
export default mode==='native'?native:streams(readFileSync(new URL('../build/engine/genesis.wasm',import.meta.url)))
