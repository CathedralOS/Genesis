import {spawn} from 'node:child_process'
import {createReadStream} from 'node:fs'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {parseArgs} from 'node:util'
import {renderWave} from './audio.js'
import {motion,raster,prism} from './local.js'
import {moviePlan} from './movie.js'
import {svg} from './render.js'

function options(args){
  const field={type:'string',multiple:true}
  const {values,positionals}=parseArgs({args,allowPositionals:true,
    options:{scale:field,isolate:field,silent:{type:'boolean'}}})
  if(values.scale?.length>1 || values.isolate?.length>1) throw Error('Choose one size and one artwork selection')
  if(![0,2].includes(positionals.length) || positionals.some(n=>!/^\d+$/.test(n)))
    throw Error('Provide both FIRST and LAST, or neither')
  const [first,last]=positionals.map(Number)
  return {first,last,scale:Number(values.scale?.[0]??1),isolate:values.isolate?.[0],silent:values.silent}
}

async function encode(plan,sample,wav,file){
  const {view,first,last,audio}=plan
  async function* frames(){
    for(let frame=first;frame<=last;frame++)
      yield prism(await raster(svg(view,frame,sample,undefined,plan)))
  }
  // The only media FFmpeg can read here are generated PNGs and a canonical
  // trimmed PCM file. No project strings are interpreted as paths or filters.
  const args=['-nostdin','-loglevel','error','-f','image2pipe','-framerate',String(view.fps),'-c:v','png','-i','pipe:0',
    ...(audio?['-f','wav','-i',wav,'-c:a','aac','-ar','48000','-b:a','128k']:[]),
    '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=0x'+view.background.slice(1),
    '-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-crf','16','-preset','veryfast','-movflags','+faststart',file]
  const child=spawn('ffmpeg',args,{stdio:['pipe','ignore','pipe']})
  let details=''
  child.stderr.on('data',chunk=>{details=(details+chunk).slice(-2000)})
  const closed=new Promise((resolve,reject)=>{
    child.once('error',reject)
    child.once('close',resolve)
  })
  const [status,input]=await Promise.allSettled([closed,pipeline(frames(),child.stdin)])
  if(status.status==='rejected'){
    if(status.reason.code==='ENOENT') throw Error('MP4 export requires FFmpeg with libx264 and AAC on PATH')
    throw status.reason
  }
  if(input.status==='rejected' && !['EPIPE','ERR_STREAM_PREMATURE_CLOSE'].includes(input.reason.code)) throw input.reason
  if(status.value!==0 || input.status==='rejected') throw Error('MP4 encoding failed. '+details.trim())
}

export async function mp4(doc,args,output){
  const sample=motion(),plan=moviePlan(doc,sample,options(args))
  const dir=await mkdtemp(join(tmpdir(),'genesis-movie-'))
  try{
    const wav=join(dir,'track.wav'),file=join(dir,'movie.mp4')
    if(plan.audio) await writeFile(wav,renderWave(doc,sample,plan.first,plan.last))
    await encode(plan,sample,wav,file)
    await pipeline(createReadStream(file),output)
  }finally{
    await rm(dir,{recursive:true,force:true})
  }
}
