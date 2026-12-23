import {models,type CarConfig} from './vehicles.ts'

// Preserve the order of the current ruleset for every selector and random draw.
export const modelIds=Object.freeze(Object.keys(models) as CarConfig['model'][])
