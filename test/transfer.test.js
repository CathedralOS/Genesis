import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {blank,swatch} from './artwork.js'
import {choices,extract,insert} from '../src/transfer.js'
import {createGroup,validate,brief,edit,atFrame,placeImage} from '../src/document.js'
import {motion} from '../src/local.js'
import {rateMode} from '../src/motion.js'
import {svg} from '../src/render.js'
const sample=motion()
const phase=JSON.parse(readFileSync('samples/phase.genesis.json'))
const rotor=createGroup(phase,'rotor',['sun','core'],{pivot:[833,438],name:'Rotor'})
const fill='#aacc00'
const text={type:'text',id:'type',text:'One\nTwo',x:10,y:15,size:20,fill,entrance:{duration:8,stagger:4,rise:12}}
const path={type:'path',id:'stem',x:10,y:10,points:[[0,0],[5,5]],fill:'none',stroke:fill,strokeWidth:3,
  span:{first:4,last:20,fadeIn:4,fadeOut:8},draw:8,tracks:{'point:0':[{frame:0,value:[0,0]},{frame:16,value:[8,8]}]}}
const clip=createGroup({...blank,fps:24,frames:25,layers:[path,text]},'part',['type','stem'],{pivot:[32,32]})
const movie=edit(clip,[{op:'set',id:'part',values:{tracks:{x:[{frame:0,value:32},{frame:24,value:44}]}}}])

test('Omega rate conversion rounds absolute times and handles ties, boundaries and mixed batches',()=>{
  const cases=[]
  for(const source of [1,2,23,24,30,50,60,120]) for(const target of [1,15,24,25,30,48,60,120]){
    for(const n of [0,1,2,17,23,42,256,1000,32767,65534,65535]) cases.push([n,source,target,rateMode])
  }
  assert.deepEqual(sample([...cases,[0,0,1,0],[1,0,1,0],[1,0,1,rateMode]]),
    [...cases.map(([n,s,t])=>Math.min(65535,Math.round(n*t/s))),0,1,0])
})

test('selecting artwork keeps its paint order and only its own assets, including shared pixels',()=>{
  const withImage=(d,r)=>placeImage(d,swatch(r,40,80).toString('base64'))
  const src=createGroup(withImage(withImage(withImage(blank,1),2),1),'pair',['image3','image1'])
  const extracted=extract(src,'pair')
  assert.deepEqual(choices(src).map(l=>l.id),['pair','image2'])
  assert.deepEqual(extracted.layers.map(l=>l.id),['image1','image3','pair'])
  assert.deepEqual(extracted.assets,{img1:src.assets.img1})
  const dest=withImage(blank,99)
  const first=insert(dest,src,'pair',sample)
  assert.deepEqual(first.doc.assets,{...dest.assets,img2:src.assets.img1})
  assert.deepEqual(first.doc.layers.at(-1).members,['image3','image1_2'])
  const second=insert(first.doc,src,'pair',sample)
  assert.equal(second.id,'pair_2')
  assert.deepEqual(second.doc.assets,first.doc.assets)
  assert.deepEqual(second.doc.layers.at(-1).members,['image3_2','image1_3'])
  assert.ok(second.doc.layers.slice(1).every(l=>l.type!=='image' || l.asset==='img2'))
  assert.equal(dest.layers.length,1)
  assert.throws(()=>extract(src,'image3'),/ungrouped/)
  assert.throws(()=>extract(edit(src,[{op:'set',id:'image1',values:{hidden:true}}]),'pair'),/Unhide/)
})

test('offsets, extents, fades, text rows, path reveals and keys all convert on one clock',async()=>{
  const dest={...blank,frames:60,layers:[{...text,id:'type',text:'destination'}]}
  const before=structuredClone(movie)
  const {doc,id,last}=insert(dest,movie,'part',sample,{start:5,x:20,y:40,scale:.5})
  assert.equal(id,'part')
  assert.equal(last,35)
  assert.equal(doc.frames,60)
  assert.deepEqual(doc.layers[0],dest.layers[0])
  const [,line,caption,control]=doc.layers
  assert.deepEqual(line.span,{first:10,last:30,fadeIn:5,fadeOut:10})
  assert.equal(line.draw,10)
  assert.equal(line.tracks['point:0'][1].frame,25)
  assert.deepEqual(caption.entrance,{duration:10,stagger:5,rise:12})
  assert.deepEqual(control.members,['type_2','stem'])
  assert.deepEqual(control.span,{first:5,last:35})
  assert.deepEqual(control.tracks.x,[{frame:5,value:20},{frame:35,value:26}])
  assert.equal(control.y,40)
  for(const n of [0,4,8,12,16,20,24]){
    const [source]=atFrame(movie,n,sample)
    const [,target]=atFrame(doc,n*1.25+5,sample)
    assert.deepEqual(source.points,target.points)
    assert.equal(source.drawProgress,target.drawProgress)
    assert.equal(source.effectiveOpacity,target.effectiveOpacity)
    assert.equal(target.world.x,(source.world.x-32)*.5+20)
  }
  for(const n of [4,36]) assert.doesNotMatch(svg(doc,n,sample),/data-layer="type_2"/)
  assert.doesNotMatch(JSON.stringify(await brief(doc,{group:id})),/destination|stem|type_2/)
  assert.deepEqual(movie,before)
})

test('multiple insertions are independent, handle IDs at the limit and reserve free names',()=>{
  const long='x'.repeat(64)
  const layer=id=>({...text,entrance:{duration:1},id})
  const source=createGroup({...blank,layers:['cat','cat_2',long].map(layer)},'piece',['cat','cat_2',long])
  const result=insert({...blank,layers:['cat',long].map(layer)},source,'piece',sample).doc
  assert.deepEqual(result.layers.at(-1).members,['cat_3','cat_2','x'.repeat(62)+'_2'])
  const doubled=insert(result,result,'piece',sample).doc
  const changed=edit(doubled,[{op:'set',id:'piece_2',values:{rotation:23}}])
  assert.deepEqual(changed.layers.slice(0,result.layers.length),result.layers)
  assert.equal(changed.layers.at(-1).rotation,23)
})

test('lossy conversion fails atomically and keep frames preserves keys even across large rate changes',()=>{
  const slow={...blank,fps:1}
  assert.throws(()=>insert(slow,movie,'part',sample),/Keep frames/)
  const keys=edit(phase,[{op:'key',id:'sun',frame:1,property:'scale',value:.9}])
  assert.throws(()=>insert(slow,keys,'sun',sample),/keys coincide/)
  const {doc}=insert(slow,keys,'sun',sample,{keepFrames:true})
  assert.equal(doc.frames,181)
  assert.equal(doc.fps,1)
  assert.deepEqual(doc.layers[0],keys.layers[0])
  assert.throws(()=>insert(slow,movie,'part',sample,{start:65535}),/65535/)
  assert.throws(()=>insert(phase,{...slow,frames:65536,layers:[phase.layers[2]]},'core',sample),/65536/)
  assert.throws(()=>insert(blank,movie,'part',sample,{scale:11}),/scale/)
  assert.throws(()=>insert(blank,movie,'part',sample,{start:1.5}),/start/)
  assert.throws(()=>insert({...blank,layers:Array(254).fill(text)},movie,'part',sample),/256/)
  assert.deepEqual(slow.layers,[])
})

test('CLI extracts and inserts artwork, supports stdin once, and rejects invalid options with empty stdout',()=>{
  const run=(input,...args)=>spawnSync(process.execPath,['src/cli.js',...args],{input:JSON.stringify(input)})
  const copy=run(rotor,'extract','-','rotor')
  assert.deepEqual(JSON.parse(copy.stdout),extract(rotor,'rotor'))
  const file='samples/phase.genesis.json'
  const res=run(movie,'insert',file,'-','part','--start','2','--scale','0.7','--x=-10','--y','123')
  assert.equal(res.status,0,res.stderr.toString())
  assert.deepEqual(validate(JSON.parse(res.stdout)),insert(phase,movie,'part',sample,{start:2,scale:.7,x:-10,y:123}).doc)
  for(const args of [['extract','-','sun'],['insert','-','-','part'],['insert',file,'-','part','--scale','2','--scale','3'],['insert',file,'-','part','--start','-1']]){
    const bad=run(movie,...args)
    assert.equal(bad.status,1)
    assert.equal(bad.stdout.length,0)
  }
})

test('Stillwater rebuilds with four independent controllers, closed loops and a scoped palette variation',async t=>{
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {resolve}=await import('node:path')
  const {tmpdir}=await import('node:os')
  const {propose}=await import('../src/document.js')
  const cwd=mkdtempSync(resolve(tmpdir(),'genesis-pond-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const script=spawnSync(process.execPath,[resolve('samples/pond.js')],{cwd,timeout:15000})
  assert.equal(script.status,0,script.stderr.toString())
  const read=name=>JSON.parse(readFileSync(resolve(cwd,'build',name+'.json')))
  const pond=validate(read('Stillwater.genesis'))
  const koi=validate(read('Koi.genesis'))
  assert.equal(koi.fps,24)
  assert.equal(pond.fps,30)
  assert.deepEqual(pond.layers.filter(l=>l.type==='group').map(l=>l.id),['koi','koi_2','koi_3','koi_4'])
  for(const doc of [koi,pond,read('Marigold.genesis')]) assert.ok(svg(doc,0,sample)===svg(doc,doc.frames-1,sample))
  const patch=read('Marigold.proposal')
  const next=await propose(pond,patch,{palette:patch.ops.map(op=>op.id)})
  assert.deepEqual({...next,title:'Marigold'},read('Marigold.genesis'))
  assert.deepEqual(extract(next,'koi'),extract(pond,'koi'))
  assert.ok(svg(next,30,sample)!==svg(pond,30,sample))
})
