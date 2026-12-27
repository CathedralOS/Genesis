import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PNG} from 'pngjs'
import {placeImage,validate,brief,propose,edit} from '../src/document.js'
import {imageBytes,checkPixels,readPng,base64} from '../src/assets.js'
import {cleanPng,animation} from '../src/apng.js'
import {svg} from '../src/render.js'
import {raster} from '../src/local.js'
import {blank,swatch,pixel} from './artwork.js'

const red=base64(swatch(255,0,0)),blue=base64(swatch(0,0,255))
const one=placeImage(blank,red)
const two=placeImage(one,red)
test('image references survive duplication and fork on replacement',async()=>{
  assert.deepEqual(two.assets,{img1:red})
  assert.equal(svg(two,0,()=>[]).split(red).length,2)
  const locked=validate({...two,layers:[{...two.layers[0],locked:true},two.layers[1]]})
  assert.throws(()=>placeImage(locked,blue,'image1'),/unlocked/)
  const next=placeImage(locked,blue,'image2')
  assert.deepEqual(next.assets,{img1:red,img2:blue})
  assert.equal(next.layers[0].asset,'img1')
  assert.equal(next.layers[1].asset,'img2')
  const back=edit(next,[{op:'remove',id:'image2'}])
  assert.deepEqual(back.assets,{img1:red})
  assert.deepEqual(edit(two,[{op:'remove',id:'image1'},{op:'remove',id:'image2'}]),blank)
  assert.deepEqual(await checkPixels(one),one)
})
test('brief excludes original bytes, revision binds them, proposals cannot inject or redirect images',async()=>{
  const mixed=placeImage(one,blue)
  for(const id of [undefined,'image1']){
    const info=await brief(mixed,id)
    assert.ok(!JSON.stringify(info).includes(red) && !JSON.stringify(info).includes(blue))
    assert.equal(Object.keys(info.document.imageDimensions).length,id?1:2)
    const patch={base:info.base,ops:[{op:'set',id:'image1',values:{fit:'cover',rotation:45}}]}
    const result=await propose(mixed,patch,id)
    assert.equal(result.layers[0].fit,'cover')
    await assert.rejects(propose(placeImage(mixed,red,'image2'),patch,id),/Stale/)
  }
  for(const values of [{asset:'img2'},{fill:'#dddddd'},{fit:'bogus'}])
    assert.throws(()=>edit(mixed,[{op:'set',id:'image1',values}]))
  assert.throws(()=>edit(mixed,[{op:'add',layer:{...one.layers[0],id:'leak'}}]),/import/)
  assert.ok(!svg({...mixed,layers:[mixed.layers[0]]},0,()=>[]).includes(blue))
})
test('PNG preflight rejects external data, metadata on saved assets, corruption, animations and invalid scanlines',async()=>{
  for(const assets of [null,{}, {img1:'https://example.org/'},{img1:red,img2:red}])
    assert.throws(()=>validate({...one,assets}))
  const bytes=imageBytes(red)
  const damaged=bytes.slice()
  damaged[45]^=1
  assert.throws(()=>readPng(damaged),/damaged/)
  const parts=[]
  for await(const part of animation({...blank,width:32,height:16},0,0,()=>bytes)) parts.push(part)
  assert.throws(()=>readPng(Buffer.concat(parts)),/acTL/)
  const tagged=PNG.sync.write({...PNG.sync.read(Buffer.from(bytes)),gamma:0.45})
  assert.throws(()=>placeImage(blank,base64(tagged)),/gAMA/)
  const clean=new Uint8Array(await cleanPng(tagged,32,16).arrayBuffer())
  assert.equal(readPng(clean,true).width,32)
  const wrong=Buffer.concat([swatch(1,2,3,255,33,16).subarray(0,33),bytes.subarray(33)])
  await assert.rejects(checkPixels(placeImage(blank,base64(wrong))),/Truncated|filter/)
})
test('contain, cover and stretch center image layers, clip overscan and preserve transparency',async()=>{
  const rgba=placeImage(blank,base64(swatch(255,0,0,128)))
  for(const fit of ['contain','cover','stretch']){
    const doc=edit(rgba,[{op:'set',id:'image1',values:{width:24,height:24,fit}}])
    const png=PNG.sync.read((await raster(svg(doc,0,()=>[]))).asPng())
    assert.deepEqual(pixel(png,32,32),[255,127,127,255])
    assert.deepEqual(pixel(png,32,22),fit==='contain'?[255,255,255,255]:[255,127,127,255])
    assert.deepEqual(pixel(png,16,32),[255,255,255,255])
  }
})
