import {readFileSync} from 'node:fs'
import {petFolder} from './folder.mjs'
import {writePet} from './petParts.mjs'
import {humanoidParts} from './humanoidParts.mjs'

const png=readFileSync(new URL('print.png',petFolder('penguin-mimi')))
writePet('penguin-mimi',humanoidParts(png,{outfit:'penguin'}))
