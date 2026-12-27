// An independent RIFF writer, including an odd-length metadata chunk and pad.
export function recording({channels=1,rate=8000,length=rate,meta=false}={}){
  const n=length*channels*2,at=meta?56:44
  const wav=Buffer.alloc(n+at)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length-8,4)
  wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20)
  wav.writeUInt16LE(channels,22)
  wav.writeUInt32LE(rate,24)
  wav.writeUInt32LE(2*rate*channels,28)
  wav.writeUInt16LE(2*channels,32)
  wav.writeUInt16LE(16,34)
  if(meta){
    wav.write('JUNK',36)
    wav.writeUInt32LE(3,40)
    wav.write('abc',44)
  }
  wav.write('data',at-8)
  wav.writeUInt32LE(n,at-4)
  for(let i=0;i<n;i+=2) wav.writeInt16LE(((i*127+43)%65536)-32768,at+i)
  return wav
}

// Intervals are half-open, in hundredths of a second. Write only to
// the last channel so stereo detection must inspect both channels.
export function bursts(intervals,{rate=8000,channels=1,length=rate*6}={}){
  const bytes=recording({channels,rate,length})
  bytes.fill(0,44)
  for(const [begin,end,peak=10000] of intervals){
    for(let n=Math.round(begin*rate/100);n<Math.round(end*rate/100);n++)
      bytes.writeInt16LE(peak,44+2*(n*channels+channels-1))
  }
  return bytes
}
