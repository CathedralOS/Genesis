import {layerRange,validate} from './document.js'
import {availableGroup,groupMembers} from './group.js'
import {convertTimes} from './motion.js'
export {convertTimes}

export const maxSubtitle=512*1024

const pad=(n,width=2)=>String(n).padStart(width,'0')
export function timestamp(ms,vtt=false){
  return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+
    pad(Math.floor(ms/1000)%60)+(vtt?'.':',')+pad(ms%1000,3)
}
function clock(value,vtt){
  const match=(vtt?/^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/:/^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/).exec(value)
  if(!match || Number(match[1]??0)>99) throw Error('Invalid timestamp or unsupported cue settings')
  return ((Number(match[1]??0)*60+Number(match[2]))*60+Number(match[3]))*1000+Number(match[4])
}
function wording(text){
  if(typeof text!=='string' || text.length>512 || text.split('\n').length>32 || /[\x00-\x09\x0b-\x1f]/.test(text)
    || !text.isWellFormed() || text.split('\n').some(line=>!line.trim()))
    throw Error('Use up to 32 nonempty lines and 512 characters')
  if(text.includes('-->')) throw Error('Separate each cue with a blank line')
  return text
}
function check(cues){
  if(!Array.isArray(cues) || !cues.length || cues.length>255) throw Error('Use 1 to 255 captions')
  let previous=0
  for(const [i,{start,end,text}] of cues.entries()){
    const label='Caption '+(i+1)+' · '
    if(!Number.isInteger(start) || !Number.isInteger(end) || start<0 || end<=start)
      throw Error(label+'Choose at least one frame after rounding')
    if(end>65536) throw Error(label+'Exceeds the 65536-frame limit')
    if(start<previous) throw Error(label+'Cues must be in order without overlap')
    try{wording(text)}catch(error){throw Error(label+error.message)}
    previous=end
  }
}

const entities={amp:'&',lt:'<',gt:'>',nbsp:'\u00a0',lrm:'\u200e',rlm:'\u200f'}
export function parseCaptions(input,fps,sample){
  const blocks=[]
  let block=[]
  for(const line of input.replace(/^\uFEFF/,'').split(/\r\n?|\n/)){
    if(/^[ \t]*$/.test(line)){
      if(block.length) blocks.push(block)
      block=[]
    }else block.push(line)
    if(blocks.length>256) throw Error('Import up to 255 captions at a time')
  }
  if(block.length) blocks.push(block)
  const vtt=blocks[0]?.length===1 && /^WEBVTT[ \t]*$/.test(blocks[0][0])
  if(vtt) blocks.shift()
  if(!blocks.length) throw Error('No captions found')
  if(blocks.length>255) throw Error('Import up to 255 captions at a time')
  const times=[],texts=[]
  for(const [i,lines] of blocks.entries()){
    try{
      if(/^\d+[ \t]*$/.test(lines[0])) lines.shift()
      const timing=lines.shift()??''
      if(timing.length>128) throw Error('Use plain timestamps')
      const parts=timing.trim().split(/[ \t]+-->[ \t]+/)
      if(parts.length!==2) throw Error('Expected plain SRT or WebVTT timing')
      const [start,end]=parts.map(v=>clock(v,vtt))
      if(start>=end) throw Error('The end time must follow the start')
      if(start<times.at(-1)) throw Error('Cues must be in order without overlap')
      let text=wording(lines.join('\n'))
      if(vtt?text.includes('<'):/<[^>]*>|\{\\/.test(text))
        throw Error('Use plain text without subtitle markup')
      if(vtt){
        if(/&(?!(?:amp|lt|gt|nbsp|lrm|rlm);)/.test(text)) throw Error('Unsupported WebVTT escape')
        text=text.replace(/&(\w+);/g,(_,key)=>entities[key])
      }
      times.push(start,end)
      texts.push(text)
    }catch(error){throw Error('Caption '+(i+1)+' · '+error.message)}
  }
  const frames=convertTimes(times,1000,fps,sample)
  const cues=texts.map((text,i)=>({start:frames[2*i],end:frames[2*i+1],text}))
  check(cues)
  return cues
}

export function trackOptions(doc){
  return doc.layers.filter(group=>availableGroup(doc,group) && groupMembers(doc,group).every(l=>l.type==='text'))
}
export function trackCues(doc,id){
  const group=trackOptions(doc).find(l=>l.id===id)
  if(!group) throw Error('Choose a visible, unlocked group containing only visible, unlocked text')
  return groupMembers(doc,group).map(l=>{
    const {first,last}=layerRange(l,doc.frames)
    return {id:l.id,start:first,end:last+1,text:l.text}
  }).sort((a,b)=>a.start-b.start)
}
export function subtitle(doc,id,format,sample){
  if(!['srt','vtt'].includes(format)) throw Error('Choose srt or vtt')
  const vtt=format==='vtt'
  const cues=trackCues(doc,id)
  check(cues)
  const {first,last}=layerRange(doc.layers.find(l=>l.id===id),doc.frames)
  if(cues[0].start<first || cues.at(-1).end>last+1) throw Error('The group cuts off one or more captions. Extend its range first.')
  const times=convertTimes(cues.flatMap(c=>[c.start,c.end]),doc.fps,1000,sample)
  return (vtt?'WEBVTT\n\n':'')+cues.map(({text},i)=>{
    if(vtt) text=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    else if(/<[^>]*>|\{\\/.test(text)) throw Error('Remove subtitle markup before SRT export')
    return (vtt?'':(i+1)+'\n')+timestamp(times[2*i],vtt)+' --> '+timestamp(times[2*i+1],vtt)+'\n'+text
  }).join('\n\n')+'\n'
}

export function captionSize(doc){
  return Math.max(1,Math.round(Math.min(doc.width/26,doc.height/17)))
}
function unused(ids,stem){
  if(!ids.has(stem)) return stem
  for(let n=2;;n++) if(!ids.has(stem+'-'+n)) return stem+'-'+n
}

// A cue's end is exclusive. Genesis layer spans include their last frame.
// Text and timing changes retain existing layers' local transforms and keys.
export function captions(doc,cues,{group,extend=false,size=captionSize(doc),position='bottom',fill='#ffffff'}={}){
  check(cues)
  const frames=Math.max(doc.frames,cues.at(-1).end)
  if(frames>doc.frames && !extend) throw Error('Needs '+frames+' frames. Extend the composition to fit.')
  const ids=new Set(doc.layers.map(l=>l.id))
  const id=group??unused(ids,'captions')
  const track=group?trackOptions(doc).find(l=>l.id===group):null
  if(group!==undefined && !track) throw Error('Choose an unlocked, visible text group')
  const old=new Map(track?groupMembers(doc,track).map(l=>[l.id,l]):[])
  if(doc.layers.length-old.size+cues.length+(track?0:1)>256)
    throw Error('Only '+Math.max(0,256-doc.layers.length+old.size-(track?0:1))+' captions fit in this project')
  if(!['bottom','top','center'].includes(position)) throw Error('Choose bottom, center or top')
  const updates=new Map(),added=[],members=[]
  const x=doc.width/2,y=position==='top'?doc.height*.08+size:position==='bottom'?doc.height*.91:doc.height/2+size*.33
  for(const [i,{id:key,start,end,text}] of cues.entries()){
    if(track){
      const {first,last}=layerRange(track,frames)
      if(start<first || end>last+1) throw Error('Caption '+(i+1)+' falls outside its group range')
    }
    if(key!==undefined){
      if(!old.has(key) || updates.has(key)) throw Error('Choose each original caption once')
      const layer=old.get(key)
      const range=layerRange(layer,frames)
      const sameTime=range.first===start && range.last===end-1
      const next=text===layer.text?layer:{...layer,text}
      updates.set(key,sameTime?next:{...next,span:{...layer.span,first:start,last:end-1}})
      members.push(key)
      continue
    }
    const next=unused(ids,id.slice(0,52)+'-'+pad(i+1,3))
    ids.add(next)
    const rise=(text.split('\n').length-1)*size*1.15
    const base=y-rise*(position==='top'?0:position==='bottom'?1:.5)
    const layer={id:next,type:'text',x,y:base,text,size,fill,align:'center',lineHeight:1.15,weight:700,
      stroke:'#0a0d18',strokeWidth:size*.04,span:{first:start,last:end-1}}
    members.push(next)
    added.push(layer)
  }
  const controller=track?{...track,members}:{id,type:'group',name:'Captions',members,pivot:[x,y],x,y}
  const layers=doc.layers.flatMap(l=>l===track?[...added,controller]:old.has(l.id)?updates.get(l.id)??[]:l)
  if(!track) layers.push(...added,controller)
  return {doc:validate({...doc,frames,layers}),id,members}
}
