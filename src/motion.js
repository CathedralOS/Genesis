// Minimal in-memory WASI streams. The module has no filesystem or network.
export const intervalMode=65535, lineMode=65534, rateMode=65533, cutMode=65532, sequenceMode=65531, phraseMode=65530, passageMode=65528
export function streams(wasm) {
  const module = new WebAssembly.Module(wasm)
  function run(input,output){
    let read = 0, written = 0
    const { exports } = new WebAssembly.Instance(module, { wasi_snapshot_preview1: {
      fd_read: (fd, v, n, size) => io(fd, v, n, size, true),
      fd_write: (fd, v, n, size) => io(fd, v, n, size, false)
    }})
    function io(fd, v, n, size, reading) {
      if (fd !== (reading ? 0 : 1) || n !== 1) throw Error('Unexpected stream')
      const mem = new DataView(exports.memory.buffer)
      const start = mem.getUint32(v, true), len = mem.getUint32(v+4, true)
      const count = reading ? Math.min(len, input.length - read) : len
      const bytes = new Uint8Array(mem.buffer, start, count)
      if (reading) {
        bytes.set(input.subarray(read, read+count))
        read += count
      } else {
        output.set(bytes, written)
        written += count
      }
      mem.setUint32(size, count, true)
      return 0
    }
    exports._start()
    if (written !== output.length || read !== input.length) throw Error('Incomplete Omega batch')
    return output
  }
  return run
}

export function sampler(wasm) {
  const run=streams(wasm)
  // One stream per PCM range. Keep 32-bit positions separate from
  // the u16 command so a full recording can exceed 65535 samples.
  function pcm(bytes,channels,gain,rate,fadeInMs,fadeOutMs,start,length){
    const input=new Uint8Array(24+bytes.length),data=new DataView(input.buffer)
    for(const [i,n] of [channels,gain,rate,65529,fadeInMs,fadeOutMs].entries())
      data.setUint16(2*i,n,true)
    data.setUint32(12,start,true)
    data.setUint32(16,length,true)
    data.setUint32(20,bytes.length/(2*channels),true)
    input.set(bytes,24)
    return run(input,new Uint8Array(bytes.length))
  }
  function sample(segments){
    if (!segments.length) return []
    const input = new Uint8Array(segments.length * 12)
    const output = new Uint8Array(segments.length * 2)
    const args = new DataView(input.buffer)
    segments.forEach(([frame, first, last, mode, rise=0, fall=0], i) => {
      for (const [k, n] of [frame, first, last, mode, rise, fall].entries())
        args.setUint16(i*12 + k*2, n, true)
    })
    run(input,output)
    const results = new DataView(output.buffer)
    return segments.map((segment,i)=>{
      const value=results.getUint16(i*2,true)
      return segment[3]===rateMode || segment[3]===cutMode || segment[3]===sequenceMode || segment[3]===phraseMode || segment[3]===passageMode?value:value/65535
    })
  }
  sample.pcm=pcm
  return sample
}

// Whole seconds stay exact. Only send the remainder through Omega, so even
// the boundary after the last possible frame (65536) fits the u16 protocol.
export function convertTimes(times,from,to,sample){
  const ticks=sample(times.map(t=>[t%from,from,to,rateMode]))
  return times.map((t,i)=>Math.floor(t/from)*to+ticks[i])
}
