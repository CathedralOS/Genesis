import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {brief,propose,validate,placeImage} from '../src/document.js'
import {previewView,cutFrames} from '../src/sheet.js'
import {load,motion} from '../src/local.js'
import {svg} from '../src/render.js'
import {matchesLayer} from '../web/layer-search.js'
import {swatch} from './artwork.js'

const phase='samples/phase.genesis.json',pelagia='samples/pelagia.genesis.json'
const doc=validate(load(phase)),jelly=validate(load(pelagia))
const eclipse=load('samples/eclipse.proposal.json'),lagoon=load('samples/lagoon.proposal.json')
const scope={layers:['orbit','sun']},palette={palette:['rim','bell','mantle']}
const set=(id,values)=>({op:'set',id,values})

test('find by ID, name, type, wording, status or paint with no regex interpretation',()=>{
  const find=(query,filter)=>doc.layers.filter(l=>matchesLayer(l,query,filter)).map(l=>l.id)
  assert.deepEqual(find('  SOLAR   ff54 ','animated'),['sun'])
  assert.deepEqual(find('SUN'),['sun'])
  assert.deepEqual(find('reg','locked'),['mark'])
  assert.deepEqual(find(' #FF541D ','editable'),['sun'])
  assert.deepEqual(find('motion geom','text'),['caption'])
  assert.deepEqual(find('mot.*'),[])
  assert.deepEqual(find('rectangle','still'),['rule'])
  assert.deepEqual(find('','hidden'),[])
  assert.equal(jelly.layers.filter(l=>matchesLayer(l,'FILAMENT','path')).length,15)
})

test('chosen layer scope binds an exact set in stacking order and applies the batch atomically',async()=>{
  const info=await brief(doc,scope)
  assert.equal(info.base,eclipse.base)
  assert.deepEqual(info.document.layers.map(l=>l.id),['sun','orbit'])
  assert.deepEqual(info,await brief(doc,{layers:['sun','orbit']}))
  const result=await propose(doc,eclipse,scope)
  assert.equal(result.layers[0].fill,'#3352ed')
  assert.equal(result.layers[1].tracks.rotation[1].value,128)
  assert.deepEqual(result.layers.slice(2),doc.layers.slice(2))
  for(const invalid of [undefined,'sun',{layers:['sun']},{layers:['orbit','sun','core']},{palette:scope.layers}]){
    await assert.rejects(propose(doc,eclipse,invalid),/Stale/)
  }
  for(const ops of [[set('core',{fill:'#123abc'})],[{op:'remove',id:'sun'}],[{op:'order',id:'sun',index:0}],
    [{op:'add',layer:doc.layers[0]}],[set('sun',{hidden:true})]]){
    await assert.rejects(propose(doc,{base:info.base,ops:[...eclipse.ops,...ops]},scope))
  }
  assert.deepEqual(doc,load(phase))
  for(const choices of [[],['sun','sun'],['mark'],['orbit','missing'],['core','mark']]){
    for(const mode of ['layers','palette']){
      await assert.rejects(brief(doc,{[mode]:choices}))
      assert.throws(()=>previewView(doc,{[mode]:choices}))
    }
  }
  await assert.rejects(brief(doc,{...scope,palette:['sun']}))
  assert.notEqual((await brief(doc,'sun')).base,(await brief(doc,{layers:['sun']})).base)
  assert.notEqual((await brief(doc,['phase'])).base,(await brief(doc,{layers:['phase']})).base)
})

test('selected artwork strips unrelated assets, metadata, private cuts and hidden layers',async()=>{
  const red=placeImage(doc,swatch(190,10,30).toString('base64'))
  const template=placeImage(red,swatch(10,190,30).toString('base64'))
  template.layers.find(l=>l.id==='core').span={first:5,last:45}
  template.layers.find(l=>l.id==='series').hidden=true
  const ids={layers:['sun','image1']}
  const info=await brief(template,ids)
  assert.deepEqual(Object.keys(info.document.imageDimensions),['img1'])
  assert.doesNotMatch(JSON.stringify(info),/Phase Shift|base64|img2|Aperture|Orbital field/)
  const view=previewView(template,ids)
  assert.equal(view.background,'#888888')
  assert.deepEqual(view.assets,{img1:template.assets.img1})
  assert.deepEqual(cutFrames(view),[])
  assert.ok(!svg(view,10,motion()).includes(template.assets.img2))
  await assert.rejects(brief(template,{layers:['sun','series']}))
  await assert.rejects(brief(template,{palette:['image1']}))
})

test('palette briefs and swatches stay independent of geometry, titles, wording and motion',async()=>{
  const choice={palette:['sun','phase','orbit']}
  const other=structuredClone(doc)
  Object.assign(other,{title:'SECRET',width:500,frames:500,fps:18})
  Object.assign(other.layers[0],{name:'SECRET',x:12,span:{first:3}})
  other.layers.find(l=>l.id==='phase').text='SECRET'
  validate(other)
  const info=await brief(doc,choice)
  assert.deepEqual(info.document.layers,[{id:'sun',fill:'#ff541d'},{id:'orbit',stroke:'#1c1c1a'},{id:'phase',fill:'#1c1c1a'}])
  const changed=await brief(other,choice)
  assert.notEqual(changed.base,info.base)
  assert.deepEqual(changed.document,info.document)
  assert.doesNotMatch(JSON.stringify(changed),/SECRET/)
  assert.deepEqual(previewView(doc,choice),previewView(other,choice))
  assert.equal(previewView(doc,choice).frames,1)
  const first=set('sun',{fill:'#3352ed'})
  for(const op of [set('orbit',{fill:'#3352ed'}),set('sun',{stroke:'#3352ed'}),set('orbit',{stroke:'none'}),
    set('phase',{text:'replaced'}),set('core',{fill:'#3352ed'}),set('sun',{opacity:0.3}),
    {op:'key',id:'sun',property:'x',frame:0,value:0},{...first,extra:true}]){
    await assert.rejects(propose(doc,{base:info.base,ops:[op]},choice))
  }
  await assert.rejects(propose(doc,{base:info.base,ops:[first,first]},choice))
  await assert.rejects(propose(other,{base:info.base,ops:[first]},choice),/Stale/)
})

test('Lagoon adjusts five colors without changing any other authored data',async()=>{
  const info=await brief(jelly,palette)
  assert.equal(info.base,lagoon.base)
  assert.ok(JSON.stringify(info,null,2).length<1500)
  const result=await propose(jelly,lagoon,palette)
  const expected=structuredClone(jelly)
  for(const {id,values} of lagoon.ops) Object.assign(expected.layers.find(l=>l.id===id),values)
  assert.deepEqual(result,expected)
  await assert.rejects(propose(jelly,lagoon,{layers:palette.palette}),/Stale/)
  assert.notDeepEqual(previewView(jelly,palette),previewView(result,palette))
})

test('CLI round trips layers and palettes and rejects mixed scopes without output',async()=>{
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js',...args],{encoding:'utf8',timeout:8000})
  for(const [file,proposal,target] of [[phase,'samples/eclipse.proposal.json',scope],[pelagia,'samples/lagoon.proposal.json',palette]]){
    const [[flag,ids]]=Object.entries(target)
    const result=run('brief',file,'--'+flag,ids.join(','))
    assert.equal(result.status,0,result.stderr)
    assert.deepEqual(JSON.parse(result.stdout),await brief(load(file),target))
    const output=run('apply',file,proposal,'--'+flag,ids.toReversed().join(','))
    assert.equal(output.status,0,output.stderr)
    assert.deepEqual(JSON.parse(output.stdout),await propose(load(file),load(proposal),target))
  }
  for(const args of [['sheet',phase,'--layers','sun','--layers','orbit'],['brief',phase,'--layers'],['brief',phase,'--palette','sun,'],
    ['sheet',phase,'--palette','sun','--layers','phase'],['sheet',phase,'--layers','sun','--text','edition'],
    ['apply',phase,'samples/eclipse.proposal.json','--palette','sun,orbit']]){
    const result=run(...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
  }
})
