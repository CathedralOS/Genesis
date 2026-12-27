import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {atFrame,brief,edit,placeImage,propose,validate} from '../src/document.js'
import {load,motion} from '../src/local.js'
import {previewView} from '../src/sheet.js'
import {svg} from '../src/render.js'
import {swatch} from './artwork.js'

const sample=motion()
const file='samples/pelagia.genesis.json',proposal='samples/drift.proposal.json'
const jelly=validate(load(file)),drift=load(proposal)
const phase=validate(load('samples/phase.genesis.json'))
const ids=['sun','orbit']
const op={op:'layout',ids,dx:90,dy:-37,scale:0.75,pivot:[200,48]}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' differs from '+b)
function checkFrames(doc,next,transform){
  const {ids,dx,dy,scale,pivot:[x,y]}=transform
  for(let frame=0;frame<doc.frames;frame++){
    const original=atFrame(doc,frame,sample)
    const result=atFrame(next,frame,sample)
    for(const [i,before] of original.entries()){
      if(!ids.includes(before.id)) continue
      const after=result[i]
      close(after.x,x+(before.x-x)*scale+dx)
      close(after.y,y+(before.y-y)*scale+dy)
      close(after.scale,before.scale*scale)
      assert.equal(after.rotation,before.rotation)
      assert.equal(after.effectiveOpacity,before.effectiveOpacity)
      assert.deepEqual(after.points,before.points)
      assert.equal(after.drawProgress,before.drawProgress)
      assert.deepEqual(after.lines,before.lines)
    }
  }
}

test('Drift transforms a 39-layer animated illustration without resampling any of its 97 poses',async()=>{
  const [layout]=drift.ops
  assert.equal(layout.ids.length,39)
  const scope={layout:layout.ids.toReversed()}
  const next=await propose(jelly,drift,scope)
  checkFrames(jelly,next,layout)
  for(const [i,l] of jelly.layers.entries()){
    const result=next.layers[i]
    if(!layout.ids.includes(l.id)) assert.equal(result,l)
    else{
      assert.equal(result.points,l.points)
      assert.equal(result.tracks?.['point:0'],l.tracks?.['point:0'])
      for(const [key,keys] of Object.entries(l.tracks??{})){
        assert.deepEqual(result.tracks[key].map(k=>[k.frame,k.ease]),keys.map(k=>[k.frame,k.ease]))
      }
    }
  }
  assert.equal(svg(next,0,sample),svg(next,96,sample))
  assert.deepEqual(jelly,load(file))
})

test('offsets and scale preserve independent transform curves, fallback values, text and shared pixels',()=>{
  const doc=placeImage(structuredClone(phase),swatch(12,45,176).toString('base64'))
  const [sun]=doc.layers
  sun.tracks.x=[{frame:30,value:280,ease:'hold'},{frame:65,value:330}]
  sun.tracks.y=[{frame:15,value:26,ease:'ease-in'},{frame:99,value:84}]
  sun.span={first:32,last:125,fadeIn:10}
  doc.layers.find(l=>l.id==='phase').entrance={duration:12,rise:30}
  const layout={...op,ids:[...ids,'image1','phase']}
  const result=edit(validate(doc),[layout])
  checkFrames(doc,result,layout)
  assert.equal(result.assets,doc.assets)
  assert.equal(result.layers[0].x,200+(833-200)*0.75+90)
  assert.equal(result.layers[0].scale,0.75)
  const shifted=edit(doc,[{op:'layout',ids,dx:20}])
  assert.equal(shifted.layers[0].x,853)
  assert.equal(shifted.layers[0].tracks.x[0].value,300)
  assert.equal(shifted.layers[0].tracks.scale,sun.tracks.scale)
  assert.equal(shifted.layers[0].tracks.y,sun.tracks.y)
  assert.ok(!('scale' in shifted.layers[1]))
})

test('layout validates all members and keys, even offscreen and outside the visible range',()=>{
  const invalid=[{ids:[]},{ids:['orbit','orbit']},{ids:['orbit','mark']},{ids:['sun','missing']},{ids:'sun'},
    {dx:null},{dy:NaN},{dx:18000},{dy:-40000},{scale:0},{scale:11},{scale:0.01},{pivot:[12]},{pivot:[1,2,3]},
    {pivot:[34000,0]},{pivot:[null,1]},{angle:90}]
  for(const values of invalid) assert.throws(()=>edit(phase,[{...op,...values}]))
  const trimmed=structuredClone(phase)
  trimmed.layers[0].tracks.x=[{frame:180,value:16380}]
  trimmed.layers[0].span={last:10}
  assert.throws(()=>edit(trimmed,[{op:'layout',ids,dx:5}]))
  assert.deepEqual(phase,load('samples/phase.genesis.json'))
})

test('layout-only grants one shared transform and keeps the brief compact',async()=>{
  const scope={layout:ids}
  const info=await brief(phase,scope)
  assert.deepEqual(info.document.layers.map(l=>l.id),ids)
  assert.doesNotMatch(JSON.stringify(info.document),/tracks|Orbital field|#ff541d|caption|copies|points/)
  assert.equal(info.base,(await brief(phase,{layout:ids.toReversed()})).base)
  assert.notEqual(info.base,(await brief(phase,{layers:ids})).base)
  const patch={base:info.base,ops:[op]}
  assert.deepEqual(await propose(phase,patch,scope),edit(phase,[op]))
  for(const ops of [[op,op],[{...op,ids:['sun']}],[{...op,ids:['sun','phase']}],[{...op,ids:['sun','sun']}],
    [{op:'set',id:'sun',values:{x:5}}],[{op:'shift',id:'orbit',by:1}],[]]){
    await assert.rejects(propose(phase,{base:info.base,ops},scope))
  }
  for(const other of [undefined,'sun',{layers:ids},{layout:['orbit']}]) await assert.rejects(propose(phase,patch,other),/Stale/)
  await assert.rejects(brief(phase,{layout:['mark']}))
  for(const only of ['sun',{layers:['sun']}]){
    const {base}=await brief(phase,only)
    await assert.rejects(propose(phase,{base,ops:[op]},only))
    assert.equal((await propose(phase,{base,ops:[{op:'layout',ids:['sun'],dy:5}]},only)).layers[0].y,443)
  }
  const slide={layout:drift.ops[0].ids}
  const small=await brief(jelly,slide)
  assert.ok(JSON.stringify(small).length<10000)
  const pose=atFrame(jelly,0,sample)
  for(const l of small.document.layers) assert.equal(l.x,pose.find(item=>item.id===l.id).x)
  const drawing=svg(previewView(jelly,slide),20,sample)
  assert.doesNotMatch(drawing,/Pelagia|headline|light1|halo/)
  assert.match(drawing,/strand11/)
})

test('CLI applies the saved layout only to the exact authorized members',async()=>{
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js',...args],{maxBuffer:4000000,timeout:10000})
  const layout=drift.ops[0].ids
  const args=['--layout',layout.toReversed().join(',')]
  const summary=run('brief',file,...args)
  assert.deepEqual(JSON.parse(summary.stdout),await brief(jelly,{layout}))
  const output=run('apply',file,proposal,...args)
  assert.equal(output.status,0,output.stderr.toString())
  assert.deepEqual(JSON.parse(output.stdout),edit(jelly,drift.ops))
  for(const invalid of [['--layout','bell'],['--layers',args[1]],['--layout',args[1],'--layers','bell']]){
    const rejected=run('apply',file,proposal,...invalid)
    assert.equal(rejected.status,1)
    assert.equal(rejected.stdout.length,0)
  }
})
