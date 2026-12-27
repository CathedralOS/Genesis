import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
mkdirSync('build/clock',{recursive:true})
execFileSync(process.env.OMEGA || 'omega',['build','--offline','--target','wasm32_wasi',
  '--build-dir','build/clock','tools/wire-text/build.omg'],{stdio:'inherit'})
