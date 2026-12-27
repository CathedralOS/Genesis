import {readFileSync} from 'node:fs'

// Synthetic red, green, blue and yellow quadrants encoded with ImageMagick.
// The three files sample 4:4:4, odd-size progressive 4:2:0 and grayscale.
export const jpeg=name=>readFileSync(new URL('../build/fixtures/'+name+'.jpg',import.meta.url))

export function oriented(tag){
  const bytes=jpeg('quadrants')
  const app=Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex')
  app.writeUInt16LE(tag,28)
  const note=Buffer.from('private comment')
  return Buffer.concat([bytes.subarray(0,2),app,Buffer.of(255,254,0,note.length+2),note,bytes.subarray(2)])
}
