import type {Character} from './data'
import {z} from 'zod'
import {getCustomCycleActions,getDefaultCustomCycleAction,getCustomCycleRepeatCount,isRepeatableCustomCycleAction,ANASTASYA_ID,type CustomCycleStep} from './gcsim'

export type PartyCycleSettings={cycleMode:'basic'|'custom';customCycle:readonly CustomCycleStep[];startupCycle:readonly CustomCycleStep[]}
export type PartyCycleStorageStatus='empty'|'restored'|'saved'|'preset-saved'|'preset-renamed'|'preset-deleted'|'name-conflict'|'invalid-name'|'preset-missing'|'unavailable'|'load-error'|'save-error'
type LoadedPartyCycle={status:PartyCycleStorageStatus;settings?:PartyCycleSettings;presetNames:string[];activeName?:string}
type ChangedPartyCycles={status:PartyCycleStorageStatus;presetNames?:string[]}
const savedSteps=z.array(z.object({character:z.string(),action:z.string(),repeatCount:z.number().optional()}))
const savedDraft=z.object({cycleMode:z.enum(['basic','custom']),steps:savedSteps,startupSteps:savedSteps.optional(),activeName:z.string().optional()})
const savedPreset=z.object({name:z.string().min(1),steps:savedSteps,startupSteps:savedSteps.optional()})
const savedPartyCycles=z.object({draft:savedDraft.optional(),presets:z.array(savedPreset)})
type SavedPartyCycles=z.infer<typeof savedPartyCycles>
type SavedCycleStep=z.infer<typeof savedSteps>[number]

const cyclePrefix='teytey-party-cycle-v2:'
const legacyCyclePrefix='teytey-party-cycle-v1:'
const cycleKey=z.string().regex(/^teytey-party-cycle-v2:(personal|demo):\d+:[^,:]+(?:,\d+:[^,:]+)*$/)
export const partyCycleBackupSchema=z.record(cycleKey,savedPartyCycles)
export type PartyCycleBackup=z.infer<typeof partyCycleBackupSchema>

export function exportPartyCycles():PartyCycleBackup {
  const cycles:PartyCycleBackup={}
  for(let index=0;index<localStorage.length;index++){
    const key=localStorage.key(index)
    if(!key)continue
    const raw=localStorage.getItem(key)
    if(raw===null)continue
    if(key.startsWith(cyclePrefix))cycles[key]=savedPartyCycles.parse(JSON.parse(raw))
    else if(key.startsWith(legacyCyclePrefix)){
      const currentKey=cyclePrefix+key.slice(legacyCyclePrefix.length)
      if(localStorage.getItem(currentKey)===null)cycles[currentKey]={draft:savedDraft.parse(JSON.parse(raw)),presets:[]}
    }
  }
  return partyCycleBackupSchema.parse(cycles)
}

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

function restoreSteps(characters:readonly Character[],steps:readonly SavedCycleStep[],cycleMode:PartyCycleSettings['cycleMode'],presetNames:string[],activeName?:string,startupSteps:readonly SavedCycleStep[]=[]):LoadedPartyCycle {
  const customCycle:CustomCycleStep[]=[]
  for(const step of [...startupSteps,...steps]){
    if(step.character===''&&step.action===''){
      customCycle.push({memberIndex:null,action:null})
      continue
    }
    const memberIndex=characters.findIndex(character=>identity(character)===step.character)
    if(memberIndex===-1)return {status:'load-error',presetNames}
    if(step.action===''){
      customCycle.push({memberIndex,action:null})
      continue
    }
    const character=characters[memberIndex]
    const savedAction=character.id===ANASTASYA_ID&&step.action==='skill'?getDefaultCustomCycleAction(character):step.action
    const action=getCustomCycleActions(character).find(value=>value===savedAction)
    if(!action)return {status:'unavailable',presetNames}
    const restored:CustomCycleStep={memberIndex,action,repeatCount:step.repeatCount}
    customCycle.push(isRepeatableCustomCycleAction(action)?{...restored,repeatCount:getCustomCycleRepeatCount(restored)}:{memberIndex,action})
  }
  return {status:'restored',settings:{cycleMode,startupCycle:customCycle.slice(0,startupSteps.length),customCycle:customCycle.slice(startupSteps.length)},presetNames,activeName}
}

function encodeSteps(characters:readonly Character[],steps:readonly CustomCycleStep[]):SavedCycleStep[] {
  return steps.map(step=>({character:step.memberIndex===null?'':identity(characters[step.memberIndex]),action:step.action??'',repeatCount:isRepeatableCustomCycleAction(step.action)?getCustomCycleRepeatCount(step):undefined}))
}

export function loadPartyCycle(characters:readonly Character[],demoMode:boolean):LoadedPartyCycle {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const presetNames=saved.presets.map(preset=>preset.name)
    if(!saved.draft)return {status:'empty',presetNames}
    const activeName=saved.draft.activeName
    return restoreSteps(characters,saved.draft.steps,saved.draft.cycleMode,presetNames,activeName&&presetNames.includes(activeName)?activeName:undefined,saved.draft.startupSteps)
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
    return restoreSteps(characters,preset.steps,'custom',presetNames,preset.name,preset.startupSteps)
  }catch{
    return {status:'load-error',presetNames:[]}
  }
}

export function savePartyCycle(characters:readonly Character[],demoMode:boolean,settings:PartyCycleSettings,activeName?:string):PartyCycleStorageStatus {
  try{
    const saved=readPartyCycles(characters,demoMode)
    saved.draft={cycleMode:settings.cycleMode,steps:encodeSteps(characters,settings.customCycle),startupSteps:encodeSteps(characters,settings.startupCycle),activeName:saved.presets.some(preset=>preset.name===activeName)?activeName:undefined}
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify(saved))
    return 'saved'
  }catch{
    return 'save-error'
  }
}

export function saveNamedPartyCycle(characters:readonly Character[],demoMode:boolean,name:string,settings:PartyCycleSettings):ChangedPartyCycles {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const steps=encodeSteps(characters,settings.customCycle)
    const existing=saved.presets.findIndex(preset=>preset.name===name)
    const startupSteps=encodeSteps(characters,settings.startupCycle)
    const preset={name,steps,startupSteps}
    if(existing===-1)saved.presets.push(preset)
    else saved.presets[existing]=preset
    saved.draft={cycleMode:settings.cycleMode,steps,startupSteps,activeName:name}
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify(saved))
    return {status:'preset-saved',presetNames:saved.presets.map(preset=>preset.name)}
  }catch{
    return {status:'save-error'}
  }
}

export function renameNamedPartyCycle(characters:readonly Character[],demoMode:boolean,oldName:string,newName:string):ChangedPartyCycles {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const presetNames=saved.presets.map(preset=>preset.name)
    const name=newName.trim()
    if(!name)return {status:'invalid-name',presetNames}
    const preset=saved.presets.find(preset=>preset.name===oldName)
    if(!preset)return {status:'preset-missing',presetNames}
    if(name!==oldName&&presetNames.includes(name))return {status:'name-conflict',presetNames}
    preset.name=name
    if(saved.draft?.activeName===oldName)saved.draft.activeName=name
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify(saved))
    return {status:'preset-renamed',presetNames:saved.presets.map(preset=>preset.name)}
  }catch{
    return {status:'save-error'}
  }
}

export function deleteNamedPartyCycle(characters:readonly Character[],demoMode:boolean,name:string):ChangedPartyCycles {
  try{
    const saved=readPartyCycles(characters,demoMode)
    const index=saved.presets.findIndex(preset=>preset.name===name)
    if(index===-1)return {status:'preset-missing',presetNames:saved.presets.map(preset=>preset.name)}
    saved.presets.splice(index,1)
    if(saved.draft?.activeName===name)saved.draft.activeName=undefined
    localStorage.setItem(storageKey(characters,demoMode),JSON.stringify(saved))
    return {status:'preset-deleted',presetNames:saved.presets.map(preset=>preset.name)}
  }catch{
    return {status:'save-error'}
  }
}
