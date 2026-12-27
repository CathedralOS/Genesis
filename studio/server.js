import {createServer} from 'node:http'
import {readFileSync,createReadStream,lstatSync,writeFileSync} from 'node:fs'
import {join,dirname,extname} from 'node:path'
import {mediaPath} from './project.js'

const types={'.wav':'audio/wav','.mp3':'audio/mpeg','.flac':'audio/flac','.ogg':'audio/ogg','.m4a':'audio/mp4','.mp4':'video/mp4','.webm':'video/webm','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg'}
export function serve(file,read,hash,commit,build='Library-live'){
  const port=Number(process.env.PORT||4173)
  const html=readFileSync(new URL('../build/'+build+'.html',import.meta.url))
  const server=createServer(async(req,res)=>{
    function send(status,body){res.writeHead(status);res.end(body)}
    const {method,url,headers}=req
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    try{
      if(!['127.0.0.1:'+port,'localhost:'+port].includes(headers.host)) return send(403)
      if(url==='/'&&method==='GET'){
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return send(200,html)
      }
      if(!file) return send(404)
      const media=url.startsWith('/media/')&&url.slice(7)
      if(url!=='/project'&&!mediaPath.test(media)) return send(404)
      const path=media&&join(dirname(file),media)
      if(method==='GET'&&media){
        if(!read().split('\n').some(s=>s.startsWith('media ')&&s.endsWith(' '+media))) return send(404)
        const stat=lstatSync(path)
        if(!stat.isFile()) return send(404)
        res.setHeader('Content-Type',types[extname(media).toLowerCase()])
        res.setHeader('Cache-Control','private, max-age=86400, immutable')
        let start=0,end=stat.size-1
        if(headers.range){
          const m=/^bytes=(\d+)-(\d*)$/.exec(headers.range)
          if(!m||+m[1]>end) return send(416)
          start=+m[1]
          if(m[2]) end=Math.min(end,+m[2])
          if(end<start) return send(416)
          res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+stat.size)
        }
        res.setHeader('Accept-Ranges','bytes')
        res.setHeader('Content-Length',end-start+1)
        res.writeHead(headers.range?206:200)
        createReadStream(path,{start,end}).on('error',()=>res.destroy()).pipe(res)
        return
      }
      if(method==='GET'){
        const text=read(),tag='"'+hash(text)+'"'
        res.setHeader('ETag',tag)
        res.setHeader('Content-Type','text/plain; charset=utf-8')
        return headers['if-none-match']===tag?send(304):send(200,text)
      }
      if(method!=='PUT'||headers.origin!=='http://'+headers.host||headers['x-genesis']!=='1') return send(403)
      if(media&&!/^m[a-f0-9]{32}\./.test(media)) return send(400)
      const chunks=[]
      let length=0
      for await(const chunk of req){
        length+=chunk.length
        if(length>(media?268435456:8000000)) return send(413)
        chunks.push(chunk)
      }
      if(media) writeFileSync(path,Buffer.concat(chunks),{flag:'wx'})
      else{
        commit(headers['if-match']?.slice(1,-1),new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
        res.setHeader('ETag','"'+hash(read())+'"')
      }
      send(204)
    }catch(e){send(method==='GET'?404:409,e.message)}
  })
  server.listen(port,'127.0.0.1',()=>console.log('Genesis live at http://127.0.0.1:'+port+' · '+file))
}
