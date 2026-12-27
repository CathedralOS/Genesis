import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

// Source tree IDs from the GitHub Git Trees API at the authored Prism pin.
// Check exactly the five consumed package roots, without writing a Git index.
const pin = 'aecc62c38a638a5735795f4fab17d1e0511ffce8'
export const packageTrees = {
  'codecs/audio/wav':'986daa24dfa8bd793e82f51b6a73454591ecd9f9',
  'dsp':'71fcdd8210eb2b67d198fb1cdf5e39de6798f19e',
  'frame':'dc592ef9f6bf7c691de47fd2420aea2cad1bd08b',
  'codecs/image/jpeg':'e9fa7562c14fad9e63e028053c995a0a109e21e5',
  'codecs/image/png':'1d7aa0eb01105619f42b87c08c577eff3c5b1ca6'
}
function objectId(type,bytes) {
  return createHash('sha1').update(type+' '+bytes.length+'\0').update(bytes).digest()
}
function tree(dir) {
  const files = readdirSync(dir,{withFileTypes:true})
  const key = e => Buffer.from(e.name+(e.isDirectory()?'/':''))
  const parts = files.sort((a,b)=>Buffer.compare(key(a),key(b))).flatMap(entry=>{
    const file=join(dir,entry.name)
    if(!entry.isFile() && !entry.isDirectory()) throw Error('Unsupported Prism file '+file)
    const mode=entry.isDirectory()?'40000':(statSync(file).mode & 0o100)?'100755':'100644'
    const hash=entry.isDirectory()?tree(file):objectId('blob',readFileSync(file))
    return [Buffer.from(mode+' '+entry.name+'\0'),hash]
  })
  return objectId('tree',Buffer.concat(parts))
}
export const products=[
  {id:'png',dir:'native',files:['main.omg','normalize.omg','alpha.omg','difference.omg','encode.omg','photo.omg'],packages:{
    prism_png:'codecs/image/png',prism_jpeg:'codecs/image/jpeg',prism_frame:'frame',prism_dsp:'dsp'}},
  {id:'wave',dir:'wave',files:['main.omg','wave.omg'],packages:{
    prism_wav:'codecs/audio/wav',prism_dsp:'dsp'}}
]
export function verifyPrism(root,manifests) {
  const manifest=manifests.join('\n')
  const revisions=[...manifest.matchAll(/revision:\s*"([^"]+)"/g)]
  if(revisions.length!==products.reduce((n,p)=>n+Object.keys(p.packages).length,0) || revisions.some(([,revision])=>revision!==pin))
    throw Error('Refresh all Prism dependency pins and source trees together')
  for(const [dir,hash] of Object.entries(packageTrees)){
    if(tree(join(root,dir)).toString('hex')!==hash)
      throw Error('Expected a clean '+dir+' source tree from omega-prism '+pin)
  }
  console.log('Verified Prism PNG, JPEG, WAV, frame and DSP source trees at '+pin)
}
