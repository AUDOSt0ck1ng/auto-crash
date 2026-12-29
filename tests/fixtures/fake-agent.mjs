// Stands in for claude/codex in commentary.server.test.mjs: counts its calls and answers with
// fenced JSON wrapped in prose, the way a real agent sometimes does.
import {appendFileSync} from 'node:fs'

let prompt=''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin)prompt+=chunk
if(process.env.FAKE_AGENT_COUNT)appendFileSync(process.env.FAKE_AGENT_COUNT,'x')
if(process.env.FAKE_AGENT_LOG)appendFileSync(process.env.FAKE_AGENT_LOG,prompt)
if(process.argv.includes('sleep'))await new Promise(resolve=>setTimeout(resolve,20000))
if(!prompt.includes('只輸出'))process.exit(3)
// The second question, for lines in the silences: answered with FAKE_AGENT_FILL, else not at all.
if(prompt.includes('空檔')){
  process.stdout.write(process.env.FAKE_AGENT_FILL??'想不到')
  process.exit(0)
}
if(process.env.FAKE_AGENT_SCRIPT){
  process.stdout.write(process.env.FAKE_AGENT_SCRIPT)
  process.exit(0)
}
if(process.argv.includes('blank')){process.stdout.write('[{"t":1,"text":"  "}]');process.exit(0)}
process.stdout.write('好的，以下是講稿：\n```json\n[{"t":1,"text":"起跑！"},{"t":-5,"text":"x"},{"t":2,"text":"  "}]\n```\n')
