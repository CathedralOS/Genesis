import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {clock} from '../studio/clock.js'
import {edit,parse,write,impact,work} from '../studio/project.js'

const resolve=clock(readFileSync('build/clock/genesis_clock.wasm'))
const source=readFileSync('samples/afterlight/afterlight.genesis','utf8')
const base=parse(source,resolve)
const change=(...commands)=>edit(base,commands,resolve)

test('readable project round-trips through Omega time rules',()=>{
  assert.equal(write(base),source)
  const rows=resolve(['follow','hold trim 0..144','trim 24..132'].map(rule=>({frames:96,rule})))
  assert.deepEqual(rows.map(c=>[c.first,c.length,c.freeze,c.conflict]),[[0,96,false,false],[0,144,true,false],[24,108,false,true]])
  for(const bad of ['trim 0..0','trim 0..123x','trim 0..4294967296','trim 04..12','hold trim 1..0','trim 1..5\n']){
    assert.throws(()=>resolve([{frames:1234,rule:bad}]))
  }
  const n=resolve(Array.from({length:8192},(_,i)=>({frames:i+1,rule:i%2?'follow':'trim 2..4000'})))
  assert.equal(n.at(-1).length,8192)
  assert.equal(n[2].conflict,true)
  assert.equal(n[4096].conflict,false)
})

test('one longer pick across 17 timelines, three distinct dependent results',()=>{
  const longer=change(['pick','s3','a2'])
  const {changes,jobs,cents}=impact(base,longer)
  assert.equal(changes.length,17)
  assert.equal(changes.filter(c=>c.delta===72).length,9)
  assert.equal(changes.filter(c=>c.delta===0).length,8)
  assert.equal(longer.branches.get('b0').cuts[3].at,432)
  assert.deepEqual(jobs.map(x=>[x.id,x.blocked]),[['a22',false],['a23',true],['a24',true]])
  assert.equal(cents,185)
  assert.equal(work(edit(longer,[['pick','s3','a1']],resolve)).cents,0)
  assert.equal(write(base),source)
  const shorter=impact(base,change(['pick','s3','a3']))
  assert.equal(shorter.changes.filter(c=>c.conflict).length,4)
  assert.equal(shorter.changes.filter(c=>c.freeze).length,4)
})
test('pins and fork timing stay local, pruning a referenced take fails atomically',()=>{
  const fork=change(['fork','b0','alt','Scratch'],['pin','alt','3','a3'],['time','alt','3','trim 0..24'])
  assert.equal(fork.branches.get('alt').length,600)
  assert.equal(fork.branches.get('b0').length,720)
  assert.equal(work(fork).cents,0)
  assert.throws(()=>edit(fork,[['mark','s3','a3','prune']],resolve),/in use/)
  assert.throws(()=>change(['mark','s3','a1','prune']))
  assert.throws(()=>change(['recipe','a1','15','a24','Cycle']),/Cycle/)
  assert.throws(()=>parse(source.replace('a1.jpg','../a1.jpg'),resolve))
  assert.throws(()=>parse(source.replace('a1.jpg','path/a1.jpg'),resolve))
  assert.throws(()=>parse(source.replace('branch b0 -','branch b0 b1'),resolve))
})
test('external worker must recompute in dependency order against current receipts',()=>{
  let next=change(['pick','s3','a2'])
  const original=work(next).jobs
  const attach=(r)=>edit(next,[['replace',r.id,'96','fresh-'+r.id+'.jpg',r.expected]],resolve)
  assert.throws(()=>attach(original[2]))
  assert.throws(()=>attach(base.recipes.get('a22')))
  for(const [i,id] of ['a22','a23','a24'].entries()){
    const job=work(next).jobs[0]
    assert.equal(job.id,id)
    assert.equal(job.blocked,false)
    if(i) assert.throws(()=>attach(original[i]))
    next=attach(job)
  }
  assert.equal(work(next).cents,0)
  assert.equal(work(edit(next,[['replace','a2','200','new-source.jpg']],resolve)).cents,185)
})
test('headless init, import batch, inspect, plan, atomic edit and stale revision rejection',t=>{
  const dir=mkdtempSync('build/cli-'),file=dir+'/test.genesis'
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const run=(op,...args)=>execFileSync(process.execPath,['studio/cli.js',op,file,...args],{encoding:'utf8',stdio:'pipe'})
  run('init','Field Test')
  run('import','shot','72','build/atlas/a1.jpg','build/atlas/a2.jpg')
  const doc=parse(readFileSync(file,'utf8'),resolve)
  const ids=[...doc.media.keys()]
  assert.equal(ids.length,2)
  const args=['pick','shot',ids[1]]
  const revision=run('plan',...args).split('\n')[0].split(' ')[1]
  assert.equal(readFileSync(file,'utf8'),write(doc))
  run('apply',revision,...args)
  assert.throws(()=>run('apply',revision,'pick','shot',ids[0]),/Stale revision/)
  assert.match(run('library'),new RegExp(ids[1]))
  assert.equal(doc.branches.size,0)
})
test('archiving a timeline keeps its descendants and excludes idle jobs',()=>{
  const minimal=parse('genesis 1 24 Test\nmedia x 10 x.jpg\nmedia y 10 y.jpg\nrecipe y 5 x 0000000000000000 More\nshot a x A\ntake a x open Base\ntake a y open Next\nbranch main - Main\ncut main a y follow\nbranch child main Child\ncut child a * follow\n',resolve)
  assert.equal(work(minimal).cents,5)
  const archived=edit(minimal,[['archive','main']],resolve)
  assert.equal(work(archived).cents,0)
  assert.throws(()=>edit(archived,[['archive','child']],resolve))
  assert.equal(write(edit(archived,[['restore','main']],resolve)),write(minimal))
})
test('quote and deliver an external batch with provenance and reject outdated results',t=>{
  const dir=mkdtempSync('build/cli-'),file=dir+'/test.genesis'
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const run=(op,...args)=>execFileSync(process.execPath,['studio/cli.js',op,file,...args],{encoding:'utf8',stdio:'pipe'})
  run('init','Batch')
  run('import','ref','72','build/atlas/a1.jpg')
  const result=run('quote','18','35','@ref','Continue')
  assert.match(result,/18 outputs 630 cents/)
  const receipt=result.split(' ')[1]
  const deliver=()=>run('deliver','next','96','35','@ref',receipt,'Continue','build/atlas/a2.jpg','build/atlas/a3.jpg')
  deliver()
  const doc=parse(readFileSync(file,'utf8'),resolve)
  assert.equal(doc.recipes.size,2)
  assert.equal(work(doc).jobs.length,0)
  run('replace',doc.shots.get('ref').pick,'72','build/atlas/a4.jpg')
  assert.throws(deliver,/Stale batch/)
  assert.match(run('plan'),/1 jobs 35 cents/)
})

test('a photo library is valid with zero compositions, including nested collections and unplaced recipes',()=>{
  const p=parse('genesis 2 24 Test\n',resolve)
  const lib=edit(p,[
    ['folder','actors','-','Characters'],['folder','mara','actors','Mara'],
    ['media','a','1','profile.png'],['media','b','1','second.png'],['media','c','1','derived.png'],
    ['set','look','mara','a','Appearance'],['take','look','a','Profile'],['take','look','b','Other'],
    ['set','hero','-','c','Poster'],['take','hero','c','Poster'],['recipe','c','75','@look','Use this reference'],
    ['note','a','A note with spaces']
  ],resolve)
  assert.equal(lib.branches.size,0)
  assert.equal(write(parse(write(lib),resolve)),write(lib))
  assert.throws(()=>edit(lib,[['organize','folder','actors','mara']],resolve),/Cycle/)
  assert.throws(()=>edit(lib,[['mark','look','b','keep']],resolve))
  assert.equal(work(edit(lib,[['pick','look','b']],resolve)).cents,75)
  assert.equal(work(edit(lib,[['note','a','Edited note']],resolve)).cents,0)
})
test('absolute visual and voice tracks stay independent of the ripple sequence',()=>{
  const p=parse(readFileSync('build/atlas/afterlight.genesis','utf8'),resolve)
  assert.equal(write(parse(write(p),resolve)),write(p))
  const fork=edit(p,[['fork','b0','alt','Pinned'],
    ['layer','alt','radio','A1','96','voice','voice1','70','50','50','100','follow']],resolve)
  const next=edit(fork,[['pick','voice','voice2'],['pick','s3','a2']],resolve)
  assert.deepEqual(next.branches.get('alt').layers.map(c=>[c.id,c.at]),[['report1',72],['voice1',96]])
  assert.equal(next.branches.get('b0').layers[1].id,'voice2')
  assert.equal(next.branches.get('b0').length,792)
  assert.throws(()=>edit(fork,[['mark','voice','voice1','prune'],['pick','voice','voice2']],resolve),/in use/)
  assert.throws(()=>edit(p,[['append','b0','voice']],resolve),/track/)
  assert.throws(()=>edit(p,[['layer','b0','bad','A1','0','mara','*','100','50','50','100','follow']],resolve),/track/)
})
test('a downloaded brief can receive external results and checks its references',async t=>{
  const {brief,readBrief}=await import('../studio/project.js')
  const dir=mkdtempSync('build/studio-'),file=dir+'/project.genesis',ticket=dir+'/test.brief'
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const source=readFileSync('build/atlas/afterlight.genesis','utf8'),p=parse(source,resolve)
  const text=brief(p,'mara','18','60','mara1','Continue in blue')
  assert.throws(()=>readBrief(p,text,19))
  const changed=edit(p,[['replace','mara1','120','replacement.png']],resolve)
  assert.throws(()=>readBrief(changed,text,18),/Stale/)
  writeFileSync(file,source);writeFileSync(ticket,text)
  execFileSync(process.execPath,['studio/cli.js','return',file,ticket,'120','build/atlas/mara-04.png'])
  const next=parse(readFileSync(file,'utf8'),resolve)
  assert.equal(next.sets.get('mara').takes.size,10)
  assert.equal(work(next).jobs.length,0)
})
