import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loopRange} from '../web/loop.js'
import {soundtrack} from '../web/sound.js'
import {motion} from '../src/local.js'
import {placeAudio,renderWave} from '../src/audio.js'
import {recording} from './recording.js'
import {blank} from './artwork.js'

const sample=motion()
const doc={...blank,frames:100,fps:25,guides:[{frame:0},{frame:8},{frame:50}],
  layers:[{span:{first:10,last:38}},{span:{first:40,last:99}}]}

test('loop marks, inclusive shots, guides and clipped handles stay on the frame grid',()=>{
  assert.deepEqual(loopRange(doc,17,'first'),{first:17,last:99})
  assert.deepEqual(loopRange(doc,40,'last'),{first:0,last:40})
  const range={first:20,last:60}
  assert.deepEqual(loopRange(doc,20,'last',range),{first:20,last:20})
  assert.deepEqual(loopRange(doc,19,'last',range),{first:0,last:19})
  assert.deepEqual(loopRange(doc,61,'first',range),{first:61,last:99})
  assert.deepEqual(loopRange(doc,38,'shot'),{first:10,last:38})
  assert.deepEqual(loopRange(doc,39,'shot'),{first:39,last:39})
  assert.deepEqual(loopRange(doc,40,'shot'),{first:40,last:99})
  assert.deepEqual(loopRange(doc,7,'guides'),{first:0,last:7})
  assert.deepEqual(loopRange(doc,8,'guides'),{first:8,last:49})
  assert.deepEqual(loopRange(doc,99,'guides'),{first:50,last:99})
  assert.deepEqual(loopRange(doc,10,'around'),{first:0,last:34})
  assert.deepEqual(loopRange(doc,73,'around'),{first:48,last:97})
  assert.deepEqual(loopRange(doc,91,'around'),{first:66,last:99})
  assert.deepEqual(loopRange({...blank,frames:1},0,'around'),{first:0,last:0})
  assert.deepEqual(loopRange({...blank,frames:65536},65535,'first'),{first:65535,last:65535})
  assert.equal(loopRange(doc,0,'clear',range),null)
  assert.deepEqual(range,{first:20,last:60})
})

function clock(){
  const starts=[],buffers=[]
  let stopped=0
  const context={
    currentTime:0,resume:async()=>{},
    createBuffer(channels,length,rate){
      const data=Array.from({length:channels},()=>new Float32Array(length))
      buffers.push({data,rate,length})
      return {getChannelData:i=>data[i]}
    },
    createBufferSource:()=>({connect(){},disconnect(){},start(...args){starts.push(args)},stop(){stopped++}})
  }
  const player=soundtrack(sample,assert.fail,()=>context)
  return {context,starts,buffers,player,stopped:()=>stopped}
}
test('the loop clock schedules silence, skips to an interior frame and resumes from In on every pass',()=>{
  const wav=recording().toString('base64')
  const project=placeAudio(doc,wav,{offset:20})
  const {player,context,starts,stopped}=clock()
  const range={first:10,last:34}
  const tick=player.play(project,25,range)
  assert.equal(tick(),25)
  assert.equal(starts.length,1)
  assert.ok(Math.abs(starts[0][1]-.2)<1e-9 && Math.abs(starts[0][2]-.4)<1e-9)
  context.currentTime=.39
  assert.equal(tick(),34)
  context.currentTime=.4
  assert.equal(tick(),10)
  context.currentTime=.79
  assert.equal(tick(),19)
  assert.equal(starts.length,2)
  assert.deepEqual(starts[1],[.8,0,.6])
  context.currentTime=31.4
  assert.equal(tick(),10)
  assert.equal(starts.length,2)
  player.stop()
  assert.equal(stopped(),2)
  const restarted=player.play(project,35,range)
  assert.equal(restarted(),10)
  assert.equal(starts.length,2)
  const silent=player.play(project,0,{first:55,last:55})
  assert.equal(silent(),55)
  assert.equal(starts.length,2)
})

test('comparison buffers contain only the exact stereo samples exported for a fractional-rate cut',()=>{
  const rate=44100
  const wav=recording({rate,channels:2,length:rate*2}).toString('base64')
  const project=placeAudio({...doc,fps:29},wav,{offset:-3,gain:125,fadeInMs:700,fadeOutMs:940})
  const range={first:7,last:34}
  const {player,buffers,starts}=clock()
  const tick=player.play(project,0,range)
  assert.equal(tick(),7)
  assert.equal(starts.length,1)
  assert.equal(buffers.length,1)
  const pcm=new Int16Array(renderWave(project,sample,7,34).buffer,44)
  assert.equal(buffers[0].length*2,pcm.length)
  for(let i=0;i<pcm.length;i++) assert.equal(buffers[0].data[i%2][i>>1],pcm[i]/32768)
})
