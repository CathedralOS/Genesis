import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {brief,propose,createGroup,edit} from '../src/document.js'
import {reviewProposal} from '../src/review.js'
import {motion,load} from '../src/local.js'

const doc=load('samples/phase.genesis.json')
const pulse=load('samples/pulse.proposal.json')
const sample=motion()
const set=(id,values)=>({op:'set',id,values})
const key=(property,frame,value)=>({op:'key',property,frame,value,id:'sun'})
async function prepare(original,scope,ops){
  const {base}=await brief(original,scope)
  return reviewProposal(original,{base,ops},scope,sample)
}

test('review separates fields and keeps interleaved track edits in replay order',async()=>{
  const ops=[...pulse.ops]
  ops.splice(2,0,key('x',30,0))
  ops.push(key('x',20,30),set('sun',{opacity:.9,x:21}))
  const r=await prepare(doc,'sun',ops)
  assert.deepEqual(r.items.map(v=>[v.kind,v.property]),[
    ['field','fill'],['track','scale'],['track','x'],['field','opacity'],['field','x']])
  assert.deepEqual(r.items[1].frames,[0,45,90,135])
  assert.deepEqual(r.items[2].frames,[20,30])
  const result=await r.select([4,3,2])
  assert.deepEqual(result.patch.ops,[...ops.slice(1,-1),set('sun',{opacity:.9})])
  assert.deepEqual(result.doc,await propose(doc,result.patch,'sun'))
  assert.deepEqual((await r.select([1,2,3,4,5])).doc,r.full)
  assert.equal(result.doc.layers[0].fill,doc.layers[0].fill)
  assert.equal(result.doc.layers[0].tracks.scale.length,5)
  assert.equal(doc.layers[0].tracks.scale.length,3)
  for(const picks of [[],[0],[1,1],[6],[2.5],['1'],null]) await assert.rejects(r.select(picks))
})

test('the entire incoming proposal and the selected result must both pass scope and dependency checks',async()=>{
  await assert.rejects(reviewProposal(doc,pulse,'orbit'),/Stale/)
  await assert.rejects(reviewProposal(doc,{...pulse,ops:[...pulse.ops,set('orbit',{opacity:0})]},'sun'),/Only/)
  const add={op:'add',layer:{id:'new',type:'ellipse',x:3,y:4,width:24,height:32,fill:'#aaaaaa'}}
  const r=await prepare(doc,undefined,[add,set('new',{opacity:.4,hidden:true}),set('sun',{x:20})])
  await assert.rejects(r.select([2,4]),/missing layer/)
  const {patch}=await r.select([4,2,1])
  assert.deepEqual(patch.ops,[add,set('new',{opacity:.4}),set('sun',{x:20})])
  const missingTrack=await prepare(doc,'sun',[set('sun',{tracks:{x:[{frame:0,value:14}]}}),
    {op:'retime',id:'sun',from:0,to:5,property:'x'}])
  await assert.rejects(missingTrack.select([2]),/No matching/)
  const original=structuredClone(doc)
  const bound=await prepare(original,'sun',pulse.ops)
  original.title='Edited after opening'
  await assert.rejects(bound.select([1]),/Stale/)
})

test('a saved selection stays bound to the original palette, text, mask or group scope',async()=>{
  const selected={palette:['sun','orbit']}
  const r=await prepare(doc,selected,[set('sun',{fill:'#aa0000'}),set('orbit',{stroke:'#123456'})])
  const {patch,doc:next}=await r.select([2])
  await assert.rejects(propose(doc,patch,{palette:['orbit']}),/Stale/)
  assert.deepEqual(next.layers[0],doc.layers[0])
  assert.equal(next.layers[1].stroke,'#123456')
  const text=await prepare(doc,['phase','shift'],[set('phase',{text:'Rise'}),set('shift',{text:'Fall'})])
  assert.deepEqual((await text.select([1])).patch.ops,[set('phase',{text:'Rise'})])
  const mask={points:[[0,0],[10,10],[0,10]]}
  const masked=edit(doc,[set('sun',{mask})])
  const shapes=await prepare(masked,{mask:'sun'},[key('mask:0',0,[1,1]),key('mask:2',30,[3,4]),key('mask:0',60,[0,0])])
  const subset=await shapes.select([1])
  assert.deepEqual(shapes.items[0].frames,[0,60])
  assert.equal(subset.doc.layers[0].tracks['mask:2'],undefined)
  assert.doesNotMatch(JSON.stringify(shapes.items),/Solar|Orbit|#ff541d|scale/)
  await assert.rejects(propose(masked,subset.patch,'sun'),/Stale/)
  const group=createGroup(doc,'pair',['sun','orbit'])
  const move=await prepare(group,{group:'pair'},[set('pair',{x:20,y:18})])
  assert.deepEqual((await move.select([2])).patch.ops,[set('pair',{y:18})])
})

test('layout, bulk key moves and Omega timing maps each stay indivisible',async()=>{
  const ids=['sun','orbit']
  for(const [scope,op] of [
    [{timing:ids},{op:'pace',markers:[[90,64]]}],
    [{layout:ids},{op:'layout',ids,dx:1,dy:-1}],
    ['sun',{op:'retime',id:'sun',from:90,to:75}]]){
    const r=await prepare(doc,scope,[op])
    assert.equal(r.items.length,1)
    assert.deepEqual((await r.select([1])).doc,r.full)
    if(scope.timing) assert.deepEqual(r.items[0].frames,[64,90])
  }
})

test('review CLI lists edits, picks a field and a track and rejects invalid choices without output',()=>{
  const run=(name,...args)=>spawnSync(process.execPath,['src/cli.js',name,'samples/phase.genesis.json',
    'samples/eclipse.proposal.json',...args],{encoding:'utf8'})
  const flags=['--layers','orbit,sun']
  const result=run('review',...flags)
  assert.equal(result.status,0,result.stderr)
  const {items,base}=JSON.parse(result.stdout)
  assert.deepEqual(items.map(r=>r.property),['fill','stroke','strokeWidth','rotation'])
  const saved=run('pick','4,2',...flags)
  assert.equal(saved.status,0,saved.stderr)
  assert.deepEqual(JSON.parse(saved.stdout),{base,ops:[set('orbit',{stroke:'#ef5319'}),load('samples/eclipse.proposal.json').ops[2]]})
  for(const args of [['1','sun'],['0',...flags],['2,2',...flags],['5',...flags],['1,',...flags],['1e0',...flags],['1',...flags,'--mask','orbit']]){
    const error=run('pick',...args)
    assert.equal(error.status,1)
    assert.equal(error.stdout,'')
  }
})

test('the review sample keeps the original fill and the proposed motion across the loop',async t=>{
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {resolve}=await import('node:path')
  const {atFrame,validate}=await import('../src/document.js')
  const {svg}=await import('../src/render.js')
  const cwd=mkdtempSync(resolve('build/compare-'))
  t.after(()=>rmSync(cwd,{force:true,recursive:true}))
  const run=spawnSync(process.execPath,[resolve('samples/review.js')],{cwd})
  assert.equal(run.status,0,run.stderr.toString())
  const read=name=>load(resolve(cwd,'build',name+'.json'))
  const selection=await propose(doc,read('Motion-only.proposal'),'sun')
  assert.deepEqual(selection,read('Motion-only.genesis'))
  assert.deepEqual(selection.layers[0].tracks,(await propose(doc,pulse,'sun')).layers[0].tracks)
  const board=validate(read('Review.genesis'))
  for(const frame of [0,24,45,90,132,175,180]){
    const layers=atFrame(board,frame,sample)
    const sun=prefix=>layers.find(l=>l.id===prefix+'_sun')
    assert.equal(sun('selection').scale,sun('proposal').scale)
    assert.equal(sun('selection').fill,sun('original').fill)
    assert.notEqual(sun('selection').fill,sun('proposal').fill)
  }
  assert.equal(svg(board,0,sample),svg(board,180,sample))
})
