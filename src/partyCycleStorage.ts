import type {Character} from './data'
import {getCustomCycleActions,type CustomCycleAction,type CustomCycleStep} from './gcsim'

export type PartyCycleSettings={cycleMode:'basic'|'custom';customCycle:readonly CustomCycleStep[]}
export type PartyCycleStorageStatus='empty'|'restored'|'saved'|'unavailable'|'load-error'|'save-error'
type LoadedPartyCycle={status:PartyCycleStorageStatus;settings?:PartyCycleSettings}
type SavedCycleStep={character:string;action:CustomCycleAction}

const identity=(character:Character)=>`${character.id}:${character.element}`
function storageKey(characters:readonly Character[],demoMode:boolean){
  return `teytey-party-cycle-v1:${demoMode?'demo':'personal'}:${characters.map(identity).sort().join(',')}`
}

export function loadPartyCycle(characters:readonly Character[],demoMode:boolean):LoadedPartyCycle {
  try{
    const raw=localStorage.getItem(storageKey(characters,demoMode))
    if(raw===null)return {status:'empty'}
    const saved=JSON.parse(raw)
    if(!saved||!['basic','custom'].includes(saved.cycleMode)||!Array.isArray(saved.steps))return {status:'load-error'}
    const steps:CustomCycleStep[]=[]
    for(const step of saved.steps){
      if(!step||typeof step.character!=='string'||typeof step.action!=='string')return {status:'load-error'}
      const memberIndex=characters.findIndex(character=>identity(character)===step.character)
      if(memberIndex===-1)return {status:'load-error'}
      const actions=getCustomCycleActions(characters[memberIndex])
      if(!actions.includes(step.action))return {status:'unavailable'}
      steps.push({memberIndex,action:step.action})
    }
    return {status:'restored',settings:{cycleMode:saved.cycleMode,customCycle:steps}}
  }catch{
    return {status:'load-error'}
  }
}

export function savePartyCycle(characters:readonly Character[],demoMode:boolean,settings:PartyCycleSettings):PartyCycleStorageStatus {
  try{
    const steps:SavedCycleStep[]=settings.customCycle.map(({memberIndex,action})=>({character:identity(characters[memberIndex]),action}))
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify({cycleMode:settings.cycleMode,steps}))
    return 'saved'
  }catch{
    return 'save-error'
  }
}
