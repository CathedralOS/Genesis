import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {blank} from './artwork.js'
import {recording,bursts} from './recording.js'
import {motion} from '../src/local.js'
import {audioSpan,placeAudio,selectedWave,renderWave,waveInfo} from '../src/audio.js'
import {brief,validate} from '../src/document.js'
import {mixBrief,applyMix} from '../src/mix.js'
import {phrases,passages} from '../src/guides.js'
import {soundtrack,waveform} from '../web/sound.js'
import {moviePlan} from '../src/movie.js'

const sample=motion(),doc={...blank,frames:50,fps:29}
const source=recording({rate:44100,channels:2,length:90000})
const wav=source.toString('base64'),trim={start:67233,end:78569}
const project=placeAudio(doc,wav,{trim,offset:8})

test('source cuts preserve every selected channel and exclude discarded samples at fractional frame rates',()=>{
  for(const [rate,channels] of [[8000,1],[11025,2],[44100,2],[47999,1]]){
    const full=recording({rate,channels,length:rate*3})
    const start=Math.floor(rate*1.6)+17,end=start+rate+43
    const settings={trim:{start,end},gain:110,fadeInMs:180,fadeOutMs:660}
    const selected=selectedWave(placeAudio(doc,full.toString('base64'),settings).audio)
    const expected=recording({rate,channels,length:end-start})
    full.copy(expected,44,44+start*channels*2,44+end*channels*2)
    assert.deepEqual(Buffer.from(selected),expected)
    for(const offset of [-60,-2,0,5,38,58]){
      const original=placeAudio(doc,full.toString('base64'),{...settings,offset})
      const extracted=placeAudio(original,expected.toString('base64'))
      assert.equal(extracted.audio.trim,undefined)
      const rendered=renderWave(original,sample)
      assert.deepEqual(rendered,renderWave(extracted,sample))
      const partial=Array.from({length:doc.frames},(_,i)=>renderWave(original,sample,i,i).subarray(44))
      assert.deepEqual(Buffer.concat(partial),Buffer.from(rendered.subarray(44)))
      const visible=audioSpan(original,sample)
      assert.equal(visible.length,visible.count)
      assert.equal(visible.position,0)
      assert.deepEqual(Buffer.from(waveInfo(original.audio.wav).bytes),full)
    }
  }
})

test('one-sample edits, extension, placement and range validation stay within source bounds',()=>{
  const cut=validate(placeAudio({...doc,frames:3},wav,{offset:5,trim},true))
  assert.equal(cut.frames,13)
  assert.equal(audioSpan(cut,sample).count,trim.end-trim.start)
  const single=placeAudio(doc,wav,{trim:{start:89999,end:90000}})
  assert.deepEqual(Buffer.from(selectedWave(single.audio)).subarray(44),source.subarray(-4))
  assert.ok(!moviePlan(project,sample,{first:0,last:7}).audio)
  assert.ok(moviePlan(project,sample,{first:8,last:8}).audio)
  assert.ok(!moviePlan(project,sample,{first:16,last:24}).audio)
  assert.deepEqual(placeAudio(project,undefined,{trim:null}),placeAudio(doc,wav,{offset:8}))
  for(const bad of [null,1,[],{}, {start:2}, {start:2,end:2}, {start:1,end:0},
    {start:-1,end:80},{start:0,end:90001},{...trim,start:1.2},{...trim,end:'10'},{...trim,offset:1}])
    assert.throws(()=>validate({...project,audio:{...project.audio,trim:bad}}),/source range/)
})

test('Omega locates full-source passages and only the selected passage contributes guides or mix levels',async()=>{
  const rate=11025,channels=2
  const source=bursts([[5,7],[30,55,-32768],[65,85],[150,180,5000],[590,600]],{rate,channels})
  const wav=source.toString('base64')
  const spans=passages(wav,sample)
  const at=n=>Math.round(rate*n/100)
  assert.deepEqual(spans,[[18,97],[138,192],[578,600]].map(([a,b])=>({start:at(a),end:at(b)})))
  const full=placeAudio(doc,wav,{offset:5,muted:true,gain:0})
  const clip=placeAudio(full,undefined,{trim:spans[1]})
  assert.deepEqual(phrases(clip,sample),[8])
  const info=await mixBrief(clip,sample)
  assert.equal(info.safeGain,200)
  assert.equal(info.audibleMs,540)
  assert.deepEqual((await applyMix(clip,info.reply)).audio,clip.audio)
  await assert.rejects(applyMix(full,info.reply),/Stale/)
  await assert.rejects(applyMix(clip,{...info.reply,mix:{...info.reply.mix,trim}}))
  assert.ok(!JSON.stringify(await brief(clip)).includes('trim'))
  assert.deepEqual(passages(bursts([]).toString('base64'),sample),[])
})

test('raw source audition loops only the requested samples and bypasses timeline processing',()=>{
  let buffer,active
  const context={
    currentTime:2,resume:async()=>{},
    createBuffer(channels,count){
      buffer=Array.from({length:channels},()=>new Float32Array(count))
      return {getChannelData:i=>buffer[i]}
    },
    createBufferSource(){
      return active={connect(){},disconnect(){},start(at){assert.equal(at,2)},stop(){this.stopped=true}}
    }
  }
  const player=soundtrack(sample,assert.fail,()=>context)
  const audio={...project.audio,muted:true,gain:0,fadeInMs:5000}
  for(const loop of [true,false]){
    context.currentTime=2
    const tick=player.audition(audio,loop,assert.fail)
    assert.equal(active.loop,loop)
    assert.equal(tick(),trim.start)
    const size=trim.end-trim.start
    for(const [ch,values] of buffer.entries()){
      assert.equal(values.length,size)
      for(let i=0;i<size;i++) assert.equal(values[i],source.readInt16LE(44+4*(trim.start+i)+2*ch)/32768)
    }
    context.currentTime+=(size+17.5)/44100
    assert.equal(tick(),loop?trim.start+17:trim.end)
    player.stop()
    assert.equal(active.stopped,true)
  }
})

test('waveform and clipping ignore a full-volume sample on the discarded side of a peak bucket',()=>{
  const bytes=bursts([],{length:120000})
  bytes.writeInt16LE(-32768,44+2*40000)
  bytes.writeInt16LE(32767,44+2*40003)
  const cut=placeAudio(doc,bytes.toString('base64'),{trim:{start:40001,end:40003},gain:200})
  const canvas={getContext:()=>({fillRect(){}})}
  assert.equal(waveform(canvas,cut,sample),false)
  assert.equal(waveform(canvas,placeAudio(cut,undefined,{trim:{start:40000,end:40003}}),sample),true)
})

test('CLI lists passages, selects by index or sample, resets and exports original and selected WAVs',()=>{
  const wav=bursts([[0,60],[200,240]]).toString('base64')
  const input=placeAudio(doc,wav)
  const run=(d,command,...args)=>spawnSync(process.execPath,['src/cli.js',command,'-',...args],
    {input:JSON.stringify(d),maxBuffer:2000000,timeout:10000})
  const ok=(...args)=>{
    const result=run(...args)
    assert.equal(result.status,0,result.stderr.toString())
    return result.stdout
  }
  const list=JSON.parse(ok(input,'audio','--passages'))
  assert.equal(list.passages.length,2)
  const {start,end}=list.passages[1]
  const clip=JSON.parse(ok(input,'audio','--passage','2','--offset','5'))
  assert.deepEqual(clip.audio.trim,{start,end})
  assert.deepEqual(JSON.parse(ok(input,'audio','--trim',String(start),String(end),'--offset','5')),clip)
  assert.deepEqual(ok(clip,'wav','--source'),Buffer.from(wav,'base64'))
  assert.deepEqual(ok(clip,'wav','--selection'),Buffer.from(selectedWave(clip.audio)))
  assert.deepEqual(ok(clip,'wav'),Buffer.from(renderWave(clip,sample)))
  assert.deepEqual(JSON.parse(ok(clip,'audio','--full','--offset','0')),input)
  for(const args of [['--trim','0'],['--trim','1','1'],['--trim','0','4','--full'],
    ['--passage','0'],['--passage','3'],['--passage','2','--trim','1','3']]){
    const result=run(input,'audio',...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
})
