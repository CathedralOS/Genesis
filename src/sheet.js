import {maskBoard} from './mask.js'
import {includeContext} from './output.js'
// Contact sheets are flattened before sharing. One tile is rasterized at a
// time so the compositor never receives full-resolution source artwork.
import {timingLayers} from './pace.js'
import {groupMembers} from './group.js'
import {base64} from './assets.js'
import {layerRange,scopedLayers,paints} from './document.js'

export const maxTiles=12

// A palette preview is built from the same minimal data as its brief.
// The synthetic canvas contains no artwork, wording or original timings.
function swatches(layers){
  const cols=Math.ceil(Math.sqrt(layers.length/5))
  const width=cols*320,height=Math.ceil(layers.length/cols)*76+12
  const board={width,height,fps:1,frames:1,background:'#191a1e',layers:[]}
  function add(type,x,y,fill,values){
    board.layers.push({id:'chip'+board.layers.length,type,x,y,fill,...values})
  }
  for(const [i,l] of layers.entries()){
    const x=i%cols*320+12,y=Math.floor(i/cols)*76+12
    const label=l.id.length<=30?l.id:l.id.slice(0,14)+'…'+l.id.slice(-14)
    add('text',x,y+14,'#f0f0f2',{text:label,font:'mono',size:15,weight:700})
    const colors=paints(l)
    for(const k of ['fill','stroke']){
      const left=x+(k==='stroke'?154:0)
      if(colors[k]){
        add('rect',left+19,y+42,colors[k],{width:38,height:34,radius:4})
        add('text',left+46,y+35,'#b5b6bd',{text:k,font:'mono',size:12})
        add('text',left+46,y+54,'#f0f0f2',{text:colors[k],font:'mono',size:17})
      }else{
        const chips=Object.keys(colors).filter(key=>key.startsWith(k+':'))
        if(!chips.length) continue
        const w=144/chips.length
        add('text',left,y+33,'#b5b6bd',{text:k+' 0–'+(chips.length-1),font:'mono',size:12})
        chips.forEach((key,i)=>add('rect',left+w*(i+.5),y+51,colors[key],{width:w-2,height:22,radius:2}))
      }
    }
  }
  return board
}

export function previewView(doc,only,reference=doc) {
  if(only===undefined) return doc
  const {width,height,frames,fps}=doc
  const view={width,height,frames,fps,background:'#888888'}
  view.layers=scopedLayers(doc,only)
  if(only.mask) return maskBoard(view.layers[0],scopedLayers(reference,only)[0],frames,fps)
  if(only.timing) view.layers=timingLayers(doc,view.layers)
  if(only.palette) return swatches(view.layers)
  if(only.group){
    const [controller]=view.layers
    view.layers=[...groupMembers(doc,controller),controller]
  }
  return includeContext(doc,view)
}

export function evenlySpaced(doc) {
  const count=Math.min(9,doc.frames)
  return Array.from({length:count},(_,i)=>Math.round(i*(doc.frames-1)/Math.max(1,count-1)))
}

// Derive cuts after applying scope and proposals. Include the boundary
// frames on both sides, never the timings of neighboring private layers.
export function cutFrames(view){
  const cuts=new Set()
  for(const l of view.layers){
    if(!l.span || l.hidden) continue
    const {first,last}=layerRange(l,view.frames)
    if(first>0){cuts.add(first-1);cuts.add(first)}
    if(last<view.frames-1){cuts.add(last);cuts.add(last+1)}
  }
  return [...cuts].sort((a,b)=>a-b)
}

export function sheetGrid(view,frames,cuts,compact=false){
  if(cuts){
    if(frames!==undefined) throw Error('Choose cuts or explicit frames')
    frames=cutFrames(view)
    if(!frames.length) throw Error('No layer cuts within this scope')
    if(frames.length>maxTiles) throw Error('Too many cut frames. Choose up to '+maxTiles+' explicit frames')
  }
  return layout(view,frames,compact)
}

export function frameList(value) {
  const tokens=value.split(',').map(s=>s.trim())
  if(tokens.some(s=>!/^\d+$/.test(s))) throw Error('Use frame numbers separated by commas')
  return tokens.map(Number)
}

export function layout(doc,frames=evenlySpaced(doc),compact=false) {
  if(!Array.isArray(frames) || !frames.length || frames.length>maxTiles)
    throw Error('Choose 1–'+maxTiles+' frames')
  let prior=-1
  for(const frame of frames){
    if(!Number.isInteger(frame) || frame<0 || frame>=doc.frames || frame<=prior)
      throw Error('Use increasing frames between 0 and '+(doc.frames-1)+' without repeats')
    prior=frame
  }
  const gap=compact?12:16
  return tileGrid(doc,frames.map(frame=>({frame})),{
    gap,caption:26,top:gap,minCell:152,maxCols:4,maxRows:4,aspect:1.35,penalty:.26,
    maxWidth:compact?256:360,maxHeight:compact?224:304
  })
}

// A batch proof shows different documents at one common frame. Keep each
// image independent so it cannot paint across a neighbor or into a label.
export function proofGrid(doc,names,frame){
  if(!Number.isInteger(frame) || frame<0 || frame>=doc.frames) throw Error('Choose a frame in the composition')
  if(!Array.isArray(names) || !names.length || names.length>32) throw Error('Choose 1–32 variants')
  const size=names.length<=4?640:names.length<=12?480:340
  const grid=tileGrid(doc,names.map(label=>({frame,label})),{
    gap:22,caption:36,top:68,minCell:256,maxCols:8,maxRows:8,aspect:1.5,penalty:.24,
    maxWidth:size,maxHeight:size
  })
  return {...grid,proof:frame}
}

function tileGrid(doc,entries,{gap,caption,top,minCell,maxCols,maxRows,aspect,penalty,maxWidth,maxHeight}){
  const scale=Math.min(maxWidth/doc.width,maxHeight/doc.height)
  const w=Math.max(1,Math.round(doc.width*scale)),h=Math.max(1,Math.round(doc.height*scale))
  const cell=Math.max(minCell,w)
  let grid,best=Infinity
  for(let cols=1;cols<=Math.min(maxCols,entries.length);cols++){
    const rows=Math.ceil(entries.length/cols)
    const width=gap+cols*(cell+gap),height=top+rows*(h+caption+gap)
    if(rows>maxRows || width>3072 || height>3072) continue
    const score=Math.abs(Math.log(width/height/aspect))+penalty*(cols*rows-entries.length)
    if(score<best){
      grid={width,height,cols,rows}
      best=score
    }
  }
  const tiles=entries.map((entry,i)=>{
    const left=gap+i%grid.cols*(cell+gap),y=top+Math.floor(i/grid.cols)*(h+caption+gap)
    const x=left+Math.floor((cell-w)/2)
    return {...entry,x,y,width:w,height:h,cell,left}
  })
  return {...grid,tiles}
}

// Omit directional overrides and allow room for full-width characters.
// Always escape variant names, including those received in a model reply.
function captionText(label,cell){
  const chars=Array.from(label.replace(/[\u202a-\u202e\u2066-\u2069\ufffe\uffff]/g,''))
  const limit=Math.floor((cell-52)/16)
  const text=chars.length<=limit?chars.join(''):chars.slice(0,limit-1).join('')+'…'
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
}

export function sheetMarkup(doc,grid,images=[]) {
  const {width,height,tiles}=grid
  const parts=['<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+width+'" height="'+height+'">',
    '<rect width="100%" height="100%" fill="#191a1e"/>',
    '<g font-family="Liberation Mono, Courier New, monospace" font-size="12">']
  if(grid.proof!==undefined){
    parts.push('<text x="22" y="40" font-size="17" font-weight="bold" fill="#f2f1f4">GENESIS</text>',
      '<text x="110" y="40" font-size="15" fill="#bdc0cb">/ '+tiles.length+'</text>',
      '<text x="'+(width-22)+'" y="40" font-size="15" fill="#dbfc79" text-anchor="end">F '+String(grid.proof).padStart(4,'0')+'</text>')
  }
  if(doc.transparent) parts.push('<defs><pattern id="checks" patternUnits="userSpaceOnUse" width="16" height="16"><rect width="16" height="16" fill="#565861"/><path d="M0 0H8V8H0ZM8 8H16V16H8Z" fill="#42444d"/></pattern></defs>')
  for(const [i,tile] of tiles.entries()){
    const {frame,x,y,width:w,height:h,left,cell}=tile
    const baseline=y+h+19
    if(doc.transparent) parts.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="url(#checks)"/>')
    if(images[i]) parts.push('<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" xlink:href="data:image/png;base64,'+base64(images[i])+'"/>')
    if(grid.proof!==undefined){
      parts.push('<text x="'+left+'" y="'+(y+h+26)+'" fill="#dbfc79" font-size="16" font-weight="bold">'+String(i+1).padStart(2,'0')+'</text>',
        '<text x="'+(left+38)+'" y="'+(y+h+26)+'" fill="#edeef1" font-size="16">'+captionText(tile.label,cell)+'</text>')
      continue
    }
    parts.push(
      '<text x="'+left+'" y="'+baseline+'" fill="#dbfc79" font-weight="bold">F '+String(frame).padStart(4,'0')+'</text>',
      '<text x="'+(left+cell)+'" y="'+baseline+'" fill="#bdc0cb" text-anchor="end">'+(frame/doc.fps).toFixed(3)+' s</text>')
  }
  return parts.join('')+'</g></svg>'
}
