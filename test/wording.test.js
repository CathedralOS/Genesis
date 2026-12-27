import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {brief,placeImage,propose,replaceText,validate} from '../src/document.js'
import {load,motion} from '../src/local.js'
import {previewView,cutFrames} from '../src/sheet.js'
import {svg} from '../src/render.js'
import {swatch} from './artwork.js'

const file='samples/open-studios.genesis.json',translation='samples/taller-abierto.proposal.json'
const doc=validate(load(file)),patch=load(translation)
const ids=['series','title','hours','date','venue']
const set=(id,text)=>({op:'set',id,values:{text}})

test('text-only scope binds the ID set and full revision, distinct from one layer or whole document',async()=>{
  const info=await brief(doc,ids)
  assert.equal(info.base,patch.base)
  assert.equal((await brief(doc,ids.toReversed())).base,patch.base)
  assert.equal(info.document.layers.length,ids.length)
  assert.ok(info.document.layers.every(l=>Object.keys(l).join(',')==='id,text' && ids.includes(l.id)))
  const changed=await propose(doc,patch,ids.toReversed())
  assert.equal(changed.layers.at(-1).text,'TALLER\nABIERTO')
  const restore=replaceText(changed,doc.layers.filter(l=>ids.includes(l.id)).map(l=>set(l.id,l.text)),ids)
  assert.deepEqual(restore,doc)
  for(const scope of [undefined,'title',['title'],ids.slice(1),[...ids,'number']])
    await assert.rejects(propose(doc,patch,scope),/Stale/)
  await assert.rejects(propose({...doc,background:'#000000'},patch,ids),/Stale/)
  const single=await brief(doc,['title'])
  assert.notEqual(single.base,(await brief(doc,'title')).base)
  await assert.rejects(propose(doc,{base:single.base,ops:[patch.ops[0]]},'title'),/Stale/)
})

test('text changes cannot affect styling, timeline, line count or neighboring fields',async()=>{
  const before=JSON.stringify(doc)
  for(const op of [
    set('hours','Again\nAgain'),set('title','No break'),set('title','1\n2\n3'),
    set('title','A\r\nB'),set('title','a\n'+'x'.repeat(511)),set('venue',false),set('number','hello'),
    {op:'set',id:'title',values:{text:'OK\nOK',size:70}},
    {op:'set',id:'title',values:{text:'A\nB',tracks:{}}},
    {op:'set',id:'title',values:{text:'A\nB'},other:'x'},
    {op:'remove',id:'title'},{op:'shift',id:'title',by:2},
    {op:'key',id:'title',property:'x',value:20,frame:1},null
  ]){
    const ops=[set('hours','Open\nToday'),op]
    await assert.rejects(propose(doc,{base:patch.base,ops},ids))
    assert.equal(JSON.stringify(doc),before)
  }
  await assert.rejects(propose(doc,{base:patch.base,ops:[]},ids))
  assert.deepEqual(await propose(doc,{base:patch.base,ops:[set('hours','First\nNext')]},ids),
    replaceText(doc,[set('hours','First\nNext')],['hours']))
})

test('scoped text previews exclude other layer timing, art, hidden wording and names',async()=>{
  const template=placeImage(structuredClone(doc),swatch(200,20,20).toString('base64'))
  const [first]=template.layers
  first.span={first:5}
  template.layers.find(l=>l.id==='hours').hidden=true
  template.layers.find(l=>l.id==='date').locked=true
  validate(template)
  for(const group of [[],['hours'],['date'],['bloom'],['image1'],['venue','venue'],['title','unknown']]){
    await assert.rejects(brief(template,group))
    assert.throws(()=>previewView(template,group))
  }
  const scope=['title','venue']
  const info=JSON.stringify(await brief(template,scope))
  assert.doesNotMatch(info,/Open Studios|Free admission|Event title|image1|assets|VOL\. 04|Vermilion/)
  const view=previewView(template,scope)
  assert.equal(view.assets,undefined)
  assert.equal(view.title,undefined)
  assert.equal(view.background,'#888888')
  assert.deepEqual(cutFrames(view),[])
  const output=svg(view,24,motion())
  assert.match(output,/STUDIOS/)
  assert.doesNotMatch(output,/image\/png|Free admission|Event title|bloom|VOL\. 04/)
})

test('CLI exchanges text-only batches without printing partial or out-of-scope edits',async()=>{
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js',...args],{encoding:'utf8',timeout:6000})
  const result=run('brief',file,'--text',ids.join(','))
  assert.equal(result.status,0,result.stderr)
  assert.deepEqual(JSON.parse(result.stdout),await brief(doc,ids))
  const edited=run('apply',file,translation,'--text',ids.toReversed().join(','))
  assert.equal(edited.status,0,edited.stderr)
  assert.deepEqual(JSON.parse(edited.stdout),await propose(doc,patch,ids))
  for(const args of [
    ['brief',file,'--text'],['brief',file,'--text',''],['brief',file,'title','--text','title'],
    ['apply',file,translation,'--text','title'],['apply',file,translation,'--text','title,date,'],
    ['sheet',file,'--layer','title','--text','date']
  ]){
    const bad=run(...args)
    assert.equal(bad.status,1)
    assert.equal(bad.stdout,'')
  }
})

test('the largest text batch preserves keyframes and unchanged layers, and rejects one extra edit',()=>{
  const layers=Array.from({length:129},(_,i)=>({
    id:'layer'+i,type:'text',text:'Initial',x:12,y:45,size:26,fill:'#f8f8f8',
    ...i<128?{tracks:{x:Array.from({length:64},(_,frame)=>({frame,value:frame}))}}:{}
  }))
  const original=validate({...doc,layers})
  const scope=layers.map(l=>l.id)
  const ops=scope.map(id=>set(id,'New'))
  assert.throws(()=>replaceText(original,ops,scope),/128/)
  const result=replaceText(original,ops.slice(0,128),scope)
  for(const [i,l] of result.layers.entries()){
    assert.equal(l.text,i===128?'Initial':'New')
    assert.equal(l.tracks,layers[i].tracks)
  }
  assert.equal(result.layers.at(-1),layers.at(-1))
  assert.ok(original.layers.every(l=>l.text==='Initial'))
})
