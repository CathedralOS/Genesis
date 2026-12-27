import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PNG} from 'pngjs'
import {blank,pixel,swatch} from './artwork.js'
import {placeImage,validate} from '../src/document.js'
import {previewView,evenlySpaced,layout,proofGrid,sheetMarkup,frameList} from '../src/sheet.js'
import {motion,rasterSheet} from '../src/local.js'

test('even sampling includes both endpoints and does not repeat short clips',()=>{
  for(const frames of [1,2,5,9,10,181,65536]){
    const list=evenlySpaced({frames})
    assert.equal(list[0],0)
    assert.equal(list.at(-1),frames-1)
    assert.equal(new Set(list).size,Math.min(frames,9))
    assert.deepEqual(list,list.toSorted((a,b)=>a-b))
  }
  assert.deepEqual(frameList('0, 1, 2'),[0,1,2])
  for(const value of ['2,,3','3.5','-1','1e2','0,',',1','']) assert.throws(()=>frameList(value))
  for(const list of [[],[3],[-1],[1,0],[1,1],[0.5],['1'],Array.from({length:13},(_,i)=>i)])
    assert.throws(()=>layout(blank,list))
})

test('sheets fit wide and tall compositions with space for captions',()=>{
  for(const [width,height] of [[4096,1],[1,4096],[4096,4096],[1,1],[240,320]]){
    for(let count=1;count<=12;count++) for(const compact of [true,false]){
      const doc={...blank,width,height,frames:65536,fps:1}
      const grid=layout(doc,Array.from({length:count},(_,i)=>65536-count+i),compact)
      const markup=sheetMarkup(doc,grid)
      assert.equal(grid.tiles.length,count)
      assert.ok(grid.width<=1600 && grid.height<=1500)
      assert.ok(markup.includes('F 65535') && markup.includes('65535.000 s'))
      for(const {x,y,width:w,height:h,cell} of grid.tiles) {
        assert.ok(w>0 && h>0 && x>=0 && y>=0 && x+w<=grid.width && y+h+20<=grid.height)
        assert.ok(cell>=152)
      }
    }
  }
})

test('selected view excludes unrelated assets, titles, hidden metadata and private pixel data',()=>{
  const red=swatch(255,0,0).toString('base64')
  const blue=swatch(0,0,255).toString('base64')
  const doc=placeImage(placeImage(blank,red),blue)
  doc.layers[1].locked=true
  const visible=previewView(doc,'image1')
  assert.deepEqual(visible.assets,{img1:red})
  assert.equal(visible.title,undefined)
  assert.equal(visible.background,'#888888')
  assert.deepEqual(visible.layers.map(l=>l.id),['image1'])
  for(const id of ['image2','',null,'missing']) assert.throws(()=>previewView(doc,id))
})

test('each labeled tile contains only its own frame even with artwork crossing the canvas edge',async()=>{
  const doc=validate({...blank,background:'#000000',layers:[
    {id:'bar',type:'rect',width:32,height:128,x:0,y:32,fill:'#ff0000',
      tracks:{x:[{frame:0,value:0},{frame:2,value:64}]}}
  ]})
  const grid=layout(doc)
  const image=PNG.sync.read((await rasterSheet(doc,grid,motion())).asPng())
  assert.deepEqual([image.width,image.height],[grid.width,grid.height])
  for(const {x,y,width,height,frame} of grid.tiles){
    for(const [i,fraction] of [0.1,0.5,0.9].entries()){
      const color=pixel(image,x+Math.round(width*fraction),y+height/2)
      assert.deepEqual(color,i===frame?[255,0,0,255]:[0,0,0,255])
    }
    assert.deepEqual(pixel(image,x-1,y),[25,26,30,255])
    assert.deepEqual(pixel(image,x+width,y),[25,26,30,255])
  }
})

test('proof sheets cover up to 32 extreme aspect ratios with one safe header and flat labels',()=>{
  for(const [width,height] of [[4096,1],[1,4096],[4096,4096],[240,320],[1920,1080]]){
    const doc={...blank,width,height,frames:65536}
    for(let n=1;n<=32;n++){
      const names=Array.from({length:n},(_,i)=>i===0?'A<B&C>\u202e\ufffe\uffff':'😀'.repeat(62))
      const grid=proofGrid(doc,names,65535)
      assert.ok(grid.width<=3072 && grid.height<=3072)
      assert.equal(grid.tiles.length,n)
      const cells=new Set()
      for(const {x,y,width:w,height:h,frame,label} of grid.tiles){
        assert.equal(frame,65535)
        assert.equal(label,names[cells.size])
        cells.add([x,y].join(','))
        assert.ok(x>=0 && y>=68 && w>0 && h>0 && x+w<=grid.width && y+h+30<=grid.height)
      }
      assert.equal(cells.size,n)
      const markup=sheetMarkup(doc,grid)
      assert.equal(markup.split('GENESIS').length,2)
      assert.equal(markup.split('F 65535').length,2)
      assert.ok(markup.includes('A&lt;B&amp;C&gt;'))
      assert.doesNotMatch(markup,/[\u202e\ufffe\uffff]/)
      assert.ok(markup.isWellFormed())
    }
  }
  for(const names of [[],Array(33).fill('bad')]) assert.throws(()=>proofGrid(blank,names,0))
  for(const frame of [-1,.5,3]) assert.throws(()=>proofGrid(blank,['A'],frame))
})

test('proof tiles keep different images, motion and a transparency matte in their own cells',async()=>{
  const variants=[[255,0,0],[0,255,0],[0,0,255]]
  const docs=variants.map(rgb=>{
    const doc=placeImage({...blank,transparent:true},swatch(...rgb).toString('base64'))
    Object.assign(doc.layers[0],{width:32,height:16,tracks:{x:[{frame:0,value:8},{frame:2,value:48}]}})
    return {doc:validate(doc)}
  })
  const doc=docs[0].doc
  const grid=proofGrid(doc,['A','B','C'],2)
  const image=PNG.sync.read((await rasterSheet(doc,grid,motion(),docs)).asPng())
  for(const [i,{x,y,width,height}] of grid.tiles.entries()){
    assert.deepEqual(pixel(image,x+width*.75,y+height/2),[...variants[i],255])
    assert.deepEqual(pixel(image,x-1,y),[25,26,30,255])
    assert.ok([86,66].includes(pixel(image,x+5,y+7)[0]))
  }
})
