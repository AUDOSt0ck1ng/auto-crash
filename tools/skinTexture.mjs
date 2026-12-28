import sharp from 'sharp'

// Quantize once at authoring time. Imported skins need no external image files.
export async function encodeTexture(input){
  const image=sharp(input,{limitInputPixels:16777216}).rotate().flatten({background:'#ffffff'}).toColourspace('srgb')
  const metadata=await image.metadata()
  if(metadata.width>256||metadata.height>256)throw Error('貼圖寬高不可超過 256 像素')
  const png=await image.png({palette:true,colours:16,dither:.25}).toBuffer()
  const {data,info:{width,height}}=await sharp(png).toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true})
  if(width%2||width<2||width>256||height<2||height>256)throw Error('請使用 2 至 256 像素的圖片，寬度須為偶數')
  const pixels=Buffer.alloc(width*height/2),palette=[]
  for(let i=0;i<width*height;i++){
    const hex='#'+data.toString('hex',3*i,3*i+3)
    let k=palette.indexOf(hex)
    if(k<0)k=palette.push(hex)-1
    pixels[i>>1]|=k<<(i%2?0:4)
  }
  while(palette.length<16)palette.push('#000000')
  return {width,height,palette,pixels:pixels.toString('base64')}
}
