import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blank} from './artwork.js'
import {recording} from './recording.js'
import {soundtrack} from '../web/sound.js'
import {motion,load} from '../src/local.js'
import {audioSpan,readWave,cleanWave,waveInfo,renderWave,placeAudio,withoutAudio} from '../src/audio.js'
import {validate,brief,propose} from '../src/document.js'
import {mixBrief,applyMix} from '../src/mix.js'
import {extract} from '../src/transfer.js'
const sample=motion()
const doc={...blank,frames:47,fps:29}
const clip=opts=>recording(opts).toString('base64')

test('WAV normalization retains interleaved samples and strips ancillary chunks including padding',()=>{
  for(const rate of [8000,22050,44100,48000]) for(const channels of [1,2]){
    const config={rate,channels,length:1937}
    const original=recording(config)
    const incoming=recording({...config,meta:true})
    assert.deepEqual(Buffer.from(cleanWave(incoming)),original)
    assert.throws(()=>waveInfo(incoming.toString('base64')),/only fmt/)
    const info=waveInfo(clip(config))
    assert.equal(info.length,1937)
    assert.equal(info.rate,rate)
    assert.equal(info.channels,channels)
    assert.deepEqual(Buffer.from(info.pcm),original.subarray(44))
  }
})
test('WAV parser rejects truncated, inconsistent, compressed, ambiguous and unsupported inputs',()=>{
  for(const [i,value] of [[0,1],[4,0],[8,1],[16,17],[20,3],[22,6],[24,0],[28,0],[32,3],[34,24],[36,0],[40,1],[40,999999]]){
    const bytes=recording()
    bytes.writeUInt32LE(value,i)
    assert.throws(()=>readWave(bytes))
  }
  for(const rate of [7999,48001]) assert.throws(()=>readWave(recording({rate})))
  const dup=Buffer.concat([recording(),recording().subarray(36)])
  dup.writeUInt32LE(dup.length-8,4)
  assert.throws(()=>readWave(dup),/one complete/)
  assert.throws(()=>readWave(recording().subarray(0,10)))
  assert.throws(()=>readWave(recording().subarray(0,-1)))
  assert.throws(()=>readWave(recording({length:0})))
})
test('audio settings, shared asset budget, limits and extension are validated without modifying source',()=>{
  const wav=clip({length:8001})
  const next=validate(placeAudio(doc,wav,{offset:25},true))
  assert.equal(next.frames,55)
  assert.equal(placeAudio(doc,wav,{offset:25}).frames,47)
  assert.equal(placeAudio(doc,wav,{offset:-30},true).frames,47)
  assert.deepEqual(withoutAudio(placeAudio(doc,wav)),doc)
  for(const bad of [{gain:201},{gain:0.1},{muted:'true'},{offset:-65536},{offset:null},{path:'example'},{wav:null}]){
    assert.throws(()=>validate({...next,audio:{...next.audio,...bad}}))
  }
  assert.throws(()=>placeAudio(doc,wav,{offset:65535},true),/65535/)
  assert.throws(()=>placeAudio({...doc,assets:{image:'A'.repeat(11184812)}},wav),/together/)
  assert.throws(()=>renderWave({...next,frames:65536,fps:1},sample),/64 MiB/)
  assert.throws(()=>renderWave(next,sample,5,4))
  assert.throws(()=>renderWave(next,sample,0,next.frames))
  assert.throws(()=>renderWave(doc,sample))
})
test('Omega converts absolute boundaries once per range with signed trims, silence and exact stereo samples',()=>{
  const rate=44100,channels=2
  const source=recording({rate,channels})
  for(const offset of [-65535,-5,0,8,65535]){
    const next=placeAudio(doc,source.toString('base64'),{offset})
    const result=Buffer.from(renderWave(next,sample)).subarray(44)
    const expected=Buffer.alloc(4*Math.round(doc.frames*rate/doc.fps))
    const origin=Math.sign(offset)*Math.round(Math.abs(offset)*rate/doc.fps)
    if(Math.max(0,origin)*4<expected.length && -origin<rate)
      source.copy(expected,4*Math.max(0,origin),44+4*Math.max(0,-origin))
    assert.deepEqual(result,expected)
    const slices=Array.from({length:doc.frames},(_,frame)=>renderWave(next,sample,frame,frame).subarray(44))
    assert.deepEqual(Buffer.concat(slices),expected)
  }
  const maximum={...doc,frames:65536}
  const span=audioSpan(placeAudio(maximum,source.toString('base64')),sample,65535,65535)
  assert.equal(span.total,Math.round(65536*rate/doc.fps)-Math.round(65535*rate/doc.fps))
})
test('signed volume uses symmetric rounding and saturates both rails without editing source',()=>{
  const recordingBytes=recording({length:6})
  ;[-32768,-16385,-1,1,16384,32767].forEach((n,i)=>recordingBytes.writeInt16LE(n,44+2*i))
  const next=placeAudio(doc,recordingBytes.toString('base64'))
  const first=settings=>Array.from(new Int16Array(renderWave(placeAudio(next,undefined,settings),sample).buffer,44,6))
  assert.deepEqual(first({gain:200}),[-32768,-32768,-2,2,32767,32767])
  assert.deepEqual(first({gain:50}),[-16384,-8193,-1,1,8192,16384])
  for(const settings of [{gain:0},{muted:true}]) assert.deepEqual(first(settings),Array(6).fill(0))
  assert.deepEqual(first({}),[-32768,-16385,-1,1,16384,32767])
})
test('model briefs and layer extracts omit audio, edits preserve it and changes invalidate earlier proposals',async()=>{
  const phase=load('samples/phase.genesis.json')
  const next=placeAudio(phase,clip())
  for(const scope of [undefined,'sun',{layers:['sun']}]){
    const request=await brief(next,scope)
    assert.equal('audio' in request.document,false)
    assert.ok(!JSON.stringify(request).includes(next.audio.wav))
    const proposal={base:request.base,ops:[{op:'set',id:'sun',values:{x:81}}]}
    assert.deepEqual((await propose(next,proposal,scope)).audio,next.audio)
    await assert.rejects(propose(placeAudio(next,undefined,{gain:101}),proposal,scope))
  }
  assert.ok(!extract(next,'sun').audio)
})
test('playhead uses audio time, skips into a recording and schedules the next pass only once',()=>{
  let stopped=0
  const calls=[]
  const context={
    currentTime:5,resume:async()=>{},
    createBuffer:(channels,count)=>({getChannelData:()=>new Float32Array(count)}),
    createBufferSource:()=>({connect(){},disconnect(){},start(...args){calls.push(args)},stop(){stopped++}})
  }
  const player=soundtrack(sample,assert.fail,()=>context)
  const next=placeAudio({...doc,fps:30,frames:60},clip(),{offset:6})
  const tick=player.play(next,21)
  assert.equal(tick(),21)
  assert.deepEqual(calls,[[5,0.5,0.5]])
  context.currentTime=6.25
  assert.equal(tick(),58)
  assert.equal(tick(),58)
  assert.deepEqual(calls[1],[6.5,0,1])
  context.currentTime=6.5
  assert.equal(tick(),6)
  assert.equal(calls.length,2)
  player.stop()
  assert.equal(stopped,2)
  player.play(placeAudio(next,undefined,{muted:true}),0)
  assert.equal(calls.length,2)
})

test('Omega fades intersect the audible source once and survive every range cut without restarting',()=>{
  for(const [rate,channels,offset,gain,fadeInMs,fadeOutMs] of [
    [11025,1,3,50,20,350], [44100,2,-3,200,103,0], [48000,2,0,133,0,230],
    [8000,2,14,120,1500,1770], [22050,1,-14,100,60000,60000]
  ]){
    const source=recording({rate,channels,length:rate*2})
    const project=placeAudio(doc,source.toString('base64'),{offset,gain,fadeInMs,fadeOutMs})
    const origin=Math.sign(offset)*Math.round(Math.abs(offset)*rate/doc.fps)
    const first=Math.max(0,origin),total=Math.round(doc.frames*rate/doc.fps)
    const last=Math.min(total,origin+rate*2)-1
    const actual=Buffer.from(renderWave(project,sample)).subarray(44)
    assert.equal(actual.length,total*channels*2)
    const rise=Math.round(fadeInMs*rate/1000),fall=Math.round(fadeOutMs*rate/1000)
    for(let i=0;i<total;i++) for(let c=0;c<channels;c++){
      let expected=0
      if(i>=first && i<=last){
        const v=source.readInt16LE(44+2*((i-origin)*channels+c))
        const [n,d]=[[1,1],[i-first,rise],[last-i,fall]].filter(([,d])=>d)
          .sort(([a,b],[x,y])=>a*y-b*x)[0]
        const magnitude=Math.round(Math.abs(v)*gain*n/(100*d))
        expected=Math.min(32767,Math.max(-32768,Math.sign(v)*magnitude))
      }
      assert.equal(actual.readInt16LE(2*(i*channels+c)),expected||0)
    }
    const parts=Array.from({length:doc.frames},(_,i)=>renderWave(project,sample,i,i).subarray(44))
    assert.deepEqual(Buffer.concat(parts),actual)
    assert.deepEqual(Buffer.from(waveInfo(project.audio.wav).bytes),source)
  }
})

test('fades validate integer milliseconds and allow a return to the untouched recording',async()=>{
  const full=placeAudio(doc,clip())
  const edit=placeAudio(full,undefined,{fadeInMs:1,fadeOutMs:500})
  const briefBefore=await brief(full)
  await assert.rejects(propose(edit,{base:briefBefore.base,ops:[]}),/Stale/)
  assert.equal(JSON.stringify(await brief(edit)).includes('fadeInMs'),false)
  assert.deepEqual(placeAudio(edit,undefined,{fadeInMs:0,fadeOutMs:0}),full)
  const only=placeAudio(doc,clip({length:1}),{fadeInMs:1})
  assert.ok(renderWave(only,sample).subarray(44).every(b=>b===0))
  for(const key of ['fadeInMs','fadeOutMs']) for(const value of [null,-1,0.5,60001,'5',false])
    assert.throws(()=>placeAudio(full,undefined,{[key]:value}),/fade lengths/)
})

test('mix exchange shares only the audible duration, safe gain, revision and three controls',async()=>{
  const data=recording({channels:2})
  data.fill(0,44)
  data.writeInt16LE(-32768,44) // trimmed
  data.writeInt16LE(20000,8006) // right channel
  const project=placeAudio({...doc,title:'Private narration',fps:30},data.toString('base64'),{offset:-6,muted:true})
  const explicit={...project,audio:{...project.audio,fadeInMs:0}}
  assert.deepEqual(placeAudio(explicit,undefined,{fadeInMs:0,fadeOutMs:0}),explicit)
  const request=await mixBrief(project,sample)
  assert.deepEqual(Object.keys(request).sort(),['audibleMs','instruction','reply','safeGain'])
  assert.equal(request.audibleMs,800)
  assert.equal(request.safeGain,163)
  const {base}=request.reply
  assert.match(base,/^[0-9a-f]{64}$/)
  assert.deepEqual(request.reply,{base,mix:{gain:100,fadeInMs:0,fadeOutMs:0}})
  const mix={gain:140,fadeInMs:400,fadeOutMs:620}
  const reply={base,mix}
  const next=await applyMix(project,reply)
  assert.deepEqual(next,{...project,audio:{...project.audio,...mix}})
  await assert.rejects(applyMix(next,reply),/Stale/)
  await assert.rejects(applyMix({...project,title:'changed'},reply),/Stale/)
  await assert.rejects(applyMix(project,{base:(await brief(project)).base,mix}),/Stale/)
  await assert.rejects(mixBrief(placeAudio(project,undefined,{offset:50}),sample),/inside/)
  for(const bad of [null,request,{base,mix,ops:[]},{base,mix:{gain:20}},...[{gain:201},{fadeInMs:1.5},
    {muted:false},{offset:10},{wav:'anything'}].map(extra=>({base,mix:{...mix,...extra}}))])
    await assert.rejects(applyMix(project,bad))
})
