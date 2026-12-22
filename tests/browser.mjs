import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {preview} from 'vite'

// Exercise dist without the local plugins, user data or external commentary services.
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
try{
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH,
    args:['--enable-unsafe-swiftshader']
  })
  try{
    const page=await browser.newPage()
    const errors=[]
    const audio=new Set()
    page.on('pageerror',error=>errors.push(error.message))
    page.on('response',response=>{
      const url=response.url()
      if(response.status()>=400 && !url.includes('/api/'))errors.push(url)
      if(response.ok() && /\.(wav|ogg)$/.test(url))audio.add(url)
    })
    await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
    await page.click('#paint')
    await page.click('#cancelPaint')
    await page.click('#menuButton')
    await page.click('#records')
    await page.waitForSelector('#history')
    await page.keyboard.press('Escape')
    await page.locator('.cards button').first().click()
    await page.click('.actions .go')
    await page.click('#abortRace')
    await page.waitForSelector('#paint')
    assert.deepEqual(errors,[])
    assert.ok([...audio].some(url=>url.endsWith('.ogg')), 'Menu music did not load')
    assert.ok([...audio].some(url=>url.endsWith('.wav')), 'Sound effects did not load')
    console.log('Garage, paint, history, race and return passed.',audio.size,'audio files loaded.')
  }finally{
    await browser.close()
  }
}finally{
  await server.close()
}
