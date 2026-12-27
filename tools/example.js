import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {storedArchive} from '../src/frames.js'
import {clock} from '../studio/clock.js'
import {read,write} from '../workbench/model.js'
import {landscape} from './landscapes.js'

const decode=clock(readFileSync('build/clock/genesis_clock.wasm'))
const project=read(readFileSync('samples/observatory.genesis','utf8'),decode)
mkdirSync('build/atlas',{recursive:true})
execFileSync('sh',['tools/voices.sh','first'],{stdio:'inherit'})
const media=new Map([
  ['a1.jpg',await landscape(0)],
  ['a6.jpg',await landscape(5)],
  ['line-1.wav',readFileSync('build/atlas/line-1.wav')]
])
const files=new Map([['project.genesis',Buffer.from(write(project))]])
for(const {file} of project.nodes.values()){
  if(!file) continue
  if(!media.has(file)) throw Error('No generator for '+file)
  files.set(file,media.get(file))
}
const entries=[...files],parts=[]
for await(const part of storedArchive(entries.length,i=>entries[i])) parts.push(part)
writeFileSync('build/Observatory.zip',Buffer.concat(parts))
console.log('Built build/Observatory.zip')
