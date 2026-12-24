import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {findSkin,modelLooks} from '../../../src/garage/looks.ts'
import {parseSkinCard} from '../../../src/garage/skinCard.ts'

function check(bytes){
  if(bytes.length>16384)throw Error('造型檔超過 16 KiB')
  const card=parseSkinCard(JSON.parse(bytes.toString('utf8')))
  if(findSkin(card.id))throw Error('ID 與內建造型重複')
  return card
}

function run([action,target,id,name]){
  if(action==='new' && Object.hasOwn(modelLooks,target) && id && name){
    const data={version:1,revision:1,id,name,model:target,...modelLooks[target]}
    const bytes=Buffer.from(JSON.stringify(data,null,2)+'\n')
    check(bytes)
    for(const model of Object.keys(modelLooks)){
      if(existsSync(`example/${model}/${id}/${id}.json`))throw Error('本機已有相同 ID 的造型')
    }
    const dir=`example/${target}/${id}`
    mkdirSync(dir,{recursive:true})
    const file=`${dir}/${id}.json`
    writeFileSync(file,bytes,{flag:'wx'})
    console.log(file)
  }else if(action==='check' && target){
    const bytes=readFileSync(target)
    const card=check(bytes)
    console.log(`OK · ${card.model} · ${card.id} · ${card.name} · ${bytes.length} bytes`)
  }else{
    throw Error(`用法：new <${Object.keys(modelLooks).join('|')}> <id> <名稱> 或 check <檔案>`)
  }
}

try{run(process.argv.slice(2))}catch(error){
  console.error(error.message)
  process.exitCode=1
}
