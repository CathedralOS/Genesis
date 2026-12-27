import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {load,motion} from '../src/local.js'
import {bursts} from './recording.js'
import {addGuides,phrases,setGuides,matchGuides} from '../src/guides.js'
import {placeAudio} from '../src/audio.js'
import {phraseMode} from '../src/motion.js'
import {timings} from '../src/pace.js'
import {extract} from '../src/transfer.js'
import {validate,brief,propose,pace} from '../src/document.js'

const sample=motion()
const form=load('samples/form-in-motion.genesis.json')
const guides=[{frame:30,label:'First word',share:true},{frame:72,label:'Private note'}]
const voiced=placeAudio(form,bursts([[125,145],[300,346]]).toString('base64'))
const project=setGuides(voiced,guides)
const scope={timing:form.layers.filter(l=>!l.locked).map(l=>l.id)}
const run=(input,...args)=>spawnSync(process.execPath,['src/cli.js',...args],{input:JSON.stringify(input),timeout:10000})

test('Omega requires three loud windows, rearms only after a quiet gap and resets between scans',()=>{
  const gate=peaks=>peaks.map((n,i)=>[n,500,5,phraseMode,i===0?1:0])
  const signal=gate([0,501,501,0,500,500,500,500,0,0,0,0,500,500,500,0,0,0,0,0,500,500,500])
  const times=[0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1]
  assert.deepEqual(sample(signal),times)
  assert.deepEqual(sample([...signal,...signal]),[...times,...times])
  const batch=gate(Array(52428).fill(65535))
  assert.equal(sample(batch).reduce((sum,n)=>sum+n),1)
})
test('detector uses both channels and absolute peak windows at arbitrary rates before gain or mute',()=>{
  for(const rate of [8000,11025,22050,44100,47999,48000]){
    const bytes=bursts([[10,12],[125,145,-32768],[200,240,200],[300,346,900]],{rate,channels:2})
    const doc=placeAudio(form,bytes.toString('base64'),{gain:0,muted:true})
    assert.deepEqual(phrases(doc,sample),[30,72])
    assert.deepEqual(phrases(doc,sample,{threshold:-40}),[30,72])
    assert.deepEqual(phrases(doc,sample,{threshold:-50}),[30,48,72])
    assert.deepEqual(phrases(doc,sample,{threshold:-10}),[30])
    assert.deepEqual(phrases(doc,sample,{gap:2000}),[30])
    assert.deepEqual(phrases(placeAudio(doc,undefined,{offset:4}),sample),[34,76])
    assert.deepEqual(phrases(placeAudio(doc,undefined,{offset:-48}),sample),[24])
    assert.deepEqual(phrases(placeAudio(doc,undefined,{offset:114}),sample),[])
  }
  for(const config of [{threshold:-61},{gap:55},{gap:0},{threshold:-4.5},{threshold:0}])
    assert.throws(()=>phrases(project,sample,config))
  assert.throws(()=>phrases(form,sample))
})
test('guides require ordered unique frames and plain labels, preserving approvals during a rescan',()=>{
  assert.deepEqual(addGuides(guides,[0,30,44,44,72]),[{frame:0,label:'Guide 0'},guides[0],{frame:44,label:'Guide 44'},guides[1]])
  for(const entry of [{frame:-1},{frame:144},{frame:3.5},{label:' '},{label:'x'.repeat(65)},{label:'a\nb'},{share:'yes'},{private:true}]){
    assert.throws(()=>validate({...form,guides:[{...guides[0],...entry}]}))
  }
  for(const list of [null,{},[null],guides.toReversed(),[guides[0],guides[0]]])
    assert.throws(()=>setGuides(form,list))
  assert.throws(()=>addGuides([],Array.from({length:129},(_,i)=>i)),/128/)
  assert.deepEqual(setGuides(project,[]),voiced)
  assert.equal(extract(project,'disc').guides,undefined)
  assert.throws(()=>pace(project,72,[],sample),/guide/)
})
test('only a timing brief includes opted-in guides, bound to the complete source and never editable by reply',async()=>{
  for(const only of [undefined,'disc',{layers:['disc']},{palette:['disc']},['form']]){
    const info=await brief(project,only)
    assert.doesNotMatch(JSON.stringify(info),/First word|Private note/)
    assert.equal(info.document.guides,undefined)
  }
  const info=await brief(project,scope)
  assert.deepEqual(info.document.guides,[{frame:30,label:'First word'}])
  assert.doesNotMatch(JSON.stringify(info),/Private note|RIFF|UklGR/)
  const markers=matchGuides(project,info.document.cuts)
  const patch={base:info.base,ops:[{op:'pace',markers}]}
  const next=await propose(project,patch,scope,sample)
  assert.deepEqual(timings(next).cuts,[30,72])
  assert.equal(next.guides,project.guides)
  assert.equal(next.audio,project.audio)
  await assert.rejects(propose(setGuides(project,[guides[0]]),patch,scope,sample),/Stale/)
  await assert.rejects(propose(project,{...patch,ops:[{op:'pace',markers,guides:[]}]},scope,sample))
  assert.throws(()=>matchGuides(project,[48]),/counts/)
  assert.deepEqual(matchGuides(setGuides(project,addGuides(guides,[0])),[48,96]),markers)
})
test('CLI suggests guides and aligns a composition or scoped selection without accepting malformed input',t=>{
  const dir=mkdtempSync('build/guides-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=dir+'/markers.json'
  writeFileSync(file,JSON.stringify(guides))
  function ok(d,...args){
    const result=run(d,...args)
    assert.equal(result.status,0,result.stderr.toString())
    return JSON.parse(result.stdout)
  }
  const detected=ok(voiced,'guides','-','--detect','--threshold','-32','--gap','350')
  assert.deepEqual(ok(detected,'guides','-'),addGuides([],[30,72]))
  assert.deepEqual(ok(detected,'guides','-','--set',file),project)
  assert.deepEqual(ok(project,'guides','-','--clear'),voiced)
  const result=ok(project,'align','-')
  assert.deepEqual(timings(result).cuts,[30,72])
  const scoped=ok(project,'align','-','--timing','lime')
  assert.deepEqual(scoped.layers.find(l=>l.id==='lime').span,{first:30,last:71})
  assert.deepEqual(scoped.layers.filter(l=>l.id!=='lime'),form.layers.filter(l=>l.id!=='lime'))
  for(const args of [['align','-','--timing','disc'],['guides','-','--detect','--gap','300','--gap','400'],
    ['guides','-','--set','-'],['guides','-','--detect','gap','100'],['guides','-','--detect','--threshold','-1']]){
    const result=run(project,...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
})
