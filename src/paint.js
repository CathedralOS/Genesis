// Geometry is local to a drawn layer. The same four coordinates describe
// a line or a radial center and a point on its circumference.
export const gradientTracks=['fillLine','strokeLine']
export const paintFor=key=>key==='fillLine'?'fill':key==='strokeLine'?'stroke':null
export const maxStops=8
export const color=value=>typeof value==='string' && /^#[\da-f]{6}$/i.test(value)
const object=value=>value!==null && typeof value==='object' && !Array.isArray(value)
const unit=n=>Number.isFinite(n) && n>=0 && n<=1
const fields=(v,allowed)=>object(v) && Object.keys(v).every(k=>allowed.includes(k))
export function validLine(line){
  return Array.isArray(line) && line.length===4 && line.every(v=>Number.isFinite(v) && Math.abs(v)<=16384) &&
    Math.hypot(line[2]-line[0],line[3]-line[1])>=.01
}
export function validGradient(paint){
  if(!fields(paint,['type','line','stops']) || !['linear','radial'].includes(paint.type) || !validLine(paint.line)) return false
  const stops=paint.stops
  if(!Array.isArray(stops) || stops.length<2 || stops.length>maxStops) return false
  let last=-1
  for(const stop of stops){
    if(!fields(stop,['at','color','opacity']) || !color(stop.color) || !unit(stop.at) ||
       stop.at<=last || ('opacity' in stop && !unit(stop.opacity))) return false
    last=stop.at
  }
  return true
}
export const validPaint=value=>color(value) || validGradient(value)

// Flatten just the colors for an authorized palette. No coordinates,
// stop positions, opacity, gradient type or animation leave the document.
export function paints(layer){
  const values={}
  for(const field of ['fill','stroke']){
    const paint=layer[field]
    if(color(paint)) values[field]=paint
    else if(paint?.stops) paint.stops.forEach((stop,i)=>values[field+':'+i]=stop.color)
  }
  return values
}

// The caller has checked each property against the existing palette.
export function recolor(layer,changes){
  const values={}
  for(const [name,value] of Object.entries(changes)){
    const [field,i]=name.split(':')
    if(i===undefined) values[field]=value
    else{
      values[field]??=structuredClone(layer[field])
      values[field].stops[i].color=value
    }
  }
  return values
}

export function gradientMarkup(id,paint){
  const [x,y,u,v]=paint.line
  const tag=paint.type+'Gradient'
  const coords=paint.type==='linear'?'x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'"':
    'cx="'+x+'" cy="'+y+'" r="'+Math.hypot(u-x,v-y)+'"'
  const stops=paint.stops.map(s=>'<stop offset="'+s.at+'" stop-color="'+s.color+'" stop-opacity="'+(s.opacity??1)+'"/>').join('')
  return '<'+tag+' id="'+id+'" gradientUnits="userSpaceOnUse" '+coords+'>'+stops+'</'+tag+'>'
}

// Interpolating two valid lines can briefly collapse them to a point.
// Use the final stop at that instant in every renderer.
export function svgPaint(layer,prefix){
  const values={},opacity={}
  let defs=''
  for(const field of ['fill','stroke']){
    const paint=layer[field]
    if(!paint?.stops) values[field]=paint??'none'
    else if(!validLine(paint.line)){
      const stop=paint.stops.at(-1)
      values[field]=stop.color
      opacity[field+'-opacity']=stop.opacity??1
    }else{
      const id=prefix+field+'-'+layer.id
      values[field]='url(#'+id+')'
      defs+=gradientMarkup(id,paint)
    }
  }
  return {defs,attrs:{...values,...opacity}}
}
