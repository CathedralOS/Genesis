import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {atFrame,brief,edit,keyedProperties,propose,validate} from '../src/document.js'
import {motion,load} from '../src/local.js'
import {svg} from '../src/render.js'
import {centered,freezePoints,keyPoint,movePoint,pose,removeKey} from '../web/point-keys.js'
import {blank} from './artwork.js'

const sample=motion()
const id='ink',property='point:1'
const points=[[0,0],[10,0],[24,24]]
const layer={id,type:'path',fill:'none',stroke:'#000000',strokeWidth:3,x:0,y:0,points}
const doc=validate({...blank,frames:25,layers:[layer]})
const key=(frame,value,ease='linear')=>({op:'key',id,property,frame,value,ease})
const set=values=>({op:'set',id,values})
const a=[20,0],b=[40,40,-12,-8,6,10]
const anim=edit(doc,[key(2,a),key(10,b)])
const view=(d,i)=>atFrame(d,i,sample)[0]

test('point tracks sample corners, curve handles and transforms with the Omega clock',()=>{
  const before=structuredClone(anim)
  for(const i of [0,1,2]) assert.deepEqual(view(anim,i).points[1],a)
  for(const i of [10,11,24]) assert.deepEqual(view(anim,i).points[1],b)
  const d=edit(anim,[set({draw:12}),{...key(2,4),property:'x'},{...key(10,12),property:'x'}])
  const mid=view(d,6)
  assert.ok(Math.abs(mid.drawProgress-0.5)<0.0001)
  assert.ok(Math.abs(mid.x-8)<0.001)
  for(const [i,n] of [30,20,-6,-4,3,5].entries()) assert.ok(Math.abs(mid.points[1][i]-n)<0.001)
  assert.deepEqual(view(edit(anim,[key(2,a,'hold')]),9).points[1],a)
  assert.deepEqual(view(edit(anim,[key(2,b),key(10,a)]),10).points[1],a)
  assert.deepEqual(anim,before)
  assert.deepEqual(doc.layers[0].points[1],[10,0])
  const value=[3,7]
  const updated=edit(anim,[key(3,value)])
  value[0]=888
  assert.deepEqual(view(updated,3).points[1],[3,7])
})

test('point keys reject malformed names, invalid coordinates, incompatible layers and accidental renumbering',()=>{
  for(const name of ['point:-1','point:01','point:3','point:1.0','point:5000','point:','point:1\n',false]){
    assert.throws(()=>edit(doc,[{...key(0,b),property:name}]))
    assert.throws(()=>edit(doc,[set({tracks:{[name]:[{frame:0,value:b}]}})]))
  }
  for(const value of [2,null,[1,2,3],[1,2,3,4,5,'6'],[0,Infinity],[0,16385]]){
    assert.throws(()=>edit(doc,[key(1,value)]))
  }
  assert.throws(()=>edit(doc,[{...key(1,b),property:'opacity'}]))
  const rect={...doc,layers:[{id,type:'rect',x:0,y:0,width:3,height:3,fill:'#000000'}]}
  assert.throws(()=>edit(rect,[key(0,b)]))
  assert.throws(()=>edit(anim,[set({points:points.slice(0,2)})]),/anchor count/)
  assert.throws(()=>edit(anim,[{op:'point',id,index:1,value:b}]),/Use key/)
  assert.deepEqual(edit(anim,[set({tracks:{},points:points.slice(0,2)})]).layers[0].points,points.slice(0,2))
})

test('retime groups, copy, unkey and layer shifts handle point tracks atomically',()=>{
  const initial=edit(anim,[set({span:{first:2,last:12}}),{...key(2,7),property:'x'}])
  const retime={op:'retime',id,from:2,to:10}
  assert.throws(()=>edit(initial,[retime]),/already has a key/)
  assert.deepEqual(keyedProperties(initial.layers[0],2),['x',property])
  const copy=edit(initial,[{...retime,to:4,property,copy:true}])
  assert.deepEqual(keyedProperties(copy.layers[0],4),[property])
  const result=edit(copy,[{...retime,to:6},{op:'shift',id,by:3}])
  assert.deepEqual(keyedProperties(result.layers[0],9),['x',property])
  assert.deepEqual(view(result,13).points[1],b)
  const cleared=edit(anim,[2,10].map(frame=>({op:'unkey',id,property,frame})))
  assert.deepEqual(cleared,doc)
})

test('pen drafts keep the base, preserve tangents when centered and freeze only point tracks',()=>{
  const start={points,tracks:{},frame:0,index:1}
  const first=keyPoint(start,points[1],'ease-in')
  const end=movePoint({...first,frame:10},b)
  const updated=movePoint({...end,frame:0},a)
  const draft=centered(layer,points,updated.tracks)
  assert.deepEqual(draft.tracks[property][1].value,[28,28,...b.slice(2)])
  assert.deepEqual(draft.points[1],[-2,-12])
  assert.equal(draft.tracks[property][0].ease,'ease-in')
  const mixed={...updated,tracks:{...updated.tracks,x:[{frame:0,value:12}]}}
  const mid=pose(layer,mixed,25,5,sample)
  const frozen=freezePoints(mixed,mid.points)
  assert.deepEqual(Object.keys(frozen.tracks),['x'])
  assert.deepEqual(pose(layer,frozen,25,20,sample).points,mid.points)
  assert.deepEqual(removeKey({...removeKey({...updated,frame:10}),frame:0}),start)
})

test('Pelagia loops frame exactly, including after a scoped point proposal and a CLI round trip',async()=>{
  const file='samples/pelagia.genesis.json',proposal='samples/current.proposal.json'
  const original=validate(load(file)),patch=load(proposal)
  const scope='strand11'
  const info=await brief(original,scope)
  assert.equal(info.base,patch.base)
  assert.match(info.pointMotion,/point:2/)
  const updated=await propose(original,patch,scope)
  for(const d of [original,updated]) assert.ok(svg(d,0,sample)===svg(d,96,sample))
  assert.ok(svg(updated,24,sample)!==svg(original,24,sample))
  assert.deepEqual(updated.layers.slice(0,-1),original.layers.slice(0,-1))
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js',...args],{maxBuffer:4000000})
  const output=run('apply',file,proposal,scope)
  assert.equal(output.status,0,output.stderr.toString())
  assert.deepEqual(JSON.parse(output.stdout),updated)
})
