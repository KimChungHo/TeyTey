import type {Character} from './data'
import {canRunEngine,runEngine} from './gcsim'
import {canRunSupplemental,simulateSupplemental} from './supplementalDps'

export type SimulationOptions={duration:number;enemyLevel:number;resistance:number;normalLevel:number;skillLevel:number;burstLevel:number;fullEnergy:boolean;useNormals:boolean;particlesPerSkill?:number}
export const canSimulate=(character:Character)=>canRunEngine(character)||canRunSupplemental(character)
export const simulationMode=(character:Character)=>canRunEngine(character)?'gcsim':canRunSupplemental(character)?'fallback':null

export async function simulate(character:Character,options:SimulationOptions,onProgress?:(progress:{completed:number;total:number})=>void,signal?:AbortSignal){
  if(canRunEngine(character))return runEngine(character,options,onProgress,signal)
  if(canRunSupplemental(character))return simulateSupplemental(character,options)
  throw new Error('Combat data unavailable')
}
