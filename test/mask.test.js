import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {blank,swatch} from './artwork.js'
import {validate,edit,atFrame,createGroup,brief,propose,keyedProperties,pace,placeImage} from '../src/document.js'
import {maskValues,maskPath} from '../src/mask.js'
import {changeContour,keyContour} from '../web/mask.js'
import {previewView} from '../src/sheet.js'
import {outputView} from '../src/output.js'
import {extract,insert} from '../src/transfer.js'
import {motion} from '../src/local.js'
import {svg} from '../src/render.js'

const sample=motion()
const mask={points:[[-18,-18],[18,-18],[18,18],[-18,18]]}
const layer={id:'a',type:'path',x:32,y:32,points:[[0,0],[0,24],[25,20]],fill:'#ffeedd',closed:true,mask}
const doc=validate({...blank,layers:[layer]})
const set=values=>({op:'set',id:'a',values})
const key=(frame,value,property='mask:0')=>({op:'key',id:'a',property,frame,value})
const animated=edit(doc,[key(0,[-18,-18]),key(2,[12,0,-4,2,4,-2]),key(0,[1,2],'point:0'),key(2,[3,4],'point:0')])

test('mask validation rejects malformed outlines, keys, invalid winding options and excess points',()=>{
  for(const bad of [null,1,[],{invert:true},{...mask,invert:'yes'},{...mask,type:'ellipse'},{points:mask.points.slice(0,2)},
    {points:[[0,0],[1,1],[2,3,4]]},{points:[[0,0],[1,1],[16385,0]]},{points:Array(513).fill([1,2])}]){
    assert.throws(()=>edit(doc,[set({mask:bad})]))
  }
  for(const p of ['mask','mask:-1','mask:1.0','mask:04','mask:4','mask:512']) assert.throws(()=>edit(doc,[key(1,[1,2],p)]))
  assert.throws(()=>edit(doc,[set({mask:{}}),key(0,[4,3])]))
  assert.throws(()=>edit(animated,[set({mask:{points:mask.points.slice(1)}})]))
  assert.throws(()=>edit(animated,[set({mask:{}})]))
  assert.throws(()=>validate({...blank,layers:Array.from({length:16},(_,i)=>({...layer,id:'p'+i,mask:{points:Array(512).fill([0,0])}}))}),/8192/)
  assert.deepEqual(edit(animated,[set(maskValues(animated.layers[0]))]).layers[0].tracks,{'point:0':animated.layers[0].tracks['point:0']})
})

test('mask and path keys interpolate, retime and transfer independently in Omega',()=>{
  const pose=atFrame(animated,1,sample)[0]
  assert.deepEqual(pose.mask.points[0].map(Math.round),[-3,-9,-2,1,2,-1])
  assert.deepEqual(pose.points[0].map(Math.round),[2,3])
  assert.deepEqual(mask.points[0],[-18,-18])
  assert.deepEqual(keyedProperties(animated.layers[0],0),['point:0','mask:0'])
  const moved=edit(animated,[{op:'retime',id:'a',property:'mask:0',from:2,to:1}])
  assert.deepEqual(keyedProperties(moved.layers[0],1),['mask:0'])
  assert.deepEqual(keyedProperties(moved.layers[0],2),['point:0'])
  const slow=pace(animated,5,[],sample)
  assert.equal(slow.layers[0].tracks['mask:0'][1].frame,4)
  const next=insert({...blank,fps:60},extract(animated,'a'),'a',sample,{start:1}).doc
  assert.deepEqual(next.layers[0].tracks['mask:0'].map(k=>k.frame),[1,5])
  assert.deepEqual(next.layers[0].mask,mask)
})

test('mask pen round trip preserves independent artwork keys and moves handles with their anchors',()=>{
  const source=animated.layers[0]
  const path=maskPath(source)
  assert.deepEqual(path.tracks['point:0'],source.tracks['mask:0'])
  const state={...path,frame:2}
  const points=atFrame(animated,2,sample)[0].mask.points
  const draft=changeContour(keyContour(state,points),points,3,5)
  const next=edit(animated,[set(maskValues(source,draft))])
  assert.deepEqual(atFrame(next,2,sample)[0].mask.points[0],[15,5,-4,2,4,-2])
  assert.deepEqual(next.layers[0].tracks['point:0'],source.tracks['point:0'])
  assert.deepEqual(next.layers[0].points,source.points)
  assert.deepEqual(next.layers[0].tracks['mask:3'].map(k=>k.value),[[-15,23]])
})

test('mask-only briefs and previews depend on the authorized outline and its motion alone',async()=>{
  const scope={mask:'a'}
  const changed=edit(animated,[set({x:9,rotation:170,name:'Secret',fill:'#123456',points:[[2,5],[2,3],[6,2]]})])
  const other=placeImage({...changed,width:381,height:287,title:'Unshared'},swatch(4,7,200).toString('base64'))
  const {base,document,exampleReply}=await brief(animated,scope)
  assert.deepEqual(document.layers,[{id:'a',mask,tracks:{'mask:0':animated.layers[0].tracks['mask:0']}}])
  assert.deepEqual((await brief(other,scope)).document,document)
  assert.deepEqual(previewView(other,scope),previewView(animated,scope))
  const board=svg(previewView(other,scope),1,sample)
  assert.doesNotMatch(board,/Secret|Unshared|#123456|png;base64|point:0/)
  await assert.rejects(propose(other,exampleReply,scope),/Stale/)
  await assert.rejects(propose(animated,exampleReply,'a'),/Stale/)
  const next=await propose(animated,exampleReply,scope)
  assert.equal(next.layers[0].mask.invert,true)
  const apply=op=>propose(animated,{base,ops:[key(1,[4,5]),op]},scope)
  for(const bad of [set({fill:'#111111'}),set({mask:{}}),set({mask,x:2}),set({tracks:{}}),key(1,[4,5],'point:0'),
    {op:'retime',id:'a',from:0,to:1},{op:'unkey',id:'a',frame:2},{op:'remove',id:'a'},
    {op:'shift',id:'a',by:2},{...key(1,[1,2]),id:'other'}]) await assert.rejects(apply(bad))
  const accepted=await apply({op:'unkey',id:'a',property:'mask:0',frame:2})
  assert.deepEqual(accepted.layers[0].tracks['mask:0'].map(k=>k.frame),[0,1])
  assert.equal(animated.layers[0].tracks['mask:0'][1].frame,2)
  for(const blocked of [{locked:true},{hidden:true},{mask:undefined}]){
    const denied={...doc,layers:[{...layer,...blocked}]}
    await assert.rejects(brief(denied,scope))
  }
})

test('group and member masks compose without exposing siblings or widening group motion scope',async()=>{
  const second={...layer,id:'b',x:44,mask:undefined}
  delete second.mask
  const group=createGroup({...doc,layers:[layer,second]},'g',['a','b'])
  const masked=edit(group,[{...set({mask}),id:'g'},{...key(0,[1,2]),id:'g'}])
  for(const view of [outputView(masked,{isolate:'a'}),previewView(masked,'a')]){
    const frame=svg(view,1,sample)
    assert.match(frame,/clip-path="url\(#mask-g\)"/)
    assert.match(frame,/clip-path="url\(#mask-a\)"/)
    assert.doesNotMatch(frame,/data-layer="b"/)
  }
  const only={group:'g'},{base}=await brief(masked,only)
  for(const op of [key(1,[5,6]),set({tracks:{}}),set({mask}),{op:'unkey',frame:0}])
    await assert.rejects(propose(masked,{base,ops:[{...op,id:'g'}]},only))
  const selected={mask:'g'}
  const info=await brief(masked,selected)
  assert.deepEqual(info.document.layers.map(l=>l.id),['g'])
  assert.equal((await propose(masked,info.exampleReply,selected)).layers[2].mask.invert,true)
  const hidden=edit(masked,[{...set({hidden:true}),id:'g'}])
  await assert.rejects(brief(hidden,{mask:'a'}))
})

test('CLI mask scope generates an outline-only proposal and rejects conflicting scopes',()=>{
  const cli=(name,...args)=>spawnSync(process.execPath,['src/cli.js',name,...args],{input:JSON.stringify(doc),encoding:'utf8'})
  const reply=cli('brief','-','--mask','a')
  assert.equal(reply.status,0,reply.stderr)
  const {exampleReply}=JSON.parse(reply.stdout)
  const invalid=cli('brief','-','--mask','a','--group','a')
  assert.equal(invalid.status,1)
  assert.equal(invalid.stdout,'')
  assert.deepEqual(exampleReply.ops,[set({mask:{...mask,invert:true}})])
})

test('Vesper applies the Lancet proposal through the CLI and keeps both loops seamless',async t=>{
  const {mkdtempSync,readFileSync,rmSync}=await import('node:fs')
  const {resolve}=await import('node:path')
  const cwd=mkdtempSync(resolve('build/vesper-'))
  t.after(()=>rmSync(cwd,{force:true,recursive:true}))
  const script=spawnSync(process.execPath,[resolve('samples/vesper.js')],{cwd})
  assert.equal(script.status,0,script.stderr.toString())
  const read=name=>JSON.parse(readFileSync(resolve(cwd,'build',name+'.json')))
  const original=validate(read('Vesper.genesis'))
  const changed=validate(read('Lancet.genesis'))
  assert.equal(original.layers.at(-1).members.length,76)
  const run=spawnSync(process.execPath,[resolve('src/cli.js'),'apply','build/Vesper.genesis.json',
    'build/Lancet.proposal.json','--mask','gate'],{cwd})
  assert.equal(run.status,0,run.stderr.toString())
  assert.deepEqual(JSON.parse(run.stdout),changed)
  assert.deepEqual(original.layers.slice(0,-1),changed.layers.slice(0,-1))
  assert.notEqual(svg(original,18,sample),svg(changed,18,sample))
  for(const scene of [original,changed]) assert.equal(svg(scene,0,sample),svg(scene,96,sample))
})
