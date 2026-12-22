import {chromium} from 'playwright-core'
const browser=await chromium.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1243/chrome-win64/chrome.exe',args:['--enable-unsafe-swiftshader']})
try{
for(const [device,width,height] of [['phone',390,844],['desktop',1280,720]]){
 const page=await browser.newPage({viewport:{width,height}})
 page.setDefaultTimeout(10000)
 page.on('pageerror',console.error)
 await page.route('**/raceController.ts*',async route=>{
   const res=await route.fetch()
   await route.fulfill({response:res,body:(await res.text()).replace('beginSound();','beginSound();window.advance=ms=>last-=ms;')})
 })
 const shot=async name=>{await page.waitForTimeout(150);await page.screenshot({path:'forest-review/'+device+'-'+name+'.jpg'})}
 await page.goto('http://localhost:5173/')
 await page.waitForSelector('#paint')
 await shot('menu')
 await page.click('#paint')
 await shot('paint')
 await page.click('#cancelPaint')
 await page.click('.cards button')
 await page.click('.actions .go')
 await shot('countdown')
 await page.evaluate(()=>window.advance(5000))
 await shot('race')
 await page.keyboard.press('2')
 await shot('overview')
 await page.evaluate(()=>window.advance(100000))
 await page.waitForSelector('.results')
 await shot('results')
 await page.goto('http://localhost:5173/kit.html')
 await page.selectOption('select',{label:'roadCornerLarger.glb'})
 await page.waitForFunction(()=>document.querySelector('header div').textContent.startsWith('18.00'))
 await shot('kit')
 await page.close()
 console.log(device,'ok')
}
}finally{await browser.close()}