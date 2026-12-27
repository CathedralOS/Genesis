import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {chromium} from 'playwright-core'
import {recording} from './recording.js'

function project(){
  // Only the right channel is audible in the cut. The left channel has
  // noise on either side to detect bleeding across either boundary.
  const trim={start:15983,end:47983}
  const wav=recording({rate:16000,channels:2,length:54000})
  for(let i=0;i<32000;i++){
    const inside=i>=4000 && i<20000
    const pos=44+(i+trim.start)*4
    if(inside) wav.writeInt16LE(0,pos)
    if(i<8000 || i>=12000) wav.writeInt16LE(0,pos+2)
  }
  return {genesis:1,title:'Cut',width:131,height:97,frames:65,fps:24,background:'#0000ff',transparent:true,
    layers:[{id:'flash',type:'rect',x:65,y:48,width:108,height:80,fill:'#ff0000',span:{first:15,last:20}}],
    audio:{wav:wav.toString('base64'),offset:3,gain:70,muted:false,fadeInMs:1600,trim}}
}

function dirFor(t){
  const dir=mkdtempSync(join(tmpdir(),'genesis-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const run=(bin,args)=>execFileSync(bin,args,{timeout:15000,maxBuffer:8000000})
const inspect=file=>JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-count_frames','-of','json',file]))
const decode=(file,args)=>run('ffmpeg',['-v','error','-i',file,...args,'pipe:1'])

function verify(file,web){
  const {streams:[video,sound],format}=inspect(file)
  assert.equal(video.codec_name,web?'vp8':'h264')
  assert.equal(sound.codec_name,web?'opus':'aac')
  assert.equal(Number(video.nb_read_frames),24)
  assert.equal(Number(format.duration),1)
  assert.equal(sound.channels,2)
  assert.equal(Number(sound.sample_rate),48000)
  assert.equal(video.width,web?131:132)
  assert.equal(video.height,web?97:98)
  const rgb=decode(file,['-pix_fmt','rgb24','-f','rawvideo','-an'])
  for(let i=0;i<24;i++){
    const p=3*((i*video.height+48)*video.width+65)
    const red=i>=6 && i<=11
    assert.ok(rgb[p+(red?0:2)]>220,'unexpected color at '+i+' '+[...rgb.subarray(p,p+3)])
  }
  const pcm=decode(file,['-vn','-f','s16le'])
  if(web) assert.equal(pcm.length,48000*4)
  else assert.ok(Math.abs(pcm.length-48000*4)<=1024*4)
  const peak=(a,b,c)=>{
    let max=0
    for(let i=a;i<b;i++) max=Math.max(max,Math.abs(pcm.readInt16LE(4*i+2*c)))
    return max
  }
  assert.ok(peak(0,48000,0)<500,'unselected audio leaked')
  assert.ok(peak(0,10000,1)<500 && peak(26000,48000,1)<500,'offset lost')
  assert.ok(peak(13000,23000,1)>6000,'missing recording')
  // The tone-free test signal spans 0.5–0.75 s into a 1.6 s fade.
  // Restarting that fade at the export cut would lose 0.25 s of gain.
  const rms=(a,b)=>{
    let sum=0
    for(let i=a;i<b;i++) sum+=pcm.readInt16LE(i*4+2)**2
    return Math.sqrt(sum/(b-a))
  }
  const early=rms(13000,16500),late=rms(19500,23000)
  assert.ok(early>3900 && early<5200 && late>early*1.14 && late<6400,'unexpected ramp '+early+' to '+late)
}

test('MP4 pairs the selected Prism frames with the same audio cut and handles odd dimensions',t=>{
  const dir=dirFor(t),file=join(dir,'test.mp4'),doc=project()
  const cli=(args,env)=>spawnSync(process.execPath,['src/cli.js','mp4','-',...args],{input:JSON.stringify(doc),timeout:20000,env})
  const exportFile=args=>{
    const result=cli(args)
    assert.equal(result.status,0,result.stderr.toString())
    writeFileSync(file,result.stdout)
  }
  exportFile(['9','32'])
  verify(file,false)
  for(const args of [['1','1'],['10','10','--silent'],['10','10','--isolate','flash'],['10','10','--scale','0.5']]){
    if(args.includes('--scale')) doc.audio.muted=true
    exportFile(args)
    const {streams}=inspect(file)
    assert.equal(streams.length,1)
    assert.equal(Number(streams[0].nb_read_frames),1)
    if(args.includes('--scale')) assert.equal(streams[0].width,66)
  }
  for(const args of [['0'],['0','65'],['1','0'],['--scale','2'],['--transparent'],['--isolate','missing']]){
    const result=cli(args)
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
  const absent=cli(['0','0'],{...process.env,PATH:dir})
  assert.equal(absent.status,1)
  assert.match(absent.stderr.toString(),/FFmpeg/)
  assert.equal(absent.stdout.length,0)
})

test('WebM exports in the standalone editor, respects isolation and restores opacity settings',async t=>{
  const dir=dirFor(t),html=readFileSync('build/Layers.html')
  const server=createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end(html))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:1360,height:860}})
  p.setDefaultTimeout(8000)
  const errors=[],downloads=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('download',d=>downloads.push(d.suggestedFilename()))
  await p.goto('http://127.0.0.1:'+server.address().port)
  await p.setInputFiles('#file',{name:'Cut.genesis.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project()))})
  await p.waitForSelector('.sound-lane')
  const open=async()=>{
    await p.click('#export')
    await p.click('#movie-export')
  }
  const save=async()=>{
    const [file]=await Promise.all([p.waitForEvent('download'),p.click('#render')])
    const path=join(dir,file.suggestedFilename())
    await file.saveAs(path)
    return path
  }
  await open()
  await p.fill('#first','9')
  await p.fill('#last','32')
  assert.equal(await p.inputValue('#movie-audio'),'on')
  assert.equal(await p.inputValue('#output-background'),'solid')
  await p.selectOption('#output-mode','apng')
  assert.equal(await p.inputValue('#output-background'),'transparent')
  await p.selectOption('#output-mode','webm')
  verify(await save(),true)
  await open()
  await p.fill('#last','1')
  assert.equal(await p.isDisabled('#movie-audio'),true)
  await p.fill('#last','4')
  await p.selectOption('#output-target','flash')
  assert.equal(await p.isDisabled('#movie-audio'),true)
  assert.equal(inspect(await save()).streams.length,1)
  await open()
  await p.selectOption('#movie-audio','off')
  await p.fill('#last','5')
  assert.equal(inspect(await save()).streams.length,1)
  await open()
  // Close while the first frame is still decoding. A late completion must
  // not save the old video or overwrite the next dialog's controls.
  await p.evaluate(()=>{
    const decode=Image.prototype.decode
    Image.prototype.decode=function(){
      Image.prototype.decode=decode
      return new Promise(resolve=>{window.resume=()=>resolve(decode.call(this))})
    }
  })
  await p.click('#render')
  await p.waitForFunction(()=>!!window.resume)
  await p.click('#cancel-export')
  await open()
  await p.evaluate(()=>window.resume())
  assert.equal(await p.isDisabled('#render'),false)
  // Verify that the browser can seek into a later cluster.
  const movie=await save()
  const review=await browser.newPage()
  await review.setContent('<video muted controls></video>')
  const seek=await review.evaluate(async base64=>{
    const video=document.querySelector('video')
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'video/webm'}))
    try{
      await new Promise((resolve,reject)=>{
        video.onloadedmetadata=resolve
        video.onerror=()=>reject(Error('video load failed'))
        video.src=url
      })
      await new Promise((resolve,reject)=>{
        video.onseeked=resolve
        video.onerror=()=>reject(Error('video seek failed'))
        video.currentTime=2.3
      })
      return [video.videoWidth,video.videoHeight,video.duration,video.currentTime]
    }finally{URL.revokeObjectURL(url)}
  },readFileSync(movie).toString('base64'))
  assert.deepEqual(seek.slice(0,2),[131,97])
  assert.ok(Math.abs(seek[2]-65/24)<.002 && Math.abs(seek[3]-2.3)<.002)
  await review.close()
  await open()
  await p.evaluate(()=>{window.VideoEncoder=undefined})
  await p.click('#render')
  await p.waitForFunction(()=>document.querySelector('#export-status').textContent.includes('WebCodecs'))
  assert.equal(await p.isDisabled('#render'),false)
  assert.equal(downloads.length,4)
  assert.deepEqual(errors,[])
})
