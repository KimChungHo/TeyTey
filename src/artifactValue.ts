import type { Artifact, Character, Property } from './data'
import { getCharacterProfile, type StatGroups } from './characterProfiles'
import demoBuilds from './demoBuilds.json'
import { label, localeIndex, type LocalizedText, type Language } from './localization'

// Maximum 5-star substat roll and fully enhanced main stat values.
const substatMax:Record<number,number>={2:299,3:5.83,5:19.45,6:5.83,8:23.15,9:7.29,20:3.89,22:7.77,23:6.48,28:23.31}
const mainstatMax:Record<number,number>={2:4780,5:311,3:46.6,6:46.6,9:58.3,20:31.1,22:62.2,23:51.8,26:35.9,28:187,30:58.3,40:46.6,41:46.6,42:46.6,43:46.6,44:46.6,45:46.6,46:46.6}
const mainstatPoints = 40

type Weights = Record<number,number>
type Profile = {label:string; source?:string; crossCheck?:string; equipmentSource?:string; weights:Weights; mainWeights:Record<number,Weights>}

function rankWeights(groups:StatGroups, tiers:readonly number[]):Weights {
  const weights:Weights={}
  groups.forEach((group,index)=>{
    for(const id of group) weights[id]=Math.max(weights[id]??0,tiers[Math.min(index,tiers.length-1)])
  })
  return weights
}

const demoProfiles:Record<number,{source:string}>=demoBuilds
export function valueProfile(character:Pick<Character,'id'|'element'>,language:Language='ko',demoMode=false):Profile {
  const name=label(language,'characters',character.id)
  const profile=getCharacterProfile(character)
  const mainWeights:Record<number,Weights>={1:{2:1},2:{5:1},3:{},4:{},5:{}}
  if(profile) for(const [index,groups] of profile.main.entries()) mainWeights[index+3]=rankWeights(groups,[1,.8,.6])
  return {label:name,source:profile?.source,crossCheck:profile?.crossCheck,equipmentSource:demoMode?demoProfiles[character.id]?.source:undefined,weights:profile?rankWeights(profile.subs,[1,.8,.6,.4,.2]):{},mainWeights}
}

function statValue(property:Property,max:number|undefined,weight:number,points:number,cap=false):number {
  const value=Number.parseFloat(property.value??'')
  if(!max||!Number.isFinite(value)||value<0) return 0
  const ratio=value/max
  return (cap?Math.min(ratio,1):ratio)*weight*points
}

export function propertyWeight(property:Property,profile:Profile):number {
  return profile.weights[property.property_type]??0
}

export function propertyValue(property:Property,profile:Profile):number {
  return statValue(property,substatMax[property.property_type],propertyWeight(property,profile),10)
}

export function mainPropertyWeight(artifact:Artifact,profile:Profile):number {
  return artifact.main?profile.mainWeights[artifact.pos]?.[artifact.main.property_type]??0:0
}

export function mainPropertyValue(artifact:Artifact,profile:Profile):number {
  return artifact.main?statValue(artifact.main,mainstatMax[artifact.main.property_type],mainPropertyWeight(artifact,profile),mainstatPoints,true):0
}

export function artifactValue(artifact:Artifact,profile:Profile):number {
  const total=(artifact.subs??[]).reduce((sum,property)=>sum+propertyValue(property,profile),mainPropertyValue(artifact,profile))
  return Math.round(total*10)/10
}

export function artifactValueRank(value:number,total=false):'S'|'A'|'B'|'C'|'D' {
  const score=Math.round(value*10)/10
  const multiplier=total?5:1
  if(score>=100*multiplier) return 'S'
  if(score>=90*multiplier) return 'A'
  if(score>=80*multiplier) return 'B'
  if(score>=70*multiplier) return 'C'
  return 'D'
}

export function totalArtifactValue(character:Character,demoMode=false):number {
  const profile=valueProfile(character,'ko',demoMode)
  return (character.artifacts??[]).reduce((sum,artifact)=>sum+artifactValue(artifact,profile),0)
}

const weightLabels:Record<number,LocalizedText>={
  2:['HP 고정','Flat HP','HP実数'],3:['HP%','HP%','HP%'],
  5:['공격력 고정','Flat ATK','攻撃力実数'],6:['공격력%','ATK%','攻撃力%'],
  8:['방어력 고정','Flat DEF','防御力実数'],9:['방어력%','DEF%','防御力%'],
}
function describe(weights:Weights,language:Language):string[] {
  return Object.entries(weights).sort(([,a],[,b])=>b-a).map(([key,weight])=>{
    const id=Number(key)
    const name=weightLabels[id]?.[localeIndex[language]]??label(language,'properties',id)
    return `${name} ×${weight.toFixed(1)}`
  })
}
export function describeWeightOptions(profile:Profile,language:Language):string[] {
  return describe(profile.weights,language)
}
export function describeWeights(profile:Profile,language:Language):string {
  return describeWeightOptions(profile,language).join(' · ')
}
export function describeMainWeightOptions(profile:Profile,language:Language,slot:number):string[] {
  return describe(profile.mainWeights[slot]??{},language)
}
export function describeMainWeights(profile:Profile,language:Language,slot:number):string {
  return describeMainWeightOptions(profile,language,slot).join(' | ')
}
