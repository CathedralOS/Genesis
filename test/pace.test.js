import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {pace,brief,propose,createGroup,validate,layerRange,edit} from '../src/document.js'
import {timings} from '../src/pace.js'
import {svg} from '../src/render.js'
import {previewView} from '../src/sheet.js'
import {cutMode} from '../src/motion.js'
import {motion} from '../src/local.js'
import {blank} from './artwork.js'

const sample=motion()
const read=name=>JSON.parse(readFileSync('samples/'+name+'.genesis.json'))
const form=read('form-in-motion')
const phase=read('phase')
const at=(doc,id)=>doc.layers.find(l=>l.id===id)
const roots=form.layers.filter(l=>!l.locked).map(l=>l.id)
const markers=[[48,33],[96,78]]
const op={op:'pace',markers}

test('Omega maps half-open boundaries exactly through frame 65535',()=>{
  const batch=[]
  for(const before of [1,2,3,24,120,255,8193,65536]) for(const after of [1,2,3,120,240,32769,65536]){
    for(const n of new Set([0,Math.floor(before/2),before-1])) batch.push([n,before-1,after-1,cutMode])
  }
  assert.deepEqual(sample(batch),batch.map(([n,b,a])=>Math.round(n*(a+1)/(b+1))))
  const doc={...blank,frames:65536,layers:[{...phase.layers[2],span:{first:32768,last:65535}}]}
  const next=pace(doc,65536,[[32768,49000]],sample)
  assert.deepEqual(next.layers[0].span,{first:49000,last:65535})
})

test('adjacent shots retain their endpoints and cuts without gaps across many durations',()=>{
  const original=structuredClone(form)
  assert.deepEqual(timings(form).cuts,[48,96])
  for(const frames of [60,71,96,101,121,144,181,233,288,65536]){
    const d=pace(form,frames,[],sample)
    const cuts=[0,Math.round(frames/3),Math.round(2*frames/3),frames]
    assert.deepEqual(timings(d).cuts,cuts.slice(1,-1))
    assert.equal(d.fps,form.fps)
    assert.equal(d.frames,frames)
    for(const [i,id] of ['form','in','motion'].entries()){
      const layer=at(d,id)
      const {first,last}=layerRange(layer,frames)
      assert.equal(first,cuts[i])
      assert.equal(last,cuts[i+1]-1)
      const track=Object.values(layer.tracks)[0]
      assert.equal(track[0].frame,first)
      assert.equal(track.at(-1).frame,last)
    }
    assert.ok(at(d,'series')===at(form,'series'))
  }
  assert.deepEqual(form,original)
  const adjusted=pace(form,144,markers,sample)
  assert.deepEqual(timings(adjusted).cuts,[33,78])
  for(const [a,b] of [[0,0],[47,32],[48,33],[95,77],[96,78],[143,143]]){
    const spans=(d,n)=>d.layers.filter(l=>{const r=layerRange(l,d.frames);return r.first<=n && n<=r.last}).map(l=>l.id)
    assert.deepEqual(spans(form,a),spans(adjusted,b))
  }
})

test('fades, path reveals, point keys and line cascades follow shared timing markers',()=>{
  const source=validate({...blank,frames:61,layers:[
    {id:'line',x:0,y:0,type:'path',points:[[0,0],[20,30]],fill:'none',stroke:'#123abc',strokeWidth:3,draw:20,
      tracks:{'point:0':[{frame:0,value:[0,0]},{frame:20,value:[8,10],ease:'smooth'},{frame:60,value:[19,4]}]}},
    {id:'title',x:4,y:20,type:'text',size:15,fill:'#111111',text:'a\nb\nc',entrance:{duration:10,stagger:5,rise:15},span:{fadeIn:20,fadeOut:10}}
  ]})
  const d=pace(source,61,[[20,30]],sample)
  assert.deepEqual(d.layers[1].entrance,{duration:14,stagger:8,rise:15})
  assert.deepEqual(d.layers[1].span,{fadeIn:30,fadeOut:7})
  assert.equal(d.layers[0].draw,30)
  assert.deepEqual(d.layers[0].tracks['point:0'][1],{frame:30,value:[8,10],ease:'smooth'})
  assert.equal(svg(source,20,sample),svg(d,30,sample))
  assert.equal(pace(source,61,[],sample),source)
})

test('invalid maps, collapsed shots, collisions and timed locks fail without changing the source',()=>{
  for(const pairs of [null,{},[null],[[0,5]],[[4,3],[4,6]],[[4,6],[5,6]],[[3,1.5]],[[3,144]],[[144,2]],Array(33).fill([1,2])]){
    assert.throws(()=>pace(form,144,pairs,sample))
  }
  for(const n of [0,1.1,65537]) assert.throws(()=>pace(phase,n,[],sample))
  assert.throws(()=>pace(form,1,[],sample),/disappear/)
  assert.throws(()=>pace(phase,2,[],sample),/collide/)
  const locked={...phase,layers:phase.layers.map(l=>l.id==='sun'?{...l,locked:true}:l)}
  assert.throws(()=>pace(locked,90,[],sample),/locked/)
  assert.throws(()=>pace(phase,180,[],sample,{timing:['sun']}),/composition/)
  assert.deepEqual(phase,read('phase'))
})

test('timing-only edits cover whole groups or individual members and keep private content out of replies',async()=>{
  const doc=createGroup(phase,'orbitals',['sun','core'],{name:'Private art'})
  const only={timing:['orbitals']}
  const info=await brief(doc,only)
  assert.deepEqual(info.document.keys,[0,90,180])
  assert.doesNotMatch(JSON.stringify(info),/core|sun|Private art|Phase Shift|ff541d|Aperture/)
  assert.deepEqual(previewView(doc,only).layers.map(l=>l.id),['sun','core','orbitals'])
  const patch={base:info.base,ops:[{op:'pace',markers:[[90,60]]}]}
  const next=await propose(doc,patch,only,sample)
  assert.equal(at(next,'sun').tracks.scale[1].frame,60)
  assert.equal(at(next,'orbit').tracks.rotation[1].frame,90)
  assert.deepEqual(next.layers.slice(1),doc.layers.slice(1))
  const child={timing:['sun']}
  assert.deepEqual(previewView(doc,child).layers.map(l=>l.id),['sun','orbitals'])
  await assert.rejects(propose(next,patch,only,sample),/Stale/)
  await assert.rejects(propose(doc,patch,child,sample),/Stale/)
  await assert.rejects(propose(doc,patch,undefined,sample),/Stale/)
  for(const ops of [[],[op,op],[{...op,frames:100}],[{...op,ids:['sun']}],[{op:'set',id:'sun',values:{x:2}}]]){
    await assert.rejects(propose(doc,{base:info.base,ops},only,sample))
  }
  for(const values of [{hidden:true},{locked:true}]){
    const changed={...doc,layers:doc.layers.map(l=>l.id==='sun'?{...l,...values}:l)}
    await assert.rejects(brief(changed,only),/visible/)
  }
  const dense=edit(doc,[{op:'key',id:'sun',frame:1,property:'scale',value:1.2}])
  assert.throws(()=>pace(dense,181,[[90,2]],sample,only),e=>e.message.includes('collide') && !e.message.includes('sun'))
})

test('CLI can resize the project or apply only a bound timing proposal',async()=>{
  const file='samples/form-in-motion.genesis.json'
  const run=(input,...args)=>spawnSync(process.execPath,['src/cli.js',...args],{input:JSON.stringify(input)})
  const direct=run(null,'pace',file,'120','48:30','96:65')
  assert.equal(direct.status,0,direct.stderr.toString())
  assert.deepEqual(JSON.parse(direct.stdout),pace(form,120,[[48,30],[96,65]],sample))
  const flags=['--timing',roots.join(',')]
  const info=JSON.parse(run(null,'brief',file,...flags).stdout)
  const patch={base:info.base,ops:[op]}
  assert.deepEqual(patch,JSON.parse(readFileSync('samples/syncopation.proposal.json')))
  const result=run(patch,'apply',file,'-',...flags)
  assert.deepEqual(JSON.parse(result.stdout),await propose(form,patch,{timing:roots},sample))
  for(const args of [['pace',file,'20','42:32'],['pace',file,'90','12:'],['apply',file,'-','--timing','form'],['brief',file,...flags,'--group','disc']]){
    const bad=run(patch,...args)
    assert.equal(bad.status,1)
    assert.equal(bad.stdout.length,0)
  }
})
