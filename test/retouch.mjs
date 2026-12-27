import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

test('offline retouch matches native PNG and mask exports', {timeout:60000}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),'genesis-retouch-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'Fixture.png')
  execFileSync('convert',['-size','251x187','gradient:#de843c-#0b364b','-depth','8','PNG32:'+file])
  execFileSync(process.env.GENESIS_DESKTOP||'build/desktop/omega-program',
    [file,process.env.GENESIS_FONT||'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','--test'])
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1080,height:680},offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push(req.url())})
  page.on('dialog',d=>d.dismiss())
  const html=resolve(process.env.GENESIS_HTML||'build/Genesis-Retouch.html')
  if(process.env.GENESIS_TEST_BYTES){
    t.diagnostic('Loading the standalone HTML bytes in an offline page.')
    await page.setContent(await readFile(html,'utf8'))
  }else await page.goto(pathToFileURL(html).href)
  await page.waitForFunction(()=>!pending&&(active!==undefined||!document.querySelector('aside label').hidden))
  await page.locator('#file').setInputFiles(file)
  await page.waitForFunction(()=>document.title.startsWith('Fixture.png')&&!busy)
  const click=(x,y)=>page.mouse.click(x+.25,y+.25)
  async function download(x,y) {
    const [result]=await Promise.all([page.waitForEvent('download'),click(x,y)])
    return readFile(await result.path())
  }
  await click(397,350)
  await page.waitForFunction(()=>dirty&&!busy)
  await page.keyboard.press('Control+z')
  await page.waitForFunction(()=>!dirty&&!busy)
  await page.mouse.move(397,350)
  await page.mouse.down()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.keyboard.press('Control+Shift+z')
  await page.waitForFunction(()=>dirty&&!busy)
  assert.deepEqual(await download(928,440),await readFile(file+'.mask-0001.png'))
  assert.deepEqual(await download(949,29),await readFile(file+'.edit-0001.png'))
  await page.waitForFunction(()=>!dirty&&!busy)
  await page.locator('#file').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid')})
  await page.locator('output').filter({hasText:/could not open/i}).waitFor()
  assert.deepEqual(await download(949,29),await readFile(file+'.edit-0001.png'))
  const png=(await readFile(file)).toString('base64')
  for(const kind of ['drop','paste']){
    await page.evaluate(({kind,png})=>{
      const data=new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],kind+'.png',{type:'image/png'}))
      const event=kind==='drop'
        ? new DragEvent(kind,{dataTransfer:data})
        : new ClipboardEvent(kind,{clipboardData:data})
      window.dispatchEvent(event)
    },{kind,png})
    await page.waitForFunction(kind=>document.title.startsWith(kind+'.png'),kind)
  }
  assert.deepEqual(errors,[])
})
