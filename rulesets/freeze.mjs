// Records the checksum of every file in a ruleset folder in frozen.json, so tests fail if a
// frozen ruleset is ever edited. Usage: npm run freeze -- 24
// A folder already frozen is refused; --force rewrites it, only for a deliberate,
// behaviour-preserving change that the golden replays confirm.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs'
import {join,relative} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('.',import.meta.url))
const manifest=join(root,'frozen.json')

function files(dir){
  return readdirSync(dir).flatMap(name=>{
    const path=join(dir,name)
    return statSync(path).isDirectory()?files(path):[path]
  })
}
// Git may check text out with CRLF on Windows; hash the LF form so every machine agrees.
export function checksums(version){
  const dir=join(root,`v${version}`)
  return Object.fromEntries(files(dir).sort().map(path=>[relative(dir,path).replaceAll('\\','/'),
    createHash('sha256').update(readFileSync(path,'utf8').replaceAll('\r\n','\n')).digest('hex')]))
}
export const frozen=()=>JSON.parse(readFileSync(manifest,'utf8'))

if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]){
  const args=process.argv.slice(2),force=args.includes('--force')
  const list=frozen()
  for(const version of args.filter(a=>/^\d+$/.test(a))){
    if(list[version] && !force){console.error(`v${version} 已凍結；確定要改請加 --force`);process.exitCode=1;continue}
    list[version]=checksums(version)
    console.log(`v${version} 已凍結（${Object.keys(list[version]).length} 個檔案）`)
  }
  writeFileSync(manifest,JSON.stringify(list,null,1)+'\n')
}
