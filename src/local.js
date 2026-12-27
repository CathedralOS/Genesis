import {cleanWave} from './audio.js'
// Node-only adapters. Keep filesystem and native execution out of the browser bundle.
import { openSync, readFileSync, readSync, closeSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { maxDocument, readPng } from './assets.js'
import {isJpeg,readJpeg,checkPhotoSize} from './jpeg.js'
import { sheetMarkup } from './sheet.js'
import { svg } from './render.js'
import { sampler } from './motion.js'

export function readInput(file,limit) {
  if (!file) throw Error('Missing input file')
  const fd=file==='-'?0:openSync(file,'r')
  try {
    const chunks=[]
    let size=0
    for(;;){
      const buffer=Buffer.allocUnsafe(Math.min(65536,limit+1-size))
      const count=readSync(fd,buffer)
      if(!count) return Buffer.concat(chunks,size)
      size+=count
      if(size>limit) throw Error('Input exceeds '+limit/1048576+' MiB')
      chunks.push(buffer.subarray(0,count))
    }
  } finally { if(file!=='-') closeSync(fd) }
}

export function load(file,limit=maxDocument) {
  const data=readInput(file,limit)
  return JSON.parse(new TextDecoder('utf8', {fatal:true}).decode(data))
}

export function motion() {
  return sampler(readFileSync(new URL('../build/animation/genesis_motion.wasm', import.meta.url)))
}

export async function raster(drawing, fitTo) {
  const { Resvg } = await import('@resvg/resvg-js')
  return new Resvg(drawing, {font:{defaultFontFamily:'Liberation Sans'}, fitTo}).render()
}

export async function rasterSheet(doc,grid,sample,variants) {
  const images=[]
  for(const [i,tile] of grid.tiles.entries()){
    const drawing=svg(variants?variants[i].doc:doc,tile.frame,sample,undefined,tile)
    images.push((await raster(drawing)).asPng())
  }
  return raster(sheetMarkup(doc,grid,images))
}

export function prism(image) {
  // Resvg exposes premultiplied pixels. The native worker converts
  // them to PNG's straight-alpha representation before filtering.
  const header = Buffer.alloc(8)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(image.width,4)
  header.writeUInt16LE(image.height,6)
  return worker(header,image.pixels)
}

export function normalizeStill(bytes){
  if(!isJpeg(bytes)) return normalizePng(bytes)
  const frame=readJpeg(bytes)
  const header=Buffer.from([0,0,3,0,0,0,0,0])
  header.writeUInt32LE(bytes.length,4)
  const png=worker(header,bytes)
  const {width,height}=readPng(png,true)
  checkPhotoSize(frame,width,height)
  return png
}

export function normalizePng(bytes) {
  readPng(bytes)
  const header=Buffer.alloc(8)
  header.writeUInt32LE(bytes.length,4)
  const png=worker(header,bytes)
  readPng(png,true)
  return png
}

function worker(header,...buffers) {
  const encoder = fileURLToPath(new URL('../build/png/omega-program'+(process.platform==='win32'?'.exe':''),import.meta.url))
  return invoke(encoder,header,...buffers)
}

export function normalizeWave(bytes){
  const canonical=cleanWave(bytes)
  const program=fileURLToPath(new URL('../build/wave/omega-program'+(process.platform==='win32'?'.exe':''),import.meta.url))
  const header=Buffer.alloc(4)
  header.writeUInt32LE(bytes.length)
  const normalized=invoke(program,header,bytes)
  if(!normalized.equals(canonical)) throw Error('Prism WAV output differs from the editor')
  return normalized
}

function invoke(encoder,header,...buffers){
  const run = spawnSync(encoder,[],{input:Buffer.concat([header,...buffers]),maxBuffer:72*1024*1024,timeout:60000})
  if (run.error?.code === 'ENOENT') throw Error('Build the Prism encoder with npm run build:native first')
  if (run.error) throw run.error
  if (run.status===8) throw Error('Prism could not decode this JPEG')
  if (run.status===4 && header.readUInt32LE(0)===0x30000) throw Error('JPEG expands beyond 8 MiB as PNG. Resize the image first.')
  if (run.status===7) throw Error('Prism could not read this WAV recording')
  if (run.status===6) throw Error('Prism could not decode this PNG')
  if (run.status===4 && header.readUInt32LE(0)===0) throw Error('Could not encode PNG within 8 MiB')
  if (run.status !== 0) throw Error('Prism worker failed ('+(run.signal ?? run.status)+')')
  return run.stdout
}

// Send two equally sized premultiplied rasters to the Omega worker.
// Native comparison also detects coverage changes on transparent artwork.
export function difference(before,after){
  const {width,height}=before
  if(width!==after.width || height!==after.height) throw Error('Comparison sizes must match')
  const header=Buffer.alloc(8)
  header.writeUInt16LE(2,2)
  header.writeUInt16LE(width,4)
  header.writeUInt16LE(height,6)
  return worker(header,before.pixels,after.pixels)
}
