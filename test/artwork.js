import {PNG} from 'pngjs'

export const blank={genesis:1,width:64,height:64,background:'#ffffff',frames:3,fps:30,title:'Test',layers:[]}
export function swatch(r,g,b,a=255,width=32,height=16,options={}) {
  const data=Buffer.alloc(width*height*4,Buffer.from([r,g,b,a]))
  return PNG.sync.write({data,width,height},options)
}
export const pixel=(png,x,y)=>Array.from(png.data.subarray(4*(x+y*png.width),4*(x+y*png.width+1)))
