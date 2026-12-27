import {maxFile,base64,readPng} from '../src/assets.js'
import {cleanPng} from '../src/apng.js'
import {isJpeg,readJpeg,checkPhotoSize} from '../src/jpeg.js'
import {encode} from './canvas.js'

async function photo(bytes){
  const frame=readJpeg(bytes)
  const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),
    {imageOrientation:'from-image',colorSpaceConversion:'none'}).catch(()=>{throw Error('Could not decode this JPEG')})
  const canvas=document.createElement('canvas')
  try{
    checkPhotoSize(frame,bitmap.width,bitmap.height)
    canvas.width=bitmap.width
    canvas.height=bitmap.height
    canvas.getContext('2d').drawImage(bitmap,0,0)
    const png=await encode(canvas)
    if(png.size>maxFile) throw Error('JPEG expands beyond 8 MiB as PNG. Resize the image first.')
    return new Uint8Array(await png.arrayBuffer())
  }finally{
    bitmap.close()
    canvas.width=canvas.height=0
  }
}

export async function importStill(file){
  if(file.size>maxFile) throw Error('Maximum image size is 8 MiB')
  const source=new Uint8Array(await file.arrayBuffer())
  const bytes=isJpeg(source)?await photo(source):source
  const {width,height}=readPng(bytes)
  return base64(new Uint8Array(await cleanPng(bytes,width,height).arrayBuffer()))
}
