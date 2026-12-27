import {verifyPrism,products} from './prism.js'
// Prefer the authored Git edges. Stage a path build only on explicit request.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,renameSync} from 'node:fs'
import {resolve,relative} from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const root=process.env.PRISM_ROOT
const manifests=products.map(p=>readFileSync(p.dir+'/build.omg','utf8'))
if(root) verifyPrism(root,manifests)

function build(product,i){
  const {id,dir,files,packages}=product
  const project=root?(id==='png'?'build/local':'build/local-'+id):dir
  if(root){
    mkdirSync(project,{recursive:true})
    const pending=new Map(Object.entries(packages))
    const staged=manifests[i].replace(/Source::Git \{[^]*?package: "([a-z_]+)" \}\n    \}/g,(_,name)=>{
      const path=pending.get(name)
      if(!path) throw Error('No pinned path for '+name)
      pending.delete(name)
      const location=relative(project,resolve(root,path)).replaceAll('\\','/')
      if(!/^[a-zA-Z0-9_. /-]+$/.test(location)) throw Error('Unsupported path characters')
      return 'Source::Path { location: "'+location+'" }'
    })
    if(pending.size || staged.includes('Source::Git')) throw Error('Expected all pinned Git edges for '+id)
    writeFileSync(project+'/build.omg',staged)
    for(const file of files) copyFileSync(dir+'/'+file,project+'/'+file)
  }
  const out='build/'+id+(root?'-local':'-git')
  const args=['build','--build-dir',out,project+'/build.omg']
  if(root) args.push('--offline')
  execFileSync(process.env.OMEGA||'omega',args,{stdio:'inherit'})
  return out
}

// Only activate after both workers compile. A failed build must leave the
// previous working set untouched.
const built=products.map(build)
for(const [i,{id}] of products.entries()){
  const name=process.platform==='win32'?'omega-program.exe':'omega-program'
  mkdirSync('build/'+id,{recursive:true})
  const destination='build/'+id+'/'+name
  const staged=destination+'.'+process.pid
  copyFileSync(built[i]+'/'+name,staged)
  renameSync(staged,destination)
  console.log('Activated worker from '+built[i])
}
