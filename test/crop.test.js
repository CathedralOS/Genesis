import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PNG} from 'pngjs'
import {blank,pixel,swatch} from './artwork.js'
import {validate,edit,placeImage,brief,propose,atFrame,keyedProperties} from '../src/document.js'
import {cropWindow} from '../src/crop.js'
import {motion,raster} from '../src/local.js'
import {svg} from '../src/render.js'
import {reviewProposal} from '../src/review.js'

const sample=motion(),id='image1'
const data=Buffer.alloc(32*16*4)
for(let i=0;i<32*16;i++) data.set([i%32<16?255:0,i<256?0:255,0,255],4*i)
const base=placeImage(blank,PNG.sync.write({width:32,height:16,data}).toString('base64'))
const set=values=>({op:'set',id,values})
const key=(property,frame,value)=>({op:'key',id,property,frame,value,ease:'smooth'})
const doc=edit(base,[set({width:24,height:24,fit:'cover'})])
const scan=[key('cropX',0,0),key('cropX',2,100),key('cropY',0,0),key('cropY',2,100),key('cropZoom',0,2),key('cropZoom',2,3)]
const crop=edit(doc,scan)
const pose=(d,f)=>atFrame(d,f,sample)[0]
const render=async(d,f)=>PNG.sync.read((await raster(svg(d,f,sample))).asPng())

test('cover pan and zoom stay inside the source, interpolate via Omega and keep the frame fixed',async()=>{
  assert.deepEqual(cropWindow(pose(doc,0),{width:32,height:16}),{x:.25,y:0,w:.5,h:1,scale:1.5,dx:0,dy:0})
  assert.ok(Math.abs(pose(crop,1).cropX-50)<.003)
  assert.ok(Math.abs(pose(crop,1).cropZoom-2.5)<.0001)
  for(const frame of [0,1,2]){
    const png=await render(crop,frame)
    for(const [x,y] of [[16,32],[48,32],[32,16],[32,48]]) assert.deepEqual(pixel(png,x,y),[255,255,255,255])
    if(frame!==1) assert.deepEqual(pixel(png,32,32),frame?[0,255,0,255]:[255,0,0,255])
  }
  for(const width of [1,16,4096]) for(const height of [1,32,4096]) for(const cropZoom of [1,10])
    for(const cropX of [0,50,100]) for(const cropY of [0,50,100]){
      const {x,y,w,h}=cropWindow({...doc.layers[0],cropX,cropY,cropZoom},{width,height})
      assert.ok(w>0 && h>0 && x>=0 && y>=0 && x+w<=1 && y+h<=1)
    }
})

test('fit changes, replacing media, moving and deleting keys preserve independent crop settings',async()=>{
  for(const fit of ['stretch','contain']){
    const next=edit(crop,[set({fit})])
    assert.equal(svg(next,2,sample),svg(edit(doc,[set({fit})]),2,sample))
    assert.deepEqual(edit(next,[set({fit:'cover'})]),crop)
  }
  const swapped=placeImage(crop,swatch(12,22,33,255,8,24).toString('base64'),id)
  assert.deepEqual(swapped.layers[0].tracks,crop.layers[0].tracks)
  const moved=edit(swapped,[{op:'retime',id,from:2,to:1}])
  assert.deepEqual(keyedProperties(moved.layers[0],1),['cropX','cropY','cropZoom'])
  const reset=edit(moved,[{op:'unkey',id,frame:1},{op:'unkey',id,frame:0}])
  assert.equal(pose(reset,2).cropX,50)
  assert.equal(pose(reset,2).cropZoom,1)
})

test('crop proposals allow selective review, reject out-of-range keys and keep asset data private',async()=>{
  const info=await brief(doc,id)
  assert.match(info.crop,/cropZoom/)
  assert.equal(info.document.assets,undefined)
  const report=await reviewProposal(doc,{base:info.base,ops:scan},id,sample)
  const picked=await report.select([1])
  const pan=await propose(doc,picked.patch,id)
  assert.deepEqual(Object.keys(pan.layers[0].tracks),['cropX'])
  const rect={type:'rect',id,width:30,height:30,x:0,y:0,fill:'#ffffff'}
  for(const [k,v] of [['cropX',-1],['cropY',100.01],['cropZoom',0],['cropZoom',11],['cropZoom','2']]){
    assert.throws(()=>edit(doc,[set({[k]:v})]))
    await assert.rejects(propose(doc,{base:info.base,ops:[key(k,1,v)]},id))
    assert.throws(()=>validate({...blank,layers:[{...rect,[k]:1}]}))
    assert.throws(()=>edit({...blank,layers:[rect]},[key(k,1,1)]))
  }
})
