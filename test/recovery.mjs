import { chromium } from 'playwright-core'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { validate } from '../src/document.js'
import { swatch } from './artwork.js'

const html=readFileSync('build/Layers.html')
const server=createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end(html))
let browser
before(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
})
after(async()=>{server.close();await browser?.close()})

async function workspace(t){
  const ctx=await browser.newContext({viewport:{width:1350,height:850}})
  const errors=[],requests=[]
  const url='http://127.0.0.1:'+server.address().port+'/'
  ctx.on('weberror',e=>errors.push(e.error().message))
  ctx.on('request',r=>{if(r.url().startsWith('http') && r.url()!==url)requests.push(r.url())})
  t.after(async()=>{
    await ctx.close()
    assert.deepEqual(errors,[])
    assert.deepEqual(requests,[])
  })
  return async init=>{
    const p=await ctx.newPage()
    p.setDefaultTimeout(4000)
    if(init) await p.addInitScript(init)
    await p.goto(url)
    await p.waitForSelector('[data-layer=sun]')
    return p
  }
}
const wait=(p,status)=>p.waitForSelector('#recovery[data-status='+status+']')
const ready=p=>p.waitForSelector('#recovery-dialog[open] #recovery-close:enabled')
const panel=async p=>{await p.click('#recovery');await ready(p)}
const toggle=async p=>{await p.click('#recovery-toggle');await ready(p)}
const close=p=>p.click('#recovery-close')
async function enable(p){
  await panel(p)
  await toggle(p)
  await wait(p,'on')
  await close(p)
}
async function download(p,selector='#copies li:first-child button:text("Download")'){
  const [file]=await Promise.all([p.waitForEvent('download'),p.click(selector)])
  return validate(JSON.parse(readFileSync(await file.path())))
}
async function preview(p){
  await p.click('#agent')
  await p.click('#example')
  await p.click('#preview')
  await p.waitForSelector('#accept')
}

test('reopen after closing during proposal review restores only accepted work',async t=>{
  const open=await workspace(t)
  const a=await open()
  await a.click('#next')
  await preview(a)
  await a.click('#accept')
  assert.deepEqual(await a.evaluate(()=>indexedDB.databases()),[])
  await enable(a)
  await a.click('#undo')
  await wait(a,'on')
  await panel(a)
  assert.notEqual((await download(a)).layers.find(l=>l.id==='sun').fill,'#6954ef')
  await close(a)
  await a.click('#redo')
  await wait(a,'on')
  await preview(a)
  assert.notEqual(await a.getAttribute('[data-layer=sun]','fill'),'#6954ef')
  await a.close()

  const b=await open()
  await wait(b,'available')
  assert.equal(await b.locator('#copies li').count(),0)
  await panel(b)
  await b.click('#copies button:text("Restore")')
  await wait(b,'on')
  assert.equal(await b.getAttribute('[data-layer=sun]','fill'),'#6954ef')
  assert.equal(await b.textContent('#clock'),'00:00:01')
  assert.match(await b.textContent('#layers .selected'),/Solar disc/)
  assert.equal(await b.isVisible('#review'),false)
  assert.equal(await b.isDisabled('#undo'),true)
  assert.match(await b.textContent('#title'),/•/)
  assert.equal((await download(b,'#save')).layers.find(l=>l.id==='sun').fill,'#6954ef')
})

test('PNG recovery, pause and resume, independent new documents, download and deletion',async t=>{
  const open=await workspace(t),p=await open()
  await p.click('#new')
  await enable(p)
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.click('#add-image')])
  await chooser.setFiles({name:'art.png',mimeType:'image/png',buffer:swatch(52,32,113)})
  await p.waitForSelector('[data-layer=image1]')
  await panel(p)
  await toggle(p)
  assert.equal(await p.textContent('#recovery-toggle'),'Resume')
  await close(p)
  await p.click('#add-text')
  await panel(p)
  const first=await download(p)
  assert.equal(first.layers.length,1)
  assert.equal(Object.keys(first.assets).length,1)
  await toggle(p)
  assert.equal((await download(p)).layers.length,2)
  await close(p)
  const saved=await download(p,'#save')
  await p.click('#new')
  await wait(p,'available')
  await p.setViewportSize({width:360,height:780})
  await panel(p)
  assert.equal(await p.textContent('#recovery-toggle'),'Turn on')
  assert.deepEqual(await download(p),saved)
  assert.equal(await p.locator('#layers .row').count(),0)
  await toggle(p)
  assert.equal(await p.locator('#copies li').count(),2)
  assert.ok(await p.evaluate(()=>['header','#copies','#recovery-dialog'].every(id=>{
    const el=document.querySelector(id)
    return el.scrollWidth<=el.clientWidth
  })))
  const remove='#copies li:first-child .delete-copy'
  p.once('dialog',d=>d.dismiss())
  await p.click(remove)
  await ready(p)
  assert.equal(await p.locator('#copies li').count(),2)
  p.once('dialog',d=>d.accept())
  await p.click(remove)
  await ready(p)
  assert.equal(await p.locator('#copies li').count(),1)
  await p.click('#copies button:text("Restore")')
  await wait(p,'on')
  await p.waitForSelector('[data-layer=image1]')
  assert.deepEqual(await download(p,'#save'),saved)
})

test('a stale tab cannot overwrite or delete newer work and can keep a separate copy',async t=>{
  const open=await workspace(t),a=await open()
  await enable(a)
  const b=await open()
  await panel(b)
  await b.click('#copies button:text("Restore")')
  await wait(b,'on')
  const c=await open()
  await panel(c)
  await a.click('#add-text')
  await wait(a,'on')
  await b.click('#add-rect')
  await wait(b,'error')
  await panel(b)
  assert.match(await b.textContent('#recovery-message'),/Another tab/)
  c.once('dialog',d=>d.accept())
  await c.click('.delete-copy')
  await ready(c)
  assert.match(await c.textContent('#recovery-message'),/Another tab/)
  assert.equal((await download(c)).layers.at(-1).type,'text')
  await toggle(b)
  assert.equal(await b.locator('#copies li').count(),2)
  assert.equal((await download(b)).layers.at(-1).type,'rect')
})

test('blocked storage still allows saving a file',async t=>{
  const open=await workspace(t)
  const p=await open(()=>Object.defineProperty(window,'indexedDB',{
    get(){throw new DOMException('Blocked','SecurityError')}
  }))
  await panel(p)
  assert.match(await p.textContent('#recovery-message'),/storage is unavailable/)
  assert.ok(await p.isDisabled('#recovery-toggle'))
  await close(p)
  await p.click('#add-text')
  assert.equal((await download(p,'#save')).layers.at(-1).type,'text')
})

test('a failed artwork write rolls back both data and index, leaving the editor usable',async t=>{
  const open=await workspace(t),p=await open()
  await p.click('#new')
  await enable(p)
  await p.evaluate(()=>{
    const put=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(...args){
      if(this.name==='snapshots') throw new DOMException('Full','QuotaExceededError')
      return put.apply(this,args)
    }
  })
  await p.click('#next')
  await p.click('#add-text')
  await wait(p,'error')
  await panel(p)
  assert.match(await p.textContent('#recovery-message'),/storage is full/)
  assert.match(await p.textContent('#copies'),/Frame 0/)
  assert.equal((await download(p)).layers.length,0)
  await close(p)
  assert.equal((await download(p,'#save')).layers.length,1)
})

test('switching to another file flushes the old edit without opting in the new document',async t=>{
  const open=await workspace(t),p=await open()
  await enable(p)
  p.once('dialog',d=>d.accept())
  await p.evaluate(()=>{
    document.querySelector('#add-text').click()
    const data=new DataTransfer()
    data.items.add(new File([JSON.stringify({
      genesis:1,title:'Private',width:64,height:64,frames:25,fps:24,background:'#111111',layers:[]
    })],'private.json'))
    const file=document.querySelector('#file')
    file.files=data.files
    file.dispatchEvent(new Event('change'))
  })
  await p.waitForSelector('#title:text("Private")')
  await p.click('#add-rect')
  await panel(p)
  assert.equal(await p.textContent('#recovery-toggle'),'Turn on')
  assert.equal(await p.locator('#copies li').count(),1)
  assert.equal((await download(p)).layers.at(-1).type,'text')
  p.once('dialog',d=>d.dismiss())
  await p.click('#copies button:text("Restore")')
  await ready(p)
  assert.match(await p.textContent('#title'),/Private/)
  await close(p)
  assert.equal((await download(p,'#save')).layers.at(-1).type,'rect')
})

test('damaged recovery data cannot replace the open project',async t=>{
  const open=await workspace(t),p=await open()
  await enable(p)
  await p.click('#new')
  await p.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('genesis-recovery')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result
      const tx=db.transaction('snapshots','readwrite')
      tx.objectStore('snapshots').put(new Blob(['{"genesis":99}']),1)
      tx.oncomplete=()=>{db.close();resolve()}
      tx.onabort=()=>reject(tx.error)
    }
  }))
  await panel(p)
  await p.click('#copies button:text("Restore")')
  await ready(p)
  assert.match(await p.textContent('#recovery-message'),/Expected Genesis/)
  assert.equal(await p.textContent('#title'),'Untitled')
  assert.equal(await p.locator('#layers .row').count(),0)
  assert.ok(await p.isEnabled('#recovery-toggle'))
  p.once('dialog',d=>d.accept())
  await p.click('.delete-copy')
  await ready(p)
  await wait(p,'off')
  assert.ok(await p.isVisible('#no-copies'))
})
