import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {PNG} from 'pngjs'
import {openStored} from '../src/frames.js'
const cli=(...args)=>execFileSync(process.execPath,['studio/cli.js',...args],{encoding:'utf8'})
async function setup(t,live=false){
  const dir=mkdtempSync('build/work-'),manifest=dir+'/example.genesis'
  const server=createServer()
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const port=server.address().port
  await new Promise(ok=>server.close(ok))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  if(live) cli('new',manifest,'Live')
  const child=spawn(process.execPath,['studio/cli.js','serve',...(live?[manifest]:[])],{env:{...process.env,PORT:String(port)}})
  t.after(()=>child.kill())
  await once(child.stdout,'data')
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  t.after(()=>b.close())
  const p=await b.newPage({viewport:{width:1440,height:900}})
  p.setDefaultTimeout(10000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  t.after(()=>assert.deepEqual(errors,[]))
  await p.goto('http://127.0.0.1:'+port)
  const click=a=>p.locator('[data-do="'+a+'"]').first().click()
  const load=file=>p.setInputFiles('#file',file)
  const dl=async selector=>{
    const [download]=await Promise.all([p.waitForEvent('download',{timeout:45000}),selector?p.click(selector):click('export')])
    const path=dir+'/'+download.suggestedFilename()
    await download.saveAs(path)
    return path
  }
  const submit=()=>p.click('#submit')
  const view=id=>p.click('[data-open="'+id+'"]')
  const picture=()=>p.waitForFunction(()=>document.querySelector('#picture')?.width===418)
  return {p,click,load,dl,submit,view,picture,dir,manifest}
}
const jpg='build/atlas/mara-01.png',voice='build/atlas/line-1.wav'
const manifestOf=path=>new TextDecoder().decode(openStored(readFileSync(path),()=>true).get('project.genesis'))

test('direct image erase, editable ZIP promotion, reopen, double click and restore',async t=>{
  const {p,click,load,dl,picture}=await setup(t)
  assert.equal(await p.locator('.node').count(),0)
  await load(jpg);await picture()
  assert.equal(await p.locator('.rail').count(),0)
  await click('tool erase');await picture()
  await p.click('#picture')
  const alpha=async()=>PNG.sync.read(readFileSync(await dl())).data[(418*209+209)*4+3]
  assert.equal(await alpha(),0)
  await click('promote')
  const zip=await dl('#submit')
  assert.match(manifestOf(zip),/stroke image1 erase/)
  await p.waitForSelector('.rail')
  await click('home')
  await load(zip)
  await p.dblclick('[data-node=image1]');await picture()
  assert.equal(await alpha(),0)
  await click('tool restore');await picture()
  await p.click('#picture')
  assert.equal(await alpha(),255)
  await click('undo')
  assert.equal(await alpha(),0)
})
test('raw audio selects, trims, previews and exports the selected interval to WAV',async t=>{
  const {p,load,click,dl}=await setup(t)
  await load(voice)
  const {x,y,width:w}=await p.locator('#wave').boundingBox()
  await p.mouse.move(x+w*.25,y+20);await p.mouse.down()
  await p.mouse.move(x+w*.75,y+20,{steps:8});await p.mouse.up()
  await click('trim')
  await click('play')
  await p.waitForFunction(()=>+document.querySelector('#seek').value>0)
  await click('play')
  const wav=readFileSync(await dl())
  assert.equal(wav.subarray(0,4).toString(),'RIFF')
  assert.ok(Math.abs((wav.length-44)/192000-2.104)<.01)
  await click('undo')
  assert.ok(+await p.locator('#seek').getAttribute('max')>4)
})
test('graph and timeline share an edited source through two nested cuts and export real audio and color',async t=>{
  const {p,load,click,dl,submit,view}=await setup(t)
  await click('project');await submit()
  await load([jpg,voice])
  await p.dblclick('[data-node=image1]')
  await click('wrap')
  await p.fill('#w','480');await p.fill('#h','270')
  await submit()
  await click('addClip')
  await p.selectOption('#ref','audio1')
  await submit()
  assert.equal(await p.inputValue('#at'),'0')
  await click('addEffect');await submit()
  await p.waitForSelector('[data-node=grade1]')
  await p.locator('[data-range=saturation]').press('Home')
  await click('wrap')
  await p.fill('#w','480');await p.fill('#h','270')
  await submit()
  await view('timeline2')
  await p.fill('#length','24');await click('timing')
  await click('map')
  assert.equal(await p.locator('#lines path').count(),4)
  await click('scope')
  assert.equal(await p.locator('.node').count(),2)
  await click('whole')
  await p.dblclick('[data-node=timeline2]')
  const zip=await dl('[data-do=save]')
  assert.match(manifestOf(zip),/grade grade1 timeline1 100 100 0 Color grade/)
  const webm=await dl()
  const stdout=execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height:format=duration',webm],{encoding:'utf8'})
  assert.match(stdout,/width=480/);assert.match(stdout,/height=270/);assert.match(stdout,/vp8/);assert.match(stdout,/opus/);assert.match(stdout,/duration=1\.000/)
  const pcm=execFileSync('ffmpeg',['-v','error','-i',webm,'-vn','-f','s16le','-'])
  assert.ok(pcm.some(x=>x>60))
  const rgb=execFileSync('ffmpeg',['-v','error','-i',webm,'-an','-vf','scale=320:180','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'])
  assert.ok(rgb.some(x=>x>75))
  for(let i=0;i<rgb.length;i+=3) assert.ok(Math.abs(rgb[i]-rgb[i+1])<6)
  await view('timeline1');await click('fork');await submit()
  await click('map')
  assert.equal(await p.locator('.node').count(),6)
})
test('video opens directly into a timeline and can be split and trimmed',async t=>{
  const {p,load,click}=await setup(t)
  await load('build/atlas/report-1.webm')
  await p.waitForSelector('.clip')
  await p.click('#seek')
  await click('split')
  assert.equal(await p.locator('.clip').count(),2)
  await p.fill('#length','6');await click('timing')
  assert.equal(await p.inputValue('#length'),'6')
  await click('undo')
  await click('undo')
  assert.equal(await p.locator('.clip').count(),1)
})
test('live graph accepts an external revision, imports media and refuses conflicting writes',async t=>{
  const {p,load,click,dir,manifest}=await setup(t,true)
  await p.waitForSelector('.empty')
  const revision=cli('inspect',manifest).split(/\s+/)[1]
  const candidate=dir+'/candidate.txt'
  writeFileSync(candidate,'genesis 3 24 Live\ncanvas art 100 100 Art\n')
  cli('apply',manifest,revision,candidate)
  await p.waitForSelector('[data-node=art]')
  await load(voice);await p.waitForSelector('[data-node=audio1]')
  await click('save');await p.waitForSelector('#toast:text("Saved to disk")')
  assert.match(cli('inspect',manifest),/audio1 audio/)
  await p.click('[data-node=audio1]')
  await click('rename');await p.fill('#name','Alternate');await p.click('#submit')
  writeFileSync(manifest,readFileSync(manifest,'utf8').replace('Art','Outside'))
  await click('save')
  await p.waitForSelector('#toast:text("Project changed")')
  assert.doesNotMatch(readFileSync(manifest,'utf8'),/Alternate/)
})
test('drag an output into space, rewire it, append to a timeline and isolate a clip operation',async t=>{
  const {p,load,click,dl,submit}=await setup(t)
  await load([jpg,'build/atlas/mara-02.png'])
  async function wire(from,to){
    const a=await p.locator('[data-node='+from+'] .out').boundingBox()
    const b=await p.locator(to).first().boundingBox()
    await p.mouse.move(a.x+a.width/2,a.y+a.height/2)
    await p.mouse.down()
    await p.mouse.move(b.x+(to==='#map'?32:b.width/2),b.y+(to==='#map'?32:b.height/2),{steps:8})
    await p.mouse.up()
  }
  await wire('image1','#map')
  await p.click('dialog [data-do=addEffect]');await submit()
  await wire('image2','[data-node=grade1] .port[data-index]')
  assert.equal(await p.inputValue('[data-connect]'),'image2')
  await click('wrap');await submit();await click('fit')
  await wire('image1','[data-node=timeline1] .nhead')
  await p.dblclick('[data-node=timeline1]')
  assert.equal(await p.locator('.clip').count(),2)
  await click('clipEffect');await p.selectOption('#effect','blur');await submit()
  const text=manifestOf(await dl('[data-do=save]'))
  assert.match(text,/clip timeline1 V1 blur1 0 /)
  assert.match(text,/clip timeline1 V1 image1 120 /)
  assert.match(text,/blur blur1 grade1 6 Blur/)
})
test('a three hour timeline stays compact and focus exposes the correct clip indices',async t=>{
  const {p,load,click,dir}=await setup(t)
  const path=dir+'/long.genesis'
  writeFileSync(path,'genesis 3 24 Long cut\ncanvas frame 128 128 Paper\ntimeline film 320 180 Three hours\n'+
    Array.from({length:2160},(_,i)=>'clip film V1 frame '+(120*i)+' 100 50 50 100 hold trim 0..120\n').join(''))
  await load(path)
  await p.waitForSelector('.node')
  assert.equal(await p.locator('#lines path').count(),1)
  await click('scope')
  await click('nextPage')
  assert.equal(await p.locator('[data-index]').count(),6)
  assert.equal(await p.locator('[data-index]').first().getAttribute('data-index'),'6')
  await click('edit')
  await click('fitTime')
  assert.equal(await p.locator('.clip').count(),2160)
  assert.equal(await p.locator('#seek').getAttribute('max'),'10800')
})
test('graph creation keeps the selection, viewport and existing nodes fixed',async t=>{
  const {p,load,click,submit,dl}=await setup(t)
  await load([jpg,voice])
  await p.waitForSelector('[data-node=audio1].chosen')
  await click('less')
  const origin=()=>p.locator('#world').evaluate(el=>el.style.transform)
  const old=await origin(),before=await p.locator('[data-node=image1]').boundingBox()
  const stable=async()=>{
    assert.equal(await origin(),old)
    assert.equal(await p.locator('.node.chosen').getAttribute('data-node'),'audio1')
    assert.deepEqual(await p.locator('[data-node=image1]').boundingBox(),before)
  }
  await p.click('[data-node=image1]',{button:'right'})
  await p.click('#context [data-do="addEffect blur"]')
  await submit();await stable()
  assert.match(manifestOf(await dl('[data-do=save]')),/blur blur1 image1 6 Blur/)
  await p.click('#map',{button:'right',position:{x:29,y:37}})
  await p.click('#context [data-do=timeline]');await submit();await stable()
  await click('fork');await submit();await stable()
  await click('wrap');await submit();await stable()
  await load('build/atlas/mara-02.png')
  await p.waitForSelector('[data-node=image2]');await stable()
  await p.click('#map',{button:'right',position:{x:10,y:30}})
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('#context').count(),0)
  await stable()
})
test('an empty graph accepts context creation without entering an editor',async t=>{
  const {p,click,submit}=await setup(t)
  await click('project');await submit()
  await p.click('.empty',{button:'right',position:{x:30,y:60}})
  await p.click('#context [data-do=image]');await submit()
  await p.waitForSelector('[data-node=image1]')
  assert.equal(await p.locator('.chosen,#picture').count(),0)
  const map=await p.locator('#map').boundingBox(),node=await p.locator('.node').boundingBox()
  assert.equal(node.x-map.x,30)
  assert.equal(node.y-map.y,60)
})
test('a 701 second WebM streams through a seekable file with sound at both ends',async t=>{
  const {p,load,click,dir}=await setup(t)
  const path=dir+'/long.genesis'
  writeFileSync(path,`genesis 3 1 Long
media line 5 line-1.wav
audio line 4208 0 4208 100 10 10 Line
timeline film 32 32 Film
clip film A1 line 0 100 50 50 100 follow
clip film A1 line 696 100 50 50 100 follow
`)
  // Use a real temporary browser file, with no interactive chooser in CI.
  await p.evaluate(()=>{
    window.showSaveFilePicker=async({suggestedName})=>{
      const root=await navigator.storage.getDirectory()
      return root.getFileHandle(suggestedName,{create:true})
    }
  })
  await load([path,voice]);await p.waitForSelector('[data-node=film]')
  await click('export')
  await p.waitForSelector('#toast:text("Export saved")',{timeout:120000})
  const [download]=await Promise.all([p.waitForEvent('download'),p.evaluate(async()=>{
    const root=await navigator.storage.getDirectory()
    const file=await (await root.getFileHandle('Film.webm')).getFile()
    const a=document.createElement('a')
    a.href=URL.createObjectURL(file);a.download=file.name;a.click()
  })])
  const out=dir+'/Film.webm'
  await download.saveAs(out)
  const result=execFileSync('ffprobe',['-v','error','-count_packets','-show_entries','stream=nb_read_packets:format=duration',out],{encoding:'utf8'})
  assert.match(result,/duration=701\.000/)
  assert.match(result,/nb_read_packets=701\s/)
  assert.match(result,/nb_read_packets=35051/)
  for(const second of [1,2,450,697,698]){
    const pcm=execFileSync('ffmpeg',['-v','error','-ss',String(second),'-i',out,'-vn','-t','1','-f','s16le','-'])
    assert.ok(pcm.length>180000)
    assert.equal(pcm.some(x=>x>70),second!==450)
  }
})
