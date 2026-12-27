import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'

const native=process.argv.includes('--native')
const dir=native?'build/engine-native':'build/engine'
mkdirSync(dir,{recursive:true})
execFileSync(process.env.OMEGA||'omega',['build','--offline',...native?[]:['--target','wasm32_wasi'],'--build-dir',dir,'engine/build.omg'],{stdio:'inherit'})
