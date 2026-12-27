// Real Omega Git resolution against a temporary local workspace. The POSIX
// upload-pack transport follows Omega's authored_git_source integration test.
import {execFileSync} from 'node:child_process'
import {chmodSync,readdirSync,cpSync,copyFileSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {resolve,join,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyPrism,packageTrees,products} from './prism.js'
import {jpegFixture} from './jpeg-fixture.js'
import {readPng} from '../src/assets.js'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
if(!process.env.PRISM_ROOT || process.platform==='win32')
  throw Error('Set PRISM_ROOT to your pinned Prism snapshot on a POSIX host')
const manifests=products.map(p=>readFileSync(p.dir+'/build.omg','utf8'))
verifyPrism(process.env.PRISM_ROOT,manifests)
const combined=process.argv.includes('--combined')
const jpeg=jpegFixture('progressive')
mkdirSync('build',{recursive:true})
const temp=mkdtempSync(resolve('build','prism-git-'))
const remote=join(temp,'remote')
const client=join(temp,'client')
const cache=join(temp,'cache')
const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false',...args],{
  cwd:remote,encoding:'utf8',stdio:['ignore','pipe','inherit']
}).trim()

function stage(){
  mkdirSync(client)
  mkdirSync(remote)
  for(const path of Object.keys(packageTrees))
    cpSync(resolve(process.env.PRISM_ROOT,path),join(remote,path),{recursive:true})
  copyFileSync('tools/workspace.omg',join(remote,'build.omg'))
  git('init','--quiet')
  git('add','-f','.')
  git('-c','user.name=Genesis','-c','user.email=fixture@example.invalid','commit','--quiet','-m','Local Prism workspace')
  for(const [path,hash] of Object.entries(packageTrees)){
    if(git('rev-parse','HEAD:'+path)!==hash) throw Error('Git changed the pinned package tree '+path)
  }
  const commit=git('rev-parse','HEAD')
  // Keep the declared selection and transitive edges intact. Never redirect
  // the real repository URL or present the fixture as the upstream commit.
  for(const [i,product] of products.entries()){
    const folder=join(client,product.id)
    mkdirSync(folder)
    let manifest=manifests[i]
    let count=Object.keys(product.packages).length
    if(combined){
      // Both workers resolve all five members. Start with PNG for the
      // image worker and WAV for the audio worker, retaining their own order.
      const extra=[]
      const names=new Set(Object.keys(product.packages))
      for(const source of manifests){
        for(const [,edge,name] of source.matchAll(/(    _ = Build::dependency\(builder, [^]*?package: "([a-z_]+)" \}\n    \}\)\);\n)/g)){
          if(!names.has(name)) extra.push(edge)
          names.add(name)
        }
      }
      count=Object.keys(packageTrees).length
      if(names.size!==count) throw Error('Missing Prism selection in combined manifests')
      manifest=manifest.replace('    Build::bind',extra.join('')+'    Build::bind')
    }
    const staged=manifest.replaceAll('https://github.com/CathedralOS/omega-prism.git','ssh://git@genesis-fixture.invalid/prism.git')
      .replaceAll(/revision: "[a-f0-9]{40}"/g,'revision: "'+commit+'"')
    if(staged.match(/genesis-fixture\.invalid/g)?.length!==count || staged.split(commit).length!==count+1)
      throw Error('Expected '+count+' pinned Git dependencies')
    writeFileSync(join(folder,'build.omg'),staged)
    for(const file of product.files) copyFileSync(product.dir+'/'+file,join(folder,file))
  }
  console.log('Local workspace commit '+commit)
}

function compile(name,offline,id){
  const out=join(temp,name+'-'+id)
  const env={...process.env,OMEGA_CACHE_DIR:cache,OMEGA_GIT_TEST_REMOTE:remote,GIT_SSH_VARIANT:'simple',
    GIT_SSH_COMMAND:`sh -c 'exec git upload-pack "$OMEGA_GIT_TEST_REMOTE"' ssh`}
  const args=['build','--build-dir',out,...offline?['--offline']:[],'build.omg']
  execFileSync(process.env.OMEGA||'omega',args,{cwd:join(client,id),env,stdio:['ignore','inherit','inherit']})
  const worker=join(out,'omega-program')
  if(id==='wave'){
    // One PCM sample with an extra JUNK chunk. Prism must return a
    // canonical WAV header and preserve the original sample bytes.
    const riff=Buffer.from('524946462600000057415645666d74201000000001000100803e0000007d0000020010006461746102000000cdab','hex')
    const decorated=Buffer.concat([riff.subarray(0,36),Buffer.from('4a554e4b020000001234','hex'),riff.subarray(36)])
    decorated.writeUInt32LE(decorated.length-8,4)
    const input=Buffer.concat([Buffer.from([decorated.length,0,0,0]),decorated])
    const result=execFileSync(worker,[],{input,timeout:10000})
    if(!result.equals(riff)) throw Error('Prism WAV normalization failed')
    return {worker,result}
  }
  const input=Buffer.from([1,0,1,0,255,0,0,128])
  const result=execFileSync(worker,[],{input,timeout:10000})
  readPng(result,true)
  const associated=Buffer.from([0,0,1,0,1,0,1,0,128,0,0,128])
  const straight=execFileSync(worker,[],{input:associated,timeout:10000})
  if(!straight.equals(result)) throw Error('Premultiplied red did not match straight-alpha red')
  const change=Buffer.from([0,0,2,0,1,0,1,0,128,0,0,128,0,0,0,0])
  const gray=Buffer.from([1,0,1,0,128,128,128,255])
  const compare=input=>execFileSync(worker,[],{input,timeout:10000})
  if(!compare(change).equals(compare(gray))) throw Error('Difference failed to capture alpha on both mattes')
  const header=Buffer.from([0,0,3,0,0,0,0,0])
  header.writeUInt32LE(jpeg.length,4)
  const photo=compare(Buffer.concat([header,jpeg]))
  const {width,height}=readPng(photo,true)
  if(width!==37 || height!==19) throw Error('Prism JPEG normalization failed')
  return {worker,result:Buffer.concat([result,photo])}
}

// Check the v1 cache layout at the tested Omega version. Every transitive
// path dependency should resolve to the same source as its direct Git edge.
function checkMembers(){
  const members=readdirSync(cache,{recursive:true,withFileTypes:true}).filter(entry=>
    entry.isDirectory() && entry.name.startsWith('tree-') && basename(dirname(entry.parentPath))==='workspace-members')
    .map(entry=>join(entry.parentPath,entry.name))
  const parents=new Set(members.map(path=>dirname(path)))
  const actual=members.map(path=>basename(path).slice(5)).sort()
  if(parents.size!==1 || actual.join()!==Object.values(packageTrees).sort().join())
    throw Error('Expected exactly one cached Git workspace with the five pinned member trees, found '+JSON.stringify(members))
  console.log('Verified a shared workspace for all five package trees')
}

try{
  stage()
  console.log('Building from Git with a fresh Omega cache')
  const first=products.map(p=>compile('first',false,p.id))
  checkMembers()
  renameSync(remote,join(temp,'disconnected'))
  console.log('Rebuilding offline into empty output directories')
  const second=products.map(p=>compile('second',true,p.id))
  checkMembers()
  for(const [i,p] of products.entries()){
    if(!first[i].result.equals(second[i].result)) throw Error(p.id+' bytes differ after offline rebuild')
  }
  for(const [i,p] of products.entries()){
    mkdirSync('build/'+p.id,{recursive:true})
    renameSync(second[i].worker,'build/'+p.id+'/omega-program')
  }
  console.log('Activated offline Git builds in build/png and build/wave')
}finally{
  // Omega marks materialized source directories read-only. Restore only
  // directory permissions under this run's disposable tree before cleanup.
  for(const entry of readdirSync(temp,{recursive:true,withFileTypes:true})){
    if(entry.isDirectory()) chmodSync(join(entry.parentPath,entry.name),0o700)
  }
  rmSync(temp,{recursive:true})
}
