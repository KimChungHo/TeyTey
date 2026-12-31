// SPDX-License-Identifier: AGPL-3.0-or-later
import catalog from './gcsimCatalog.json' with { type: 'json' }

const energyCosts=new Map(catalog.character.map(({key,cost})=>[key,cost??0]))
const fixedCostBursts=new Set(['furina','raidenshogun','columbina','ineffa','yelan'])

// Delayed and repeating particle sources can take several seconds to recover
// energy. These are conservative wait bounds (gap and total E window in
// frames) based on skill timing and engine samples, including particle travel.
const sustainedParticles:Record<string,readonly [number,number]>={
  aetherpyro:[300,420], albedo:[360,1920], amber:[660,660], baizhu:[180,360],
  chiori:[300,1170], columbina:[300,1500], dehya:[300,900], dori:[180,300],
  durin:[300,1260], emilie:[300,1440], fischl:[480,900], furina:[360,1920],
  ganyu:[420,540], ineffa:[660,1440], jahoda:[480,900], kachina:[900,900],
  klee:[180,420], kukishinobu:[780,1020], lauma:[300,960], layla:[600,900],
  linnea:[660,1620], luminepyro:[300,420], mona:[480,480], nahida:[240,1620],
  qiqi:[480,1020], sangonomiyakokomi:[300,900], vodyanitsa:[300,1080],
  xiangling:[360,660], yaemiko:[300,1560], yaoyao:[300,720], yumemizukimizuki:[180,360],
  zhongli:[600,1920],
}

// Some E skills generate particles through empowered hits, so a later
// attack can start another particle travel window while their E is active.
const attackTriggeredParticles:Record<string,number>={
  alhaitham:900, chasca:720, clorinde:540, faruzan:360, gaming:360,
  hutao:600, ifa:720, kamisatoayato:420, kinich:720, kujousara:420,
  mualani:900, nahida:1560, raidenshogun:1560, wanderer:720,
  wriothesley:660, xianyun:600, yoimiya:660, zibai:900,
}

export function burstReady(key:string){
  const cost=energyCosts.get(key)??0
  const ready=`.${key}.burst.ready`
  return fixedCostBursts.has(key)&&cost>0?`(${ready} && .${key}.energy >= ${cost})`:ready
}

export function particleState(key:string){
  if(!energyCosts.get(key))return []
  return [`let ${key}ParticleDeadline = 0;`,...(sustainedParticles[key]?[`let ${key}ParticleLimit = 0;`,`let ${key}ParticleEnergy = 0;`]:[]),...(attackTriggeredParticles[key]?[`let ${key}ParticleTriggerEnd = 0;`]:[])]
}

export function particleAction(key:string,action:string){
  const command=`${key} ${action};`
  if(!energyCosts.get(key))return command
  const sustained=sustainedParticles[key]
  if(action==='burst'&&sustained)return `${command} ${key}ParticleEnergy = .${key}.energy;`
  const triggerWindow=attackTriggeredParticles[key]
  if(!/^skill(?:\[|$)/.test(action)){
    if(!triggerWindow||!/^(?:attack|charge|aim|high_plunge|low_plunge)(?:\[|$)/.test(action))return command
    const arrivalGap=sustained?.[0]??150
    return `if f() < ${key}ParticleTriggerEnd { ${command} ${key}ParticleDeadline = f() + ${arrivalGap}; } else { ${command} }`
  }
  const trigger=triggerWindow?` ${key}ParticleTriggerEnd = f() + ${triggerWindow};`:''
  if(!sustained)return `${command} ${key}ParticleDeadline = f() + 150;${trigger}`
  const [gap,duration]=sustained
  return `${command} ${key}ParticleDeadline = f() + ${gap}; ${key}ParticleLimit = f() + ${duration}; ${key}ParticleEnergy = .${key}.energy;${trigger}`
}

export function waitForSkillParticles(key:string){
  const cost=energyCosts.get(key)??0
  if(!cost)return ''
  const deadline=`${key}ParticleDeadline`
  const energy=`.${key}.energy`
  const missing=`!(${burstReady(key)}) && ${energy} < ${cost} && .${key}.burst.cd <= 0 && .${key}.onfield`
  const sustained=sustainedParticles[key]
  if(!sustained)return `while ${missing} && f() < ${deadline} { sleep(1); }`
  const [gap]=sustained
  const limit=`${key}ParticleLimit`,previous=`${key}ParticleEnergy`
  // Renew the short wait only when actual energy has arrived. The overall
  // skill window still expires even if a summon never hits or stops producing.
  return `while ${missing} && f() < ${limit} && (f() < ${deadline} || ${energy} > ${previous}) { if ${energy} > ${previous} { ${deadline} = f() + ${gap}; } ${previous} = ${energy}; sleep(1); }`
}
