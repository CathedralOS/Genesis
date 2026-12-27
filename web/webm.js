// A narrow WebM writer for one constant-rate VP8 track and optional
// 48 kHz Opus. Keep encoded payloads in Blob parts until download.
const bytes=(...values)=>Uint8Array.from(values)
function uint(n,size=1){
  while(n>=256**size) size++
  const out=new Uint8Array(size)
  for(let i=size-1;i>=0;i--){out[i]=n%256;n=Math.floor(n/256)}
  return out
}
function float(n){
  const data=new DataView(new ArrayBuffer(8))
  data.setFloat64(0,n)
  return new Uint8Array(data.buffer)
}
function element(id,...parts){
  const data=parts.map(p=>typeof p==='number'?uint(p):typeof p==='string'?new TextEncoder().encode(p):p)
  const size=data.reduce((sum,p)=>sum+(p.size??p.length),0)
  let width=1
  while(size>=128**width-1) width++
  return new Blob([uint(id),uint(size+128**width,width),...data])
}
const ebml=element(0x1a45dfa3,element(0x4286,1),element(0x42f7,1),element(0x42f2,4),
  element(0x42f3,8),element(0x4282,'webm'),element(0x4287,4),element(0x4285,2))

function tracks({width,height,view:{fps}},audio){
  const video=element(0xae,element(0xd7,1),element(0x73c5,1),element(0x83,1),element(0x86,'V_VP8'),
    element(0x23e383,Math.round(1e9/fps)),element(0xe0,element(0xb0,width),element(0xba,height)))
  if(!audio) return element(0x1654ae6b,video)
  const sound=element(0xae,element(0xd7,2),element(0x73c5,2),element(0x83,2),element(0x86,'A_OPUS'),
    element(0x63a2,audio.header),element(0x56aa,Math.round(audio.skip*1e9/48000)),element(0x56bb,80000000),
    element(0xe1,element(0xb5,float(48000)),element(0x9f,audio.channels)))
  return element(0x1654ae6b,video,sound)
}

function block(packet,base){
  const delta=packet.time-base
  if(delta<0 || delta>32767) throw Error('Invalid WebM packet timing')
  const {sound,key,data,discard}=packet
  const head=bytes(sound?0x82:0x81,delta>>8,delta,key && !discard?128:0)
  if(!discard) return element(0xa3,head,data)
  // DiscardPadding is signed, in nanoseconds. Reserve the sign bit.
  return element(0xa0,element(0xa1,head,data),element(0x75a2,uint(Math.round(discard*1e9/48000),8)))
}

export function webm(plan,video,audio){
  const info=element(0x1549a966,element(0x2ad7b1,1000000),
    element(0x4489,float(plan.count*1000/plan.view.fps)),element(0x4d80,'Genesis'),element(0x5741,'Genesis'))
  const headers=tracks(plan,audio)
  // A fixed-width offset keeps the index pointer the same size after layout.
  const seek=offset=>element(0x114d9b74,element(0x4dbb,element(0x53ab,0x1c53bb6b),element(0x53ac,uint(offset,8))))
  let position=seek(0).size+info.size+headers.size
  const clusters=[],cues=[]
  const packets=[...video,...(audio?.packets??[])].sort((a,b)=>a.time-b.time)
  let blocks=[],base=0
  function finish(){
    if(!blocks.length) return
    const cluster=element(0x1f43b675,element(0xe7,base),...blocks)
    cues.push(element(0xbb,element(0xb3,base),element(0xb7,element(0xf7,1),element(0xf1,position))))
    clusters.push(cluster)
    position+=cluster.size
    blocks=[]
  }
  for(const packet of packets){
    if(!packet.sound && packet.key){
      finish()
      base=packet.time
    }
    blocks.push(block(packet,base))
  }
  finish()
  const segment=element(0x18538067,seek(position),info,headers,...clusters,element(0x1c53bb6b,...cues))
  return new Blob([ebml,segment],{type:'video/webm'})
}
