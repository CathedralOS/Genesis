import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {chromium} from 'playwright-core'

test('portable ZIP launches offline, plays the example and preserves a saved edit', {timeout:45000}, async t=>{
  const child=spawn(process.env.PYTHON||'python3',['build/Genesis.zip','--no-browser'],{stdio:['ignore','pipe','inherit']})
  t.after(()=>child.kill())
  const lines=createInterface({input:child.stdout})
  const [url]=await Promise.race([once(lines,'line'),once(child,'exit').then(()=>[null])])
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
  assert.equal((await fetch(url+'README.txt')).status,404)
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(8000)
  await page.goto(url)
  await page.context().setOffline(true)
  const click=name=>page.click('[data-do="'+name+'"]')
  await click('example')
  await page.waitForSelector('.clip')
  assert.equal(await page.locator('.clip').count(),2)
  await click('play')
  await page.waitForFunction(()=>document.querySelector('.transport input')?.valueAsNumber>0)
  await click('play')
  await page.click('[data-open=title1]')
  await page.fill('#words','A different sky')
  const [zip]=await Promise.all([page.waitForEvent('download'),click('save')])
  await click('home')
  await page.setInputFiles('#file',{name:'edited.zip',mimeType:'application/zip',buffer:await readFile(await zip.path())})
  await page.waitForSelector('[data-node=film]')
  assert.equal(await page.locator('.node').count(),8)
  await page.click('[data-open=title1]')
  assert.equal(await page.inputValue('#words'),'A different sky')
  assert.deepEqual(errors,[])
})
