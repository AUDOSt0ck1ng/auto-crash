import {encode} from 'uqr'

// A link as a QR code. Always dark on white with its quiet margin, whatever the theme: cameras need that.
export function qrSvg(text:string,label:string){
  const {data,size}=encode(text,{border:4})
  const path=data.map((row,y)=>row.map((on,x)=>on?`M${x} ${y}h1v1h-1z`:'').join('')).join('')
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
}
