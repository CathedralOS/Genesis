export async function paint(canvas,drawing,x=0,y=0,width=canvas.width,height=canvas.height) {
  const url=URL.createObjectURL(drawing), image=new Image()
  try {
    image.src=url
    await image.decode()
    canvas.getContext('2d').drawImage(image,x,y,width,height)
  } finally {URL.revokeObjectURL(url)}
}

export function encode(canvas) {
  return new Promise((resolve,reject)=>canvas.toBlob(
    blob=>blob?resolve(blob):reject(Error('PNG export failed')),'image/png'
  ))
}

export async function canvasFrame(canvas,drawing) {
  // A transparent frame must replace the previous frame in a reused
  // export canvas. Sheet tiles use paint directly to retain the board.
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height)
  await paint(canvas,drawing)
  return encode(canvas)
}
