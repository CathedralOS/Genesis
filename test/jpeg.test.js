import {test} from 'node:test'
import assert from 'node:assert/strict'
import {jpeg,oriented} from './photos.js'
import {isJpeg,readJpeg,checkPhotoSize} from '../src/jpeg.js'

test('JPEG framing accepts gray, sequential, progressive, EXIF and stuffed bytes',()=>{
  for(const [bytes,width,height,channels] of [[jpeg('gray'),27,17,1],[oriented(6),32,16,3],[jpeg('progressive'),37,19,3]]){
    assert.ok(isJpeg(bytes))
    const frame=readJpeg(bytes)
    assert.deepEqual(frame,{width,height,channels})
    checkPhotoSize(frame,width,height)
    checkPhotoSize(frame,height,width)
    assert.throws(()=>checkPhotoSize(frame,width+1,height),/dimensions/)
  }
  const image=jpeg('quadrants')
  assert.equal(readJpeg(Buffer.concat([image.subarray(0,-2),Buffer.of(255,0,255,208,255,255,217)])).width,32)
})

test('JPEG framing rejects truncation, extra images, bogus sizes and unsupported formats',()=>{
  const file=oriented(3)
  for(let i=0;i<file.length;i++) assert.throws(()=>readJpeg(file.subarray(0,i)),/JPEG/)
  const sof=file.indexOf(Buffer.of(255,192))
  const sos=file.indexOf(Buffer.of(255,218))
  assert.ok(sof>0 && sos>sof)
  const change=(pos,...bytes)=>{
    const copy=Buffer.from(file)
    copy.set(bytes,pos)
    return copy
  }
  for(const bytes of [Buffer.concat([file,file]),change(4,0,0),change(4,255,255),change(sof+1,195),
    change(sof+4,12),change(sof+9,4),change(sof+5,0,0),change(sof+7,16,1),change(sos+4,0),
    Buffer.concat([file.subarray(0,sos),file.subarray(sof)]),Buffer.concat([file.subarray(0,sos),Buffer.of(255,217)])])
    assert.throws(()=>readJpeg(bytes),/JPEG/)
})
