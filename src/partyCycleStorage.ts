import type {Character} from './data'
import {z} from 'zod'
import {getCustomCycleActions,type CustomCycleStep} from './gcsim'

export type PartyCycleSettings={cycleMode:'basic'|'custom';customCycle:readonly CustomCycleStep[]}
export type PartyCycleStorageStatus='empty'|'restored'|'saved'|'preset-saved'|'unavailable'|'load-error'|'save-error'
type LoadedPartyCycle={status:PartyCycleStorageStatus;settings?:PartyCycleSettings;presetNames:string[];activeName?:string}
const savedSteps=z.array(z.object({character:z.string(),action:z.string()}))
const savedDraft=z.object({cycleMode:z.enum(['basic','custom']),steps:savedSteps,activeName:z.string().optional()})
const savedPreset=z.object({name:z.string().min(1),steps:savedSteps})
const savedPartyCycles=z.object({draft:savedDraft.optional(),presets:z.array(savedPreset)})
type SavedPartyCycles=z.infer<typeof savedPartyCycles>
type SavedCycleStep=z.infer<typeof savedSteps>[number]

const identity=(character:Character)=>`${character.id}:${character.element}`
function storageKey(characters:readonly Character[],demoMode:boolean,version=2){
  return `teytey-party-cycle-v${version}:${demoMode?'demo':'personal'}:${characters.map(identity).sort().join(',')}`
}

function readPartyCycles(characters:readonly Character[],demoMode:boolean):SavedPartyCycles {
  const raw=localStorage.getItem(storageKey(characters,demoMode))
  if(raw!==null)return savedPartyCycles.parse(JSON.parse(raw))
  const previous=localStorage.getItem(storageKey(characters,demoMode,1))
  return previous===null?{presets:[]}:{draft:savedDraft.parse(JSON.parse(previous)),presets:[]}
}

function restoreSteps(characters:readonly Character[],steps:readonly SavedCycleStep[],cycleMode:PartyCycleSettings['cycleMode'],presetNames:string[],activeName?:string):LoadedPartyCycle {
  const customCycle:CustomCycleStep[]=[]
  for(const step of steps){
    const memberIndex=characters.findIndex(character=>identity(character)===step.character)
    if(memberIndex===-1)return {status:'load-error',presetNames}
    const action=getCustomCycleActions(characters[memberIndex]).find(value=>value===step.action)
    if(!action)return {status:'unavailable',presetNames}
    customCycle.push({memberIndex,action})
  }
  return {status:'restored',settings:{cycleMode,customCycle},presetNames,activeName}
}

function encodeSteps(characters:readonly Character[],steps:readonly CustomCycleStep[]):SavedCycleStep[] {
  return steps.map(({memberIndex,action})=>({character:identity(characters[memberIndex]),action}))
}

export function loadPartyCycle(characters:readonly Character[],demoMode:boolean):LoadedPartyCycle {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const presetNames=saved.presets.map(preset=>preset.name)
    if(!saved.draft)return {status:'empty',presetNames}
    return restoreSteps(characters,saved.draft.steps,saved.draft.cycleMode,presetNames,saved.draft.activeName)
  }catch{
    return {status:'load-error',presetNames:[]}
  }
}

export function loadNamedPartyCycle(characters:readonly Character[],demoMode:boolean,name:string):LoadedPartyCycle {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const presetNames=saved.presets.map(preset=>preset.name)
    const preset=saved.presets.find(preset=>preset.name===name)
    if(!preset)return {status:'load-error',presetNames}
    return restoreSteps(characters,preset.steps,'custom',presetNames,preset.name)
  }catch{
    return {status:'load-error',presetNames:[]}
  }
}

export function savePartyCycle(characters:readonly Character[],demoMode:boolean,settings:PartyCycleSettings,activeName?:string):PartyCycleStorageStatus {
  try{
    const saved=readPartyCycles(characters,demoMode)
    saved.draft={cycleMode:settings.cycleMode,steps:encodeSteps(characters,settings.customCycle),activeName}
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify(saved))
    return 'saved'
  }catch{
    return 'save-error'
  }
}

export function saveNamedPartyCycle(characters:readonly Character[],demoMode:boolean,name:string,settings:PartyCycleSettings):{status:PartyCycleStorageStatus;presetNames?:string[]} {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const steps=encodeSteps(characters,settings.customCycle)
    const existing=saved.presets.findIndex(preset=>preset.name===name)
    const preset={name,steps}
    if(existing===-1)saved.presets.push(preset)
    else saved.presets[existing]=preset
    saved.draft={cycleMode:settings.cycleMode,steps,activeName:name}
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify(saved))
    return {status:'preset-saved',presetNames:saved.presets.map(preset=>preset.name)}
  }catch{
    return {status:'save-error'}
  }
}
