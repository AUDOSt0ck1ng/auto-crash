import jsqr from 'jsqr'
import sharp from 'sharp'

// What a camera reads off the QR code on the screen.
export async function readQr(page){
  const {data,info}=await sharp(await page.locator('.qr').screenshot()).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  return jsqr(new Uint8ClampedArray(data),info.width,info.height)?.data
}
