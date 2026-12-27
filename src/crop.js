// X and Y travel along the excess source area, so every legal position
// fills the frame even when a replacement changes the aspect ratio.
export const cropDefaults={cropX:50,cropY:50,cropZoom:1}
export const cropTracks=Object.keys(cropDefaults)
export function cropWindow(layer,source){
  const {cropX=50,cropY=50,cropZoom=1}=layer
  const scale=Math.max(layer.width/source.width,layer.height/source.height)*cropZoom
  const w=Math.min(1,layer.width/(source.width*scale))
  const h=Math.min(1,layer.height/(source.height*scale))
  return {scale,w,h,x:(1-w)*cropX/100,y:(1-h)*cropY/100,
    dx:(source.width*scale-layer.width)*(.5-cropX/100),
    dy:(source.height*scale-layer.height)*(.5-cropY/100)}
}
