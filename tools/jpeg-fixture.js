import {execFileSync} from 'node:child_process'

// Known source pixels for EXIF transforms, sampling and decoder tests.
const formats={quadrants:[32,16,'1x1'],progressive:[37,19,'2x2'],gray:[27,17,'2x2']}
export function jpegFixture(name){
  const [w,h,sampling]=formats[name]
  const colors=['#ff0000','#00ff00','#0000ff','#ffff00']
  const args=['-size',w+'x'+h,'xc:'+colors[0]]
  for(let i=1;i<4;i++){
    const x=i%2*Math.floor(w/2),y=Math.floor(i/2)*Math.floor(h/2)
    args.push('-fill',colors[i],'-draw','rectangle '+x+','+y+' '+(x+Math.floor(w/2)-1)+','+(y+Math.floor(h/2)-1))
  }
  if(name==='gray') args.push('-colorspace','Gray')
  if(name==='progressive') args.push('-interlace','Plane')
  return execFileSync('convert',[...args,'-strip','-sampling-factor',sampling,'-quality','96','jpg:-'])
}
