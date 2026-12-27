import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {blank} from './artwork.js'
import {motion,load} from '../src/local.js'
import {captions,trackCues,trackOptions,parseCaptions,subtitle,convertTimes} from '../src/captions.js'
import {validate,brief,propose,pace} from '../src/document.js'
import {svg} from '../src/render.js'
import {resolveScope} from '../src/scope.js'

const sample=motion()
const base={...blank,width:1280,height:720,frames:241,fps:24}
const srt=readFileSync('samples/twilight.srt','utf8')
const parse=(text,fps=24)=>parseCaptions(text,fps,sample)
const cues=parse(srt)
const project=captions(base,cues)
const files=t=>{
  const dir=mkdtempSync(resolve('build/captions-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('Omega maps subtitle boundaries at every supported fps through the final exclusive frame',()=>{
  for(let fps=1;fps<=120;fps++){
    const frames=[...Array.from({length:fps+1},(_,n)=>n),65534,65535,65536]
    const times=convertTimes(frames,fps,1000,sample)
    assert.deepEqual(times,frames.map(f=>Math.round(f*1000/fps)))
    assert.deepEqual(convertTimes(times,1000,fps,sample),frames)
    const doc=captions({...base,frames:65536,fps},[{start:65535,end:65536,text:'Final'}]).doc
    assert.deepEqual(parse(subtitle(doc,'captions','vtt',sample),fps),[{start:65535,end:65536,text:'Final'}])
  }
  assert.deepEqual(convertTimes([0,125,375,625,875,999,1000],1000,4,sample),[0,1,2,3,4,4,4])
})

test('SRT, UTF-8 BOM, CRLF and WebVTT preserve lines, accented labels, gaps and shared cuts',()=>{
  const {doc,id}=project
  assert.deepEqual(parse('\uFEFF'+srt.replaceAll('\n','\r\n')),cues)
  assert.equal(subtitle(doc,id,'srt',sample),srt)
  assert.deepEqual(parse(subtitle(doc,id,'vtt',sample)),cues)
  assert.deepEqual(cues.map(c=>[c.start,c.end]),[[12,66],[72,144],[144,180],[192,234]])
  const times='00:01.000 --> 00:02.000'
  const value='WEBVTT\n\n'+times+'\nCrête &amp; 朝\n&lt;river&gt;'
  const entry=parse(value)
  assert.equal(entry[0].text,'Crête & 朝\n<river>')
  const special=captions(base,entry).doc
  assert.deepEqual(parse(subtitle(special,id,'vtt',sample)),entry)
  assert.throws(()=>subtitle(special,id,'srt',sample),/markup/)
  assert.match(svg(special,30,sample),/Crête &amp; 朝/)
  assert.match(svg(special,30,sample),/&lt;river&gt;/)
  for(const [frame,key] of [[11,null],[12,0],[65,0],[66,null],[143,1],[144,2],[179,2],[180,null],[233,3],[234,null]]){
    const drawing=svg(doc,frame,sample)
    const layers=Array.from(drawing.matchAll(/data-layer="([^"]+)"/g),m=>m[1])
    assert.deepEqual(layers,key===null?[]:[project.members[key]])
  }
})

test('unsupported subtitle syntax, timing conflicts and collapsed cues fail before document creation',()=>{
  const head='00:00:00,000 --> 00:00:01,000\n'
  for(const bad of ['', 'WEBVTT\n\n',head,head+'<b>Title</b>',head+'{\\i1}hi',head+'a'.repeat(513),
    head+'A\n'+head+'B',head+'A\n\n'+head+'B',head.replace('01,000','00,010')+'Short',
    head.replace('01,000','60,000')+'Time',head.replace('01,000','00,000')+'Zero',
    'WEBVTT\n\n00:00.000 --> 00:01.000 align:left\nTest',
    'WEBVTT\n\n00:00.000 --> 00:01.000\n&unknown;',head+'A\n\nbad line',
    (head+'Too many\n\n').repeat(256)]) assert.throws(()=>parse(bad),undefined,bad.slice(0,45))
  const original=structuredClone(base)
  for(const options of [{size:0},{size:NaN},{position:'side'},{fill:'bad'},{group:'absent'}]){
    assert.throws(()=>captions(base,cues,options))
  }
  assert.throws(()=>captions(base,[{start:0,end:65537,text:'Over'}],{extend:true}),/65536/)
  assert.deepEqual(base,original)
})

test('caption changes preserve existing styling, keys, coverage, IDs and original layer order',()=>{
  const first=project.doc.layers[0]
  const layer={...first,rotation:-12,span:{...first.span,fadeIn:4},tracks:{x:[{frame:21,value:300}]}}
  const doc=validate({...project.doc,layers:[layer,...project.doc.layers.slice(1)]})
  const original=structuredClone(doc)
  const entries=trackCues(doc,project.id)
  assert.deepEqual(captions(doc,entries,{group:project.id}).doc,doc)
  const next=captions(doc,[{...entries[0],text:'New',end:50},{start:50,end:70,text:'Now'},entries[2]],{group:project.id})
  assert.deepEqual(next.doc.layers[0],{...layer,text:'New',span:{...layer.span,last:49}})
  assert.equal(next.doc.layers[1],doc.layers[2])
  assert.deepEqual(trackCues(next.doc,project.id).map(c=>c.text),['New','Now','One by one.'])
  const twice=captions(next.doc,cues)
  assert.equal(twice.id,'captions-2')
  assert.equal(trackOptions(twice.doc).length,2)
  assert.equal(subtitle(twice.doc,twice.id,'srt',sample),srt)
  assert.throws(()=>captions(doc,[{...entries[0],end:13}],{group:project.id}),/fade/)
  assert.throws(()=>captions(doc,[{...entries[0],id:'foreign'}],{group:project.id}),/original/)
  assert.deepEqual(doc,original)
})

test('export respects visibility, locks, parent windows, current timeline edits and capacity limits',()=>{
  const {doc,id}=project
  for(const [n,changes] of [[0,{hidden:true}],[1,{locked:true}],[4,{hidden:true}],[4,{locked:true}],[4,{span:{first:25}}]]){
    const changed=structuredClone(doc)
    Object.assign(changed.layers[n],changes)
    assert.throws(()=>subtitle(validate(changed),id,'vtt',sample))
  }
  const retimed=pace(doc,482,[],sample)
  assert.deepEqual(parse(subtitle(retimed,id,'srt',sample)).map(c=>c.start),cues.map(c=>c.start*2))
  assert.throws(()=>captions(blank,cues),/Extend/)
  assert.equal(captions(blank,cues,{extend:true}).doc.frames,234)
  const many=Array.from({length:255},(_,i)=>({start:i,end:i+1,text:'Hello'}))
  const full=captions({...base,frames:255},many)
  assert.equal(full.doc.layers.length,256)
  assert.throws(()=>captions(full.doc,cues),/fit/)
  assert.throws(()=>captions(base,[...many,many[0]]),/255/)
})

test('CLI reproduces Twilight, accepts a text proposal and round trips both language tracks',async t=>{
  const cwd=files(t)
  const run=(args,input)=>spawnSync(process.execPath,args,{cwd,encoding:'utf8',input,maxBuffer:4*1024*1024})
  const cli=(...args)=>run([resolve('src/cli.js'),...args])
  for(const script of ['afterglow','twilight']){
    const result=run([resolve('samples/'+script+'.js')])
    assert.equal(result.status,0,result.stderr)
  }
  const read=name=>load(resolve(cwd,'build/'+name+'.json'))
  const doc=read('Twilight.genesis')
  const path='build/Twilight.genesis.json'
  const request=read('Twilight.brief'),reply=read('Twilight-ES.proposal')
  const ids=resolveScope(doc,{captions:project.id})
  assert.deepEqual(request,await brief(doc,ids))
  assert.doesNotMatch(JSON.stringify(request),/sunset|swift|span|stroke|gradient/i)
  const es=await propose(doc,reply,ids)
  assert.deepEqual(es,read('Twilight-ES.genesis'))
  const fail={...reply,ops:[{op:'set',id:ids[0],values:{text:'Move',span:{first:4}}}]}
  await assert.rejects(propose(doc,fail,ids))
  assert.deepEqual(JSON.parse(cli('brief',path,'--captions','captions').stdout),request)
  assert.deepEqual(JSON.parse(cli('apply',path,'build/Twilight-ES.proposal.json','--captions','captions').stdout),es)
  const stdin=run([resolve('src/cli.js'),'captions','build/Lake.genesis.json','-'],srt)
  assert.deepEqual(JSON.parse(stdin.stdout),doc)
  for(const name of ['Twilight','Twilight-ES']) for(const format of ['srt','vtt']){
    const out=cli('subtitles','build/'+name+'.genesis.json','captions',format)
    assert.equal(out.status,0,out.stderr)
    assert.equal(out.stdout,readFileSync(resolve(cwd,'build/'+name+'.'+format),'utf8'))
  }
  writeFileSync(resolve(cwd,'bad.srt'),Buffer.of(255))
  for(const args of [['captions',path,'bad.srt'],['captions','-','-'],['subtitles',path,'sky','srt'],
    ['subtitles',path,'captions','txt'],['brief',path,'--captions','sky'],['brief',path,'--captions','captions','--text','title']]){
    const result=cli(...args)
    assert.equal(result.status,1,result.stderr)
    assert.equal(result.stdout,'')
  }
})
