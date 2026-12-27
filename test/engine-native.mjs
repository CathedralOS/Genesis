import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {streams} from '../src/motion.js'
const wasm=streams(readFileSync('build/engine/genesis.wasm'))
const worker='build/engine-native/omega-program'+(process.platform==='win32'?'.exe':'')
test('native and WASI engines return identical pixels, transforms and failure codes',()=>{
  const bytes=Uint8Array.from({length:311*119*4},(_,i)=>(i*43+81)%256)
  for(const [header,payload] of [
    [[3,122,108,74],[bytes]],[[4,37,0,0],[bytes,bytes.slice().reverse()]],
    [[12,0,0,0],[bytes]],
    [[13,311,119,16+Math.ceil(311*119*13/4)*4],[bytes,bytes,new Uint8Array(Math.ceil(311*119*5/4)*4),
      new Uint8Array(new Uint32Array([32,0,0xff1080ef,5,2,5,309,117,24,1,0,6,20,10,24,2,0,9,180,71]).buffer)]],
    [[5,311,119,6],[bytes,new Uint8Array(bytes.length)]],
    [[7,24,3,40,26,0],[]],[[7,24,3,40,100,0],[]],[[8,300,700,120,555,0],[]],
    [[9,10,15,20,9,1],[]],[[10,10,15,20,12,0],[]],[[11,10,15,20,8,1],[]]
  ]){
    const body=Buffer.concat([Buffer.from(new Uint32Array(header).buffer),...payload])
    const input=Buffer.alloc(body.length+4)
    input.writeUInt32LE(body.length);body.copy(input,4)
    const result=execFileSync(worker,[],{input})
    assert.ok(result.equals(wasm(input,Buffer.alloc(body.length))),'mismatch on operation '+header[0])
  }
})
test('headless frame inspection agrees across runtimes on both sides of a cut',()=>{
  for(const t of [0,6,59,60,119,120,239]){
    const inspect=mode=>execFileSync(process.execPath,['studio/cli.js','frame','samples/observatory.genesis','film',String(t)],
      {encoding:'utf8',env:{...process.env,GENESIS_ENGINE:mode}})
    const plan=inspect('native')
    assert.equal(plan,inspect('wasm'))
    assert.match(plan,t<120?/picture blue /:/picture amber /)
    assert.match(plan,t%120<60?/picture ridge /:/picture dusk /)
    if(t===6) assert.match(plan,/audio line-1.wav/)
  }
})

test('native filter streams raw RGBA frames through the editor kernels with no framing bytes',()=>{
  const w=137,h=127,size=w*h*4
  const frames=Buffer.alloc(size*4)
  for(let i=0;i<frames.length;i++)frames[i]=i<size&&i%4===3?255:(i*37+3)%256
  const dimensions=[String(w),String(h)]
  for(const [args,header] of [
    [['grade',...dimensions,'113','106','68'],[3,113,106,68]],
    [['blur',...dimensions,'5'],[5,w,h,5]],
    [['mask',...dimensions],[12,0,0,0]]
  ]){
    const output=execFileSync(worker,args,{input:frames})
    assert.equal(output.length,frames.length)
    for(let start=0;start<frames.length;start+=size){
      const bytes=16+(header[0]===5?2:1)*size
      const packet=Buffer.alloc(bytes+4)
      packet.writeUInt32LE(bytes)
      Buffer.from(new Uint32Array(header).buffer).copy(packet,4)
      frames.copy(packet,20,start,start+size)
      const expected=wasm(packet,Buffer.alloc(bytes))
      assert.equal(expected.readUInt32LE(),0)
      assert.ok(expected.subarray(16,16+size).equals(output.subarray(start,start+size)),args[0]+' at '+start)
    }
  }
})
test('native filter rejects invalid dimensions, extra arguments and partial frames',()=>{
  const fails=(args,code)=>assert.throws(()=>execFileSync(worker,args.split(' '),{input:Buffer.from([1,2])}),
    error=>error.status===code&&error.stdout.length===0)
  for(const bad of ['blur 8193 1 5','mask 1 2 extra','mask 1.0 1','grade 1 1 100 0','grade 1 1 100 100 201','blur 1 1 61','bad']) fails(bad,2)
  fails('mask 1 1',4)
})
