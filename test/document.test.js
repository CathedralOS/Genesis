import {test} from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { sampler } from '../src/motion.js'
import { svg } from '../src/render.js'
import { validate, edit, propose, brief, revision, atFrame } from '../src/document.js'

const file='samples/phase.genesis.json'
const doc=validate(JSON.parse(readFileSync(file)))
const sample=sampler(readFileSync('build/animation/genesis_motion.wasm'))
const color={op:'set',id:'sun',values:{fill:'#8899aa'}}
test('Omega WASI easing with high bytes, boundaries, repeats and hold',()=>{
  const segments=[]
  for(const length of [2,13,256,65535]) {
    for(let i=0;i<=length;i+=Math.max(1,Math.floor(length/50))){
      for(const mode of [0,1,2,3,4]) segments.push([i,0,length,mode])
    }
  }
  segments.push([1000,300,1800,0],[65535,1,65535,2],[1,30,60,1])
  const values=sample(segments)
  for(const [i,[frame,a,b,ease]] of segments.entries()){
    const t=Math.min(1,Math.max(0,(frame-a)/(b-a)))
    const ideal=[t,t*t*(3-2*t),Math.floor(t),t*t,t*(2-t)][ease]
    assert.ok(Math.abs(values[i]-ideal)<3/65535,JSON.stringify(segments[i]))
  }
})
test('track overrides its property, supports smooth and exact endpoint values',()=>{
  assert.equal(atFrame(doc,0,sample)[1].rotation,-73)
  assert.equal(atFrame(doc,90,sample)[1].rotation,32)
  assert.equal(atFrame(doc,180,sample)[1].rotation,-73)
  assert.throws(()=>svg(doc,181,sample),/Frame/)
  assert.throws(()=>svg(doc,1.5,sample),/Frame/)
})
test('failed batches are atomic and locks cannot be edited or deleted',()=>{
  const before=JSON.stringify(doc)
  assert.throws(()=>edit(doc,[color,{op:'remove',id:'mark'}]),/locked/)
  assert.equal(JSON.stringify(doc),before)
  assert.throws(()=>edit(doc,[{op:'set',id:'sun',values:{locked:true}}]),/unknown/)
  assert.throws(()=>edit(doc,[{op:'order',id:'mark',index:0}]),/locked/)
})
test('proposals are bound to canonical document content',async()=>{
  const info=await brief(doc)
  const patch={base:info.base,ops:[color]}
  const result=await propose(doc,patch)
  assert.equal(result.layers[0].fill,'#8899aa')
  assert.equal(await revision(Object.fromEntries(Object.entries(doc).reverse())),info.base)
  await assert.rejects(propose(result,patch),/Stale/)
})
test('add, reorder and remove round-trip without modifying a locked property',()=>{
  const layer={id:'added',type:'text',text:'hello',x:0,y:0,size:24,fill:'#ffffff'}
  const updated=edit(doc,[{op:'add',layer},{op:'order',id:'added',index:0}])
  assert.equal(updated.layers[0].id,'added')
  assert.deepEqual(edit(updated,[{op:'remove',id:'added'}]),doc)
  assert.throws(()=>edit(updated,[{op:'add',layer}]),/Duplicate/)
})
test('strict vocabulary and render bounds prevent foreign markup or unbounded repetition',()=>{
  for(const values of [
    {id:'another'},{copies:129},{fill:'url(https://example.com)'},{name:4},{opacity:null},
    {x:Infinity},{tracks:{x:[]}},{tracks:{x:[{frame:5,value:1},{frame:5,value:2}]}},
    JSON.parse('{"__proto__":{"href":"bad"}}')
  ]) assert.throws(()=>edit(doc,[{...color,values}]))
  const result=edit(doc,[{op:'set',id:'caption',values:{text:'</text><script>alert(1)</script> &'}}])
  assert.match(svg(result,0,sample),/&lt;script&gt;/)
  assert.doesNotMatch(svg(result,0,sample),/<script>/)
})
test('agent can pipe a reply to CLI and render the edited frame',async()=>{
  const run=(args,input)=>spawnSync(process.execPath,['src/cli.js',...args],{input,encoding:'utf8',timeout:5000})
  const {base}=JSON.parse(run(['brief',file]).stdout)
  const reply=JSON.stringify({base,ops:[color]})
  const next=run(['apply',file,'-'],reply)
  assert.equal(next.status,0,next.stderr)
  assert.match(run(['svg','-','13'],next.stdout).stdout,/#8899aa/)
  const stale=run(['apply',file,'-'],JSON.stringify({base:'invalid',ops:[color]}))
  assert.equal(stale.status,1)
  assert.equal(stale.stdout,'')
  assert.match(stale.stderr,/Stale/)
})

test('scoped handoff omits other layers and cannot be replayed as a broader request',async()=>{
  const info=await brief(doc,'sun')
  assert.deepEqual(info.document.layers.map(l=>l.id),['sun'])
  assert.ok(!JSON.stringify(info).includes('Motion and geometry'))
  const patch={base:info.base,ops:[color]}
  const edited=await propose(doc,patch,'sun')
  assert.equal(edited.layers[0].fill,'#8899aa')
  await assert.rejects(propose(doc,patch),/Stale/)
  await assert.rejects(propose(doc,patch,'orbit'),/Stale/)
  await assert.rejects(propose(doc,{...patch,ops:[color,{...color,id:'caption'}]},'sun'),/Only set/)
  await assert.rejects(propose(doc,{...patch,ops:[{op:'remove',id:'sun'}]},'sun'),/Only set/)
  await assert.rejects(brief(doc,'mark'),/unlocked/)
})

test('individual keys preserve siblings, implicit easing and outgoing curves',()=>{
  const key={op:'key',id:'sun',property:'x',frame:90,value:200}
  const next=edit(doc,[key,{...key,frame:0,value:10,ease:'ease-in'},{...key,value:100}])
  assert.deepEqual(next.layers[0].tracks.x,[{frame:0,value:10,ease:'ease-in'},{frame:90,value:100}])
  assert.deepEqual(next.layers[0].tracks.scale,doc.layers[0].tracks.scale)
  assert.ok(Math.abs(atFrame(next,45,sample)[0].x-32.5)<0.01)
  const eased=edit(next,[{...key,frame:0,value:10,ease:'ease-out'}])
  assert.ok(Math.abs(atFrame(eased,45,sample)[0].x-77.5)<0.01)
  const reset=edit(next,[{op:'unkey',id:'sun',frame:90,property:'x'},{op:'unkey',id:'sun',frame:0,property:'x'}])
  assert.deepEqual(reset,doc)
  assert.equal(atFrame(reset,45,sample)[0].x,doc.layers[0].x)
})

test('group retiming moves or copies keys together and never overwrites a destination',()=>{
  const move={op:'retime',id:'sun',from:90,to:45}
  const keyed=edit(doc,[{op:'key',id:'sun',frame:90,property:'x',value:800,ease:'hold'}])
  const before=JSON.stringify(keyed)
  const moved=edit(keyed,[move])
  assert.deepEqual(moved.layers[0].tracks.x,[{frame:45,value:800,ease:'hold'}])
  assert.deepEqual(moved.layers[0].tracks.scale.map(k=>k.frame),[0,45,180])
  const copied=edit(moved,[{...move,from:45,to:180,property:'x',copy:true}])
  assert.deepEqual(copied.layers[0].tracks.x.map(k=>k.frame),[45,180])
  assert.deepEqual(edit(copied,[{op:'unkey',id:'sun',frame:45}]).layers[0].tracks.x,[{frame:180,value:800,ease:'hold'}])
  for(const invalid of [
    {to:180},{to:0,copy:true},{to:-1},{to:90},{to:181},{to:0.5},{property:'y'},
    {property:'fill'},{copy:1},{from:1},{from:null},{id:'mark'},{op:'unknown'}
  ]) assert.throws(()=>edit(keyed,[color,{...move,...invalid}]))
  assert.equal(JSON.stringify(keyed),before)
  for(const invalid of [
    {op:'unkey',frame:1},{op:'unkey',frame:0,property:null},{op:'unkey',frame:90,copy:true},
    {op:'key',frame:90,property:'scale',value:-1},{op:'key',frame:180,property:'rotation',value:2,ease:'bogus'},
    {op:'key',frame:180,property:'__proto__',value:1},{op:'key',frame:180,value:2}
  ]) assert.throws(()=>edit(keyed,[{id:'sun',...invalid}]))
})
test('scoped motion proposals round trip through the CLI and stay on the selected layer',async()=>{
  const info=await brief(doc,'sun')
  const ops=[
    {op:'retime',id:'sun',from:90,to:45,copy:true},
    {op:'key',id:'sun',frame:45,property:'scale',value:1.1,ease:'ease-out'},
    {op:'unkey',id:'sun',frame:90,property:'scale'}
  ]
  const patch={base:info.base,ops}
  const result=await propose(doc,patch,'sun')
  const frames=result.layers[0].tracks.scale.map(k=>k.frame)
  assert.deepEqual(frames,[0,45,180])
  assert.equal(atFrame(result,45,sample)[0].scale,1.1)
  const run=spawnSync(process.execPath,['src/cli.js','apply',file,'-','sun'],{input:JSON.stringify(patch)})
  assert.equal(run.status,0,run.stderr.toString())
  assert.deepEqual(JSON.parse(run.stdout),result)
  for(const op of ops) await assert.rejects(propose(doc,{...patch,ops:[{...op,id:'orbit'}]},'sun'),/Only set/)
})

test('bundled pulse proposal matches the sample scope and changes only the solar disc',async()=>{
  const patch=JSON.parse(readFileSync('samples/pulse.proposal.json'))
  const next=await propose(doc,patch,'sun')
  assert.deepEqual(next.layers.slice(1),doc.layers.slice(1))
  assert.deepEqual([0,45,90,135,180].map(f=>atFrame(next,f,sample)[0].scale),[1,0.62,1,0.62,1])
  await assert.rejects(propose(doc,patch),/Stale/)
})
