import {builtinNames} from './builtinNames'
import {builtinSetNames} from './builtinArtifactNames'

// Damage source labels from the pinned gcsim engine and Korean passive names from genshin-db 5.2.18.
const weaponEffects:Record<string,[number,string]>={
  'End of the Line Proc':[15418,'찢어진 그물'],
  "King's Squire Proc":[15417,'미궁의 왕의 가르침'],
  'Messenger Proc':[15305,'명적 발사'],
  'Sunfire Arrow':[15424,'옛길에 내리쬐는 태양 (태양의 화살)'],
  'Sequence of Solitude Proc':[15432,'조용한 사격'],
  'Skyward Harp Proc':[15501,'하늘에 메아리치는 노래'],
  'Viridescent':[15409,'청록색의 바람'],
  'Ash-Graven Drinking Horn Proc':[14427,'투팍의 손아귀'],
  'Frostbearer Proc':[14412,'서리의 매장'],
  'Eye of Preception Proc':[14409,'메아리'],
  'Eye of Perception Proc':[14409,'메아리'],
  'Skyward Atlas Proc':[14501,'사방을 떠다니는 뭉게구름'],
  'Debate Club Proc':[12305,'직설'],
  'Prototype Archaic Proc':[12406,'분쇄'],
  'Luxurious Sea-Lord Proc':[12412,'바다의 승리'],
  'Skyward Pride Proc':[12501,'맑은 하늘을 가르는 용의 척추'],
  'Starsilver Proc':[12411,'서리의 매장'],
  'Crescent Pike Proc':[13403,'에너지 주입 바늘'],
  'Dragonspine Proc':[13409,'서리의 매장'],
  'Halberd Proc':[13302,'무게'],
  'Skyward Spine Proc':[13502,'검은 날개를 절단하는 이빨'],
  'Aquila Favonia':[11501,'서풍 매의 투쟁'],
  'Fillet Blade Proc':[11305,'결'],
  'Flute Proc':[11402,'화음'],
  'Kagotsurube Isshin Proc':[11416,'투명한 잇신의 기술'],
  'Skyward Blade Proc':[11502,'높은 하늘을 뚫는 이빨'],
  'Sword of Descension Proc':[11412,'현세 강림'],
  'Sword of Narzissenkreuz':[11428,'용자의 검'],
}
const artifactEffects:Record<string,[number,string]>={
  'Sea-Dyed Foam':[15022,'바다에 물든 거품'],
}

export function koreanEquipmentDamageSource(name:string):string|undefined {
  if(Object.hasOwn(weaponEffects,name)){
    const [id,effect]=weaponEffects[name]
    return `${builtinNames.weapons[id][0]} · ${effect}`
  }
  if(Object.hasOwn(artifactEffects,name)){
    const [id,effect]=artifactEffects[name]
    return `${builtinSetNames[id][0]} · ${effect}`
  }
}
