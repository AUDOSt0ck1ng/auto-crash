import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,renameSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import sharp from 'sharp'
import {packAnimal} from '../../src/garage/animalModel.ts'
import {riders} from '../../src/garage/riders.ts'
import {petFolder} from './folder.mjs'
import {humanoidParts} from './humanoidParts.mjs'
import {encodePet} from './petParts.mjs'

const text={type:'string'},flag={type:'boolean'}
const usage='npm run humanoid -- <id> --name 名稱 --face 臉圖.png [--outfit hoodie|penguin] [--color ink] [--revision 1] [--sway] [--no-preview]'

async function build(){
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    name:text,face:text,outfit:text,color:text,revision:text,author:text,description:text,sway:flag,'no-preview':flag,help:flag
  }})
  if(values.help)return console.log(usage)
  const [id]=positionals
  if(positionals.length!==1||!values.face||!values.name)throw Error(usage)
  if(Object.hasOwn(riders,id))throw Error('請另取 ID，不能覆寫內建動物')
  const folder=petFolder(id),file=ext=>new URL(id+ext,folder)
  const previous=existsSync(file('.json'))?JSON.parse(readFileSync(file('.json'),'utf8')):undefined
  const revision=Number(values.revision??1)
  if(previous&&revision<=previous.revision)throw Error('已有同名角色，請換 ID 或指定 --revision '+(previous.revision+1))
  const files=['.glb','.json','-print.png','.png','-seat.png']
  if(!previous&&files.some(ext=>existsSync(file(ext))))throw Error('輸出位置已有檔案，請換 ID')
  const source=sharp(readFileSync(values.face),{limitInputPixels:4096**2})
  const {width,height,format}=await source.metadata()
  if(!['png','svg'].includes(format)||width!==height)throw Error('請使用正方形 PNG 或 SVG 完整臉圖')
  const fields={id,revision,name:values.name,author:values.author??'',description:values.description??'',...(values.sway&&{sway:true})}
  for(const size of [512,384,320,256,192,160,128]){
    const png=await source.clone().resize(size).flatten({background:'#ffe5d3'}).png({palette:true,colours:128,dither:0,compressionLevel:9}).toBuffer()
    const glb=encodePet(id,humanoidParts(png,values))
    let card
    try{card=await packAnimal(glb,fields)}
    catch(error){
      if(error.message.includes('80 KB'))continue
      throw error
    }
    mkdirSync(folder,{recursive:true})
    if(previous){
      const backup=new URL('v'+previous.revision+'/',folder)
      mkdirSync(backup)
      for(const ext of files){
        if(!existsSync(file(ext)))continue
        const archive=ext==='.png'||ext==='-seat.png'?renameSync:copyFileSync
        archive(file(ext),new URL(id+ext,backup))
      }
    }
    writeFileSync(file('-print.png'),png)
    writeFileSync(file('.glb'),glb)
    writeFileSync(file('.json'),JSON.stringify(card))
    console.log(fileURLToPath(file('.json')),size+'px',Buffer.byteLength(JSON.stringify(card))+' bytes')
    if(!values['no-preview']){
      const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
      const env={...process.env,PET_CARD:fileURLToPath(file('.json'))}
      if(!env.CHROMIUM_PATH&&existsSync(chrome))env.CHROMIUM_PATH=chrome
      execFileSync(process.execPath,[fileURLToPath(new URL('preview.mjs',import.meta.url)),id],{env,stdio:'inherit'})
      for(const ext of ['.png','-seat.png'])copyFileSync('.cache/pets/'+id+ext,file(ext))
    }
    return
  }
  throw Error('貼圖太複雜，請簡化背景或減少雜訊')
}
build().catch(error=>{console.error(error.message);process.exitCode=1})
