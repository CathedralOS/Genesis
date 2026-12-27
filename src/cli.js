#!/usr/bin/env node
import {feedback,maxNoteBytes} from './feedback.js'
import {mixBrief,applyMix,maxMix} from './mix.js'
import {mp4} from './mp4.js'
import {addGuides,phrases,passages,setGuides,matchGuides} from './guides.js'
import {timings} from './pace.js'
import {statSync} from 'node:fs'
import {basename} from 'node:path'
import {placeAudio,withoutAudio,renderWave,selectedWave,waveInfo} from './audio.js'
import {parseBatch,batchCsv} from './table.js'
import {prepareTemplate,reviewBatch,maxReply} from './template.js'
import {frameArchive,storedArchive} from './frames.js'
import {maxIncoming,readSequence,placeSequence} from './sequence.js'
import {parseCaptions,captions,subtitle,maxSubtitle} from './captions.js'
import {reframe} from './reframe.js'
import {reviewProposal} from './review.js'
import {outputView} from './output.js'
import {extract,insert} from './transfer.js'
import {scopeOptions,readScope,resolveScope} from './scope.js'
import {parseArgs} from 'node:util'
import {maxFile,checkPixels} from './assets.js'
import {difference,rasterSheet, readInput, normalizeWave, normalizePng, normalizeStill, load, motion, raster, prism} from './local.js'
import {nextPiece} from './split.js'
import {rollBrief,edit,scopedLayers,pace,createGroup,ungroup,placeImage, validate, propose, brief, revision, atFrame} from './document.js'
import {pipeline} from 'node:stream/promises'
import {animation} from './apng.js'
import {previewView,sheetGrid,frameList,proofGrid} from './sheet.js'
import {svg} from './render.js'

function print(value) { console.log(JSON.stringify(value,null,2)) }

async function main([command,file,arg,...rest]) {
  if (!command || command === '--help') {
    console.log('genesis validate FILE\ngenesis guides FILE [--detect [--threshold DBFS] [--gap MS] | --set LIST.json | --clear]\ngenesis align FILE [--timing ID,ID]\ngenesis audio FILE [CLIP.wav] [--trim START_SAMPLE END_SAMPLE | --passage N | --full] [--offset FRAMES] [--gain PERCENT] [--fade-in MS] [--fade-out MS] [--mute | --unmute] [--extend]\ngenesis audio FILE --passages | --brief | --mix REPLY.json | --remove\ngenesis wav FILE [FIRST LAST | --source | --selection]\ngenesis mp4 FILE [FIRST LAST] [--scale 1|0.5|0.25] [--silent] [--isolate ID]\ngenesis template FILE TEMPLATE [--csv]\ngenesis variants FILE TEMPLATE BATCH [--csv | --json | --pick N | --proof FRAME | --png FRAME | --apng FIRST LAST]\ngenesis sequence FILE (FRAMES.zip | PNG...) [--fps N] [--mode hold|loop|bounce] [--reverse] [--offset N] [--start FRAME] [--extend] [--replace ID]\ngenesis frames FILE [FIRST LAST] [--transparent | --isolate ID]\ngenesis captions FILE SUBTITLES [--extend] [--size PX] [--position bottom|center|top] [--fill COLOR]\ngenesis subtitles FILE GROUP srt|vtt\ngenesis reframe FILE WIDTH HEIGHT [--mode fit|fill|width|height|actual] [--anchor NAME] [--zoom PERCENT] [--dx PX] [--dy PX]\ngenesis reframe FILE --plan PLAN.json\ngenesis pace FILE FRAMES [OLD:NEW ...]\ngenesis extract FILE ID\ngenesis insert FILE SOURCE ID [--start FRAME] [--keep-frames] [--x X] [--y Y] [--scale FACTOR]\ngenesis split FILE ID FRAME [NEW_ID]\ngenesis roll FILE FROM (TO | --brief) OUTGOING_IDS INCOMING_IDS\ngenesis group FILE GROUP_ID ID,ID [PIVOT_X PIVOT_Y]\ngenesis ungroup FILE GROUP_ID\ngenesis import FILE (IMAGE.png | IMAGE.jpg) [REPLACE_ID]\ngenesis brief FILE [LAYER | --mask ID | --group ID | --timing ID,ID | --layers ID,ID | --layout ID,ID | --palette ID,ID | --text ID,ID | --captions GROUP]\ngenesis diff FILE PROPOSAL FRAME [SCOPE]\ngenesis review FILE PROPOSAL [SCOPE]\ngenesis feedback FILE PROPOSAL NOTES [SCOPE]\ngenesis pick FILE PROPOSAL N,N [SCOPE]\ngenesis apply FILE PROPOSAL [LAYER | --mask ID | --group ID | --timing ID,ID | --layers ID,ID | --layout ID,ID | --palette ID,ID | --text ID,ID | --captions GROUP]\ngenesis inspect FILE [FRAME]\ngenesis svg|png FILE [FRAME] [--transparent | --isolate ID]\ngenesis sheet FILE [--layer ID | --mask ID | --group ID | --timing ID,ID | --layers ID,ID | --layout ID,ID | --palette ID,ID | --text ID,ID | --captions GROUP] [--cuts | FRAME ...]\ngenesis apng FILE [FIRST LAST] [--transparent | --isolate ID]\nUse - for stdin. Output goes to stdout.')
    return
  }
  const exchange=['brief','apply','review','pick','diff','feedback'].includes(command)
  const notes=command==='feedback'?rest.shift():undefined
  if(command==='feedback' && (!notes || notes.startsWith('--') || [file,arg,notes].filter(s=>s==='-').length>1))
    throw Error('Provide project, proposal and notes files. Use stdin only once.')
  const compareAt=command==='diff'?rest.shift():undefined
  const picks=command==='pick'?rest.shift():undefined
  let scope,output
  if(['svg','png','apng','frames'].includes(command)){
    const {values,positionals}=parseArgs({args:arg===undefined?[]:[arg,...rest],allowPositionals:true,
      options:{transparent:{type:'boolean'},isolate:{type:'string',multiple:true}}})
    if(values.isolate && (values.isolate.length!==1 || values.transparent))
      throw Error('Choose --transparent or one --isolate ID')
    if(positionals.length>(['apng','frames'].includes(command)?2:1) || positionals.some(v=>!/^\d+$/.test(v)))
      throw Error('Provide frame numbers and optional --transparent or --isolate ID')
    output={transparent:values.transparent,isolate:values.isolate?.[0]}
    arg=positionals[0]
    rest=positionals.slice(1)
  }else if(exchange){
    if(command!=='brief' && (!arg || file==='-' && arg==='-')) throw Error('Provide a project and a proposal. Use stdin only once.')
    const args=command==='brief'?[arg,...rest]:rest
    if(['--captions','--text','--mask','--timing','--group','--layers','--layout','--palette'].includes(args[0])){
      if(args.length!==2) throw Error('Provide comma-separated layer IDs')
      scope=readScope({[args[0].slice(2)]:[args[1]]})
    }else{
      if(args.length>1) throw Error('Unexpected arguments')
      scope=args[0]
    }
  }else if(command==='roll'){
    if(rest.length!==3 || !/^\d+$/.test(arg) || rest[0]!=='--brief' && !/^\d+$/.test(rest[0]))
      throw Error('Provide the original cut, new cut and two comma-separated lists of layer IDs')
  }else if(command==='split'){
    if(!arg || !/^\d+$/.test(rest[0]) || rest.length>2) throw Error('Provide a layer ID, split frame and optional new ID')
  }else if(command==='group'){
    if(!arg || ![1,3].includes(rest.length)) throw Error('Provide a group ID, member IDs and optional pivot X and Y')
  }else if(!['sheet','insert','pace','reframe','captions','subtitles','sequence','variants','template','audio','wav','mp4','guides','align'].includes(command)){
    const limit=command==='import'?1:0
    if(rest.length>limit || (command==='validate' && arg!==undefined)) throw Error('Unexpected arguments')
  }
  if(command==='template' || command==='variants'){
    if(!arg || command==='variants' && !rest.length || [file,arg,rest[0]].filter(s=>s==='-').length>1)
      throw Error('Provide project, template and, for variants, a batch. Use stdin only once.')
  }
  const project = await checkPixels(validate(load(file)))
  const doc=output?outputView(project,output):project
  scope=resolveScope(doc,scope)
  if(command==='roll'){
    const selection={from:Number(arg),outgoing:rest[1].split(','),incoming:rest[2].split(',')}
    if(rest[0]==='--brief') return print(await rollBrief(doc,selection))
    return print(edit(doc,[{op:'roll',...selection,to:Number(rest[0])}]))
  }
  if(command==='split') return print(edit(doc,[{op:'split',id:arg,frame:Number(rest[0]),newId:rest[1]??nextPiece(doc.layers,arg)}]))
  if(command==='guides'){
    if(arg===undefined) return print(doc.guides??[])
    if(arg==='--clear' && !rest.length) return print(setGuides(doc,[]))
    if(arg==='--set' && rest.length===1 && !(rest[0]==='-' && file==='-'))
      return print(setGuides(doc,load(rest[0],128*1024)))
    if(arg!=='--detect') throw Error('Choose --set LIST.json, --clear or --detect. Use stdin once.')
    const opts={}
    while(rest.length){
      const key=/^--(gap|threshold)$/.exec(rest.shift())?.[1]
      if(!key || key in opts || !/^-?\d+$/.test(rest[0]))
        throw Error('Use --threshold DBFS or --gap MS once each')
      opts[key]=Number(rest.shift())
    }
    const found=phrases(doc,motion(),opts)
    if(!found.length) throw Error('No sustained sound found. Try a lower threshold.')
    return print(setGuides(doc,addGuides(doc.guides??[],found)))
  }
  if(command==='align'){
    if(arg!==undefined && (arg!=='--timing' || rest.length!==1)) throw Error('Choose --timing ID,ID or omit for the composition')
    const only=arg?{timing:rest[0].split(',')}:undefined
    const roots=only?scopedLayers(doc,only):undefined
    const markers=matchGuides(doc,timings(doc,roots).cuts)
    return print(pace(doc,doc.frames,markers,motion(),only))
  }
  if(command==='audio'){
    const args=arg===undefined?[]:[arg,...rest]
    if(!args.length) throw Error('Provide a WAV file, settings or --remove')
    if(args.length===1 && arg==='--passages'){
      if(!doc.audio) throw Error('Import a WAV recording first')
      const {wav}=doc.audio
      const {rate,length}=waveInfo(wav)
      const ranges=passages(wav,motion()).map(({start,end},i)=>({number:i+1,start,end}))
      return print({rate,length,passages:ranges})
    }
    if(args.length===1 && arg==='--brief') return print(await mixBrief(doc,motion()))
    if(args.length===2 && arg==='--mix'){
      if(file==='-' && rest[0]==='-') throw Error('Use stdin only once')
      return print(await applyMix(doc,load(rest[0],maxMix)))
    }
    if(args.length===1 && args[0]==='--remove') return print(withoutAudio(doc))
    const input=args[0].startsWith('--')?undefined:args.shift()
    if(input==='-' && file==='-') throw Error('Use stdin only once')
    const settings={}
    const fields=new Map([['--gain','gain'],['--offset','offset'],['--fade-in','fadeInMs'],['--fade-out','fadeOutMs']])
    let extend=false,passage
    while(args.length){
      const key=args.shift()
      if(key==='--extend' && !extend) extend=true
      else if(['--trim','--passage','--full'].includes(key)){
        if('trim' in settings || passage!==undefined) throw Error('Choose one source range')
        if(key==='--full') settings.trim=null
        else if(key==='--passage' && /^\d+$/.test(args[0])) passage=Number(args.shift())
        else if(key==='--trim' && /^\d+$/.test(args[0]) && /^\d+$/.test(args[1]))
          settings.trim={start:Number(args.shift()),end:Number(args.shift())}
        else throw Error('Use --trim START_SAMPLE END_SAMPLE or --passage N')
      }
      else if((key==='--mute' || key==='--unmute') && settings.muted===undefined) settings.muted=key==='--mute'
      else if(fields.has(key) && settings[fields.get(key)]===undefined && /^-?\d+$/.test(args[0]))
        settings[fields.get(key)]=Number(args.shift())
      else throw Error('Use each audio setting once with whole numbers for gain, offset and fades')
    }
    const wav=input===undefined?undefined:normalizeWave(readInput(input,maxFile)).toString('base64')
    if(passage!==undefined){
      const source=wav??doc.audio?.wav
      if(!source) throw Error('Import a WAV recording first')
      settings.trim=passages(source,motion())[passage-1]
      if(!settings.trim) throw Error('Unknown passage. List available numbers with audio FILE --passages')
    }
    return print(validate(placeAudio(doc,wav,settings,extend)))
  }
  if(command==='mp4') return mp4(doc,arg===undefined?[]:[arg,...rest],process.stdout)
  if(command==='wav'){
    if(!doc.audio) throw Error('Import a WAV recording first')
    if(arg==='--selection' && !rest.length) return process.stdout.write(selectedWave(doc.audio))
    if(arg==='--source' && !rest.length) return process.stdout.write(waveInfo(doc.audio.wav).bytes)
    if(arg!==undefined && (rest.length!==1 || ![arg,rest[0]].every(v=>/^\d+$/.test(v))))
      throw Error('Provide FIRST LAST, --source or --selection')
    return process.stdout.write(renderWave(doc,motion(),Number(arg??0),Number(rest[0]??doc.frames-1)))
  }
  if(command==='template' || command==='variants'){
    const prepared=await prepareTemplate(doc,load(arg))
    if(command==='template'){
      if(!rest.length) return print(prepared.brief)
      if(rest.length!==1 || rest[0]!=='--csv') throw Error('Choose --csv for a starter table')
      return process.stdout.write(batchCsv(prepared,{base:prepared.brief.base,variants:[{name:'Variant 1',values:{}}]}))
    }
    const [batch,mode,...args]=rest
    const input=parseBatch(prepared.brief,new TextDecoder('utf8',{fatal:true}).decode(readInput(batch,maxReply)))
    if(mode==='--csv' && !args.length) return process.stdout.write(batchCsv(prepared,input))
    const rows=reviewBatch(prepared,input)
    if(mode==='--json' && !args.length) return process.stdout.write(JSON.stringify(input))
    if(![undefined,'--pick','--proof','--png','--apng'].includes(mode) ||
       args.length!==(mode==='--apng'?2:mode?1:0) || !args.every(v=>/^\d+$/.test(v)))
      throw Error('Choose --csv, --json, --pick N, --proof FRAME, --png FRAME or --apng FIRST LAST')
    const [first,last=first]=args.map(Number)
    if(mode==='--pick'){
      if(!rows[first-1]) throw Error('Choose a variant from 1 to '+rows.length)
      return process.stdout.write(JSON.stringify(rows[first-1].doc))
    }
    if(mode && (first>last || last>=doc.frames)) throw Error('Choose frames in the composition')
    const sample=mode && motion()
    if(mode==='--proof'){
      const grid=proofGrid(doc,input.variants.map(r=>r.name),first)
      return process.stdout.write(prism(await rasterSheet(doc,grid,sample,rows)))
    }
    await pipeline(storedArchive(rows.length,async i=>{
      const {doc,filename}=rows[i]
      if(!mode) return [filename+'.genesis.json',Buffer.from(JSON.stringify(doc))]
      const render=async frame=>prism(await raster(svg(doc,frame,sample)))
      if(mode==='--png') return [filename+'.png',await render(first)]
      const parts=[]
      let size=0
      for await(const part of animation(doc,first,last,render)){
        size+=part.length
        if(size>128*1024*1024) throw Error('Animation exceeds 128 MiB. Choose a shorter range.')
        parts.push(part)
      }
      return [filename+'.apng',Buffer.concat(parts)]
    }),process.stdout)
    return
  }
  if(command==='sequence'){
    const field={type:'string',multiple:true},flag={type:'boolean',multiple:true}
    const {values,positionals}=parseArgs({args:arg===undefined?[]:[arg,...rest],allowPositionals:true,
      options:{start:field,fps:field,offset:field,mode:field,reverse:flag,extend:flag,replace:field}})
    if(!positionals.length || positionals.length>256) throw Error('Provide one Genesis ZIP or 2–256 numbered PNGs')
    const opts={}
    for(const [key,list] of Object.entries(values)){
      if(list.length!==1 || list[0]==='') throw Error('Choose one value for '+key)
      opts[key]=['fps','offset','start'].includes(key)?Number(list[0]):list[0]
    }
    if(opts.replace && opts.start!==undefined) throw Error('Replacement keeps the original layer timing')
    const files=positionals.map(path=>{
      if(path==='-'){
        if(file==='-' || positionals.length!==1) throw Error('Use standard input once for a ZIP or the document')
        return {name:'frames.zip',size:0,read:()=>readInput('-',maxIncoming)}
      }
      const stat=statSync(path)
      if(!stat.isFile()) throw Error('Choose regular files')
      return {name:basename(path),size:stat.size,read:()=>readInput(path,positionals.length===1?maxIncoming:maxFile)}
    })
    const clip=await readSequence(files,normalizePng)
    return print(placeSequence(doc,clip,opts).doc)
  }
  if(command==='captions'){
    if(!arg || file==='-' && arg==='-') throw Error('Provide a subtitle file. Use stdin only once.')
    const field={type:'string',multiple:true}
    const {values}=parseArgs({args:rest,options:{size:field,position:field,fill:field,extend:{type:'boolean',multiple:true}}})
    if(Object.values(values).some(list=>list.length!==1)) throw Error('Use each caption setting once')
    const text=new TextDecoder('utf8',{fatal:true}).decode(readInput(arg,maxSubtitle))
    const cues=parseCaptions(text,doc.fps,motion())
    const result=captions(doc,cues,{size:values.size?Number(values.size[0]):undefined,
      position:values.position?.[0],fill:values.fill?.[0],extend:values.extend?.[0]})
    return print(result.doc)
  }
  if(command==='subtitles'){
    if(rest.length!==1) throw Error('Provide a text group ID and srt or vtt')
    return process.stdout.write(subtitle(doc,arg,rest[0],motion()))
  }
  if(command==='reframe'){
    if(arg==='--plan'){
      if(rest.length!==1 || file==='-' && rest[0]==='-') throw Error('Provide one plan. Use stdin only once.')
      return print(reframe(doc,load(rest[0],256*1024)))
    }
    const height=rest.shift()
    if(![arg,height].every(v=>/^\d+$/.test(v))) throw Error('Provide width and height or --plan FILE')
    const field={type:'string',multiple:true}
    const args=[]
    for(let i=0;i<rest.length;i++){
      const name=rest[i]
      if(['--dx','--dy'].includes(name) && /^-(?:\d|\.)/.test(rest[i+1])) args.push(name+'='+rest[++i])
      else args.push(name)
    }
    const {values}=parseArgs({args,options:{mode:field,anchor:field,zoom:field,dx:field,dy:field}})
    const base={}
    for(const [key,entries] of Object.entries(values)){
      if(entries.length!==1 || !entries[0].trim()) throw Error('Provide one value for '+key)
      base[key]=['mode','anchor'].includes(key)?entries[0]:Number(entries[0])
    }
    return print(reframe(doc,{reframe:1,width:Number(arg),height:Number(height),base}))
  }
  if(command==='pace'){
    if(!/^\d+$/.test(arg) || rest.some(pair=>!/^\d+:\d+$/.test(pair))) throw Error('Provide a frame count and optional OLD:NEW marker pairs')
    return print(pace(doc,Number(arg),rest.map(pair=>pair.split(':').map(Number)),motion()))
  }
  if(command==='extract') return print(extract(doc,arg))
  if(command==='insert'){
    if(!arg || !rest.length || arg==='-' && file==='-') throw Error('Provide project, source and ID. Use stdin only once.')
    const numeric={type:'string',multiple:true}
    const {values}=parseArgs({args:rest.slice(1),options:{
      start:numeric,x:numeric,y:numeric,scale:numeric,'keep-frames':{type:'boolean'}
    }})
    const options={keepFrames:values['keep-frames']}
    for(const key of ['start','x','y','scale']){
      const raw=values[key]
      if(!raw) continue
      if(raw.length!==1 || !raw[0].trim() || !Number.isFinite(Number(raw[0]))) throw Error('Provide one number for '+key)
      options[key]=Number(raw[0])
    }
    const source=await checkPixels(validate(load(arg)))
    return print(insert(doc,source,rest[0],motion(),options).doc)
  }
  if(command==='group'){
    const pivot=rest.length===3?rest.slice(1).map(v=>v.trim()?Number(v):NaN):undefined
    return print(createGroup(doc,arg,rest[0].split(','),{pivot}))
  }
  if(command==='ungroup') return print(ungroup(doc,arg))
  if(command==='sheet'){
    const {values,positionals}=parseArgs({args:arg===undefined?[]:[arg,...rest],allowPositionals:true,
      options:{...scopeOptions,cuts:{type:'boolean'}}})
    const view=previewView(doc,resolveScope(doc,readScope(values)))
    const frames=positionals.length?frameList(positionals.join(',')):undefined
    const grid=sheetGrid(view,frames,values.cuts)
    process.stdout.write(prism(await rasterSheet(view,grid,motion())))
    return
  }
  if(command==='import'){
    if(!arg || file==='-' && arg==='-') throw Error('Provide a PNG or JPEG file and use stdin for at most one input')
    const png=normalizeStill(readInput(arg,maxFile))
    return print(await checkPixels(placeImage(doc,png.toString('base64'),rest[0])))
  }
  if (command === 'brief') return print(await brief(doc,scope))
  if (command === 'validate') return print({valid:true,base:await revision(doc),layers:doc.layers.length})
  if(command==='diff'){
    if(!/^\d+$/.test(compareAt) || Number(compareAt)>=doc.frames || scope?.palette && Number(compareAt)!==0)
      throw Error('Choose one frame in range. Palette comparisons use frame 0.')
    const sample=motion()
    const next=await propose(doc,load(arg,4*1024*1024),scope,sample)
    const render=scene=>raster(svg(previewView(scene,scope,doc),Number(compareAt),sample))
    process.stdout.write(difference(await render(doc),await render(next)))
    return
  }
  if(command==='feedback')
    return print(await feedback(doc,load(arg,4*1024*1024),load(notes,maxNoteBytes),scope,scope?.timing?motion():undefined))
  if(command==='review' || command==='pick'){
    const patch=load(arg,4*1024*1024)
    const review=await reviewProposal(doc,patch,scope,scope?.timing?motion():undefined)
    if(command==='review') return print({base:patch.base,items:review.items})
    if(!picks || !/^[1-9]\d*(,[1-9]\d*)*$/.test(picks)) throw Error('Provide comma-separated edit numbers')
    const selected=await review.select(picks.split(',').map(Number))
    return console.log(JSON.stringify(selected.patch))
  }
  if (command === 'apply') return print(await propose(doc,load(arg,4*1024*1024),scope,scope?.timing?motion():undefined))
  if (command === 'apng' || command==='frames') {
    if (arg !== undefined && !rest.length) throw Error('Provide both FIRST and LAST, or neither')
    const sample=motion()
    const encode=async frame=>prism(await raster(svg(doc,frame,sample)))
    const stream=command==='frames'?frameArchive:animation
    await pipeline(stream(doc,Number(arg??0),Number(rest[0]??doc.frames-1),encode),process.stdout)
    return
  }
  if (!['inspect','svg','png'].includes(command)) throw Error('Unknown command')
  const sample = motion()
  const frame = Number(arg ?? 0)
  if (command === 'inspect') return print({frame,layers:atFrame(doc,frame,sample)})
  const drawing = svg(doc,frame,sample)
  if (command === 'svg') return console.log(drawing)
  process.stdout.write(prism(await raster(drawing)))
}
main(process.argv.slice(2)).catch(error => {
  console.error(JSON.stringify({error:error.message}))
  process.exitCode = 1
})
