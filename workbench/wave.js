// Stereo 16-bit, 48 kHz output. RF64 keeps the actual sample and payload
// counts in ds64 once either size no longer fits in RIFF's 32-bit fields.
export function waveHeader(samples){
  const data=4*samples,large=data+36>0xffffffff
  const bytes=new Uint8Array(large?80:44),v=new DataView(bytes.buffer)
  const put=(i,text)=>bytes.set(new TextEncoder().encode(text),i)
  const u32=(i,x)=>v.setUint32(i,x,true)
  put(0,large?'RF64':'RIFF');put(8,'WAVE')
  u32(4,large?0xffffffff:36+data)
  if(large){
    put(12,'ds64');u32(16,28)
    for(const [i,x] of [[20,data+72],[28,data],[36,samples]]) v.setBigUint64(i,BigInt(x),true)
  }
  const f=large?48:12
  put(f,'fmt ');u32(f+4,16);u32(f+12,48000);u32(f+16,192000)
  for(const [i,x] of [[8,1],[10,2],[20,4],[22,16]]) v.setUint16(f+i,x,true)
  put(f+24,'data');u32(f+28,large?0xffffffff:data)
  return new Blob([bytes])
}
export function pcm(sound){
  const v=new DataView(new ArrayBuffer(sound.length*4))
  for(let ch=0;ch<2;ch++){
    const a=sound.getChannelData(ch)
    for(let i=0;i<a.length;i++) v.setInt16(4*i+2*ch,Math.min(1,Math.max(-1,a[i]))*32767,true)
  }
  return new Blob([v])
}
export async function writeWave(total,render,sink,progress,signal){
  await sink.begin(waveHeader(total))
  for(let start=0;start<total;start+=48000*8){
    signal.throwIfAborted()
    const count=Math.min(total-start,48000*8)
    const sound=await render(start,count)
    signal.throwIfAborted()
    await sink.write(pcm(sound))
    progress(start+count)
  }
  signal.throwIfAborted()
  return sink.finish()
}
