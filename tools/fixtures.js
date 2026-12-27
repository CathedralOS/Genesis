// Generate only derived files. The workbench itself contains no sample media.
import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {landscape} from './landscapes.js'
import {prism,raster} from '../src/local.js'

const dir='build/atlas/'
mkdirSync(dir,{recursive:true})
mkdirSync('build/fixtures',{recursive:true})
const native=existsSync('build/png/omega-program')
console.log('Generating test media with '+(native?'Prism PNG':'Resvg PNG (optional Prism worker absent)'))

// Known source pixels for EXIF transforms, sampling and decoder tests.
for(const [name,w,h,sampling] of [['quadrants',32,16,'1x1'],['progressive',37,19,'2x2'],['gray',27,17,'2x2']]){
  const colors=['#ff0000','#00ff00','#0000ff','#ffff00']
  const args=['-size',w+'x'+h,'xc:'+colors[0]]
  for(let i=1;i<4;i++){
    const x=i%2*Math.floor(w/2),y=Math.floor(i/2)*Math.floor(h/2)
    args.push('-fill',colors[i],'-draw','rectangle '+x+','+y+' '+(x+Math.floor(w/2)-1)+','+(y+Math.floor(h/2)-1))
  }
  if(name==='gray') args.push('-colorspace','Gray')
  if(name==='progressive') args.push('-interlace','Plane')
  execFileSync('convert',[...args,'-strip','-sampling-factor',sampling,'-quality','96','build/fixtures/'+name+'.jpg'])
}

// A small series of vector character studies. Change the palette, angle and
// skyline in source rather than committing a contact sheet and nine crops.
const skies=['#efa464','#cc5578','#d0edf2','#dc8d53','#5972a2','#916cc8','#80acaf','#f08d75','#66a19c']
const coats=['#ee632d','#961c39','#e4e4d0','#a85631','#384969','#322e5b','#315b64','#631d31','#e6b065']
for(let i=0;i<9;i++){
  const turn=(i%3-1)*12
  const stars=Array.from({length:55},(_,j)=>'<circle cx="'+((j*79+53*i)%418)+'" cy="'+((j*j*23+5*i)%290)+'" r="'+(.6+(j%5)*.27)+'" fill="#fff4db" opacity=".65"/>').join('')
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="418" height="418">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#1c2344"/><stop offset=".7" stop-color="${skies[i]}"/><stop offset="1" stop-color="#ffe0a5"/></linearGradient></defs>
  <rect width="418" height="418" fill="url(#sky)"/>${stars}
  <circle cx="${i%2?323:76}" cy="${85+i*8}" r="${34+i*3}" fill="#fff2cf" opacity=".88"/>
  <path d="M0 281L60 218L93 242L180 198L313 260L383 206L418 246V418H0Z" fill="#4b4664"/>
  <path d="M0 272L94 301L220 260L279 320L418 258V418H0Z" fill="#202036"/>
  <path d="M20 418Q53 309 166 293L174 222H244L253 292Q377 315 398 418" fill="#9a513d"/>
  <g transform="rotate(${turn} 207 172)">
  <path d="M114 222C46 173 145 37 211 51C316 43 316 155 291 241L244 279L176 266Z" fill="#131629"/>
  <path d="M139 145L144 216Q161 269 215 282Q259 270 274 213L272 125Q196 80 139 145" fill="#d78c63"/>
  <path d="M218 128L228 196L213 219L233 215L250 190L268 143L267 215L250 253L216 281L279 248L281 132Z" fill="#ad5c48"/>
  <path d="M151 177Q173 158 195 175M228 174Q252 160 266 174" stroke="#261a24" stroke-width="6" fill="none"/>
  <path d="M159 187L193 185M232 185L264 186" stroke="#291925" stroke-width="4"/>
  <circle cx="178" cy="186" r="5" fill="#211825"/><circle cx="246" cy="186" r="5" fill="#211825"/>
  <path d="M193 238Q215 230 233 237Q213 249 193 238" fill="#823c3c"/>
  <path d="M134 228C77 136 135 55 193 64Q305 44 292 203L266 152L237 106Q216 152 142 164Z" fill="#171627"/>
  <path d="M127 163Q111 78 221 69Q143 88 127 163" fill="#543441"/>
  </g>
  <path d="M0 418L25 351L89 320L61 273L107 245L197 315L302 262L340 297L312 327L394 353L418 418Z" fill="${coats[i]}"/>
  <path d="M68 286L190 338L318 292L216 369L208 418H178L167 362Z" fill="#171827" opacity=".68"/>
  <path d="M24 389L75 353L143 377M260 356L327 331L381 368" stroke="#ffdea4" opacity=".5" stroke-width="5" fill="none"/></svg>`
  const image=await raster(svg)
  writeFileSync(dir+'mara-0'+(i+1)+'.png',native?prism(image):image.asPng())
}
execFileSync('sh',['tools/voices.sh'],{stdio:'inherit'})
execFileSync('sh',['tools/reports.sh'],{stdio:'inherit'})
for(let i=0;i<24;i++) writeFileSync(dir+'a'+(i+1)+'.jpg',await landscape(i))
await import('../samples/pelagia.js')
