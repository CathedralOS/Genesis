import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const port=Number(process.env.PORT || 4173)
createServer(async (req,res)=>{
  if(req.url!=='/' || req.method!=='GET') return res.writeHead(404).end()
  try {
    const page=await readFile(new URL('../build/Layers.html',import.meta.url))
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end(page)
  } catch {
    res.writeHead(503).end('Run npm run build to create build/Layers.html')
  }
}).listen(port,'127.0.0.1',()=>console.log('Genesis on port '+port))
