// Only the viewer needs a persistent decoder. All other movie references share
// a small poster. Decode at most two visible files at once, even across panels.
export async function probe(src,isVideo){
  const el=isVideo?document.createElement('video'):new Image()
  try{
    const loaded=new Promise((ok,fail)=>{
      const timeout=setTimeout(()=>fail(Error('Media timed out')),20000)
      el.onerror=()=>{clearTimeout(timeout);fail(Error('Cannot decode media'))}
      el[isVideo?'onloadeddata':'onload']=()=>{clearTimeout(timeout);ok()}
    })
    el.muted=true
    el.playsInline=true
    el.src=src
    await loaded
    if(!isVideo) return {}
    if(!Number.isFinite(el.duration)||el.duration<=0) throw Error('Expected a finite movie')
    // loadeddata may fire before Chromium has painted the first frame.
    await new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('Cannot seek movie')),10000)
      el.onseeked=()=>{clearTimeout(timer);ok()}
      el.onerror=()=>{clearTimeout(timer);fail(Error('Cannot read movie frame'))}
      el.currentTime=Math.min(.2,el.duration/2)
    })
    const canvas=document.createElement('canvas')
    canvas.width=320
    canvas.height=180
    const scale=Math.max(320/el.videoWidth,180/el.videoHeight)
    const w=el.videoWidth*scale,h=el.videoHeight*scale
    canvas.getContext('2d').drawImage(el,(320-w)/2,(180-h)/2,w,h)
    return {duration:el.duration,poster:canvas.toDataURL('image/jpeg',.82)}
  }finally{
    el.removeAttribute('src')
    if(isVideo) el.load()
  }
}

export function posters(url){
  const cache=new Map(),waiting=new Set(),pending=new Map()
  let active=0,version=0
  function remember(file,poster){
    cache.set(file,poster)
    if(cache.size>256) cache.delete(cache.keys().next().value)
  }
  function drain(){
    while(waiting.size&&active<2){
      const el=waiting.values().next().value
      waiting.delete(el)
      if(!el.isConnected) continue
      const file=el.dataset.file
      if(cache.has(file)){el.image.src=cache.get(file);continue}
      let promise=pending.get(file)
      if(!promise){
        const current=version
        active++
        promise=probe(url(file),true).then(({poster})=>{
          if(version===current) remember(file,poster)
          return poster
        }).finally(()=>{
          active--
          if(version===current) pending.delete(file)
          drain()
        })
        pending.set(file,promise)
      }
      promise.then(result=>el.image.src=result,()=>el.image.alt='Unavailable')
    }
  }
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const el=entry.target.parentElement
      if(!el||!el.isConnected) continue
      if(entry.isIntersecting) waiting.add(el)
      else waiting.delete(el)
    }
    drain()
  },{rootMargin:'100px'})
  customElements.define('movie-poster',class extends HTMLElement{
    connectedCallback(){
      this.image=new Image()
      this.image.alt=''
      this.replaceChildren(this.image)
      if(cache.has(this.dataset.file)) this.image.src=cache.get(this.dataset.file)
      else observer.observe(this.image)
    }
    disconnectedCallback(){observer.unobserve(this.image);waiting.delete(this)}
  })
  return {remember,clear(){version++;cache.clear();waiting.clear();pending.clear()}}
}
