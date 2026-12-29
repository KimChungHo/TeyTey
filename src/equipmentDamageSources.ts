import {builtinNames} from './builtinNames'
import {builtinSetNames} from './builtinArtifactNames'
import type {LocalizedText} from './localization'

// Damage source labels from the pinned gcsim engine and localized passive names from genshin-db 5.2.18.
const weaponEffects:Record<string,[number,string,string]>={
  'End of the Line Proc':[15418,'찢어진 그물','ネットブレーカー'],
  "King's Squire Proc":[15417,'미궁의 왕의 가르침','迷宮の王の教え'],
  'Messenger Proc':[15305,'명적 발사','矢文'],
  'Sunfire Arrow':[15424,'옛길에 내리쬐는 태양 (태양의 화살)','陽炎古道 (陽炎の矢)'],
  'Sequence of Solitude Proc':[15432,'조용한 사격','サイレント・トリガー'],
  'Skyward Harp Proc':[15501,'하늘에 메아리치는 노래','天に響く詩'],
  'Viridescent':[15409,'청록색의 바람','蒼翠の風'],
  'Ash-Graven Drinking Horn Proc':[14427,'투팍의 손아귀','トゥパック·グリップ'],
  'Frostbearer Proc':[14412,'서리의 매장','霜の埋葬'],
  'Eye of Preception Proc':[14409,'메아리','響き'],
  'Eye of Perception Proc':[14409,'메아리','響き'],
  'Skyward Atlas Proc':[14501,'사방을 떠다니는 뭉게구름','四方浮遊する霊雲'],
  'Debate Club Proc':[12305,'직설','率直に話を言え'],
  'Prototype Archaic Proc':[12406,'분쇄','粉砕'],
  'Luxurious Sea-Lord Proc':[12412,'바다의 승리','海の勝利'],
  'Skyward Pride Proc':[12501,'맑은 하늘을 가르는 용의 척추','晴れ空を裂く龍の骨'],
  'Starsilver Proc':[12411,'서리의 매장','霜の埋葬'],
  'Crescent Pike Proc':[13403,'에너지 주입 바늘','注入の針'],
  'Dragonspine Proc':[13409,'서리의 매장','霜の埋葬'],
  'Halberd Proc':[13302,'무게','過重'],
  'Skyward Spine Proc':[13502,'검은 날개를 절단하는 이빨','黒翼を切り裂く鋭牙'],
  'Aquila Favonia':[11501,'서풍 매의 투쟁','西風の鷹の抗い'],
  'Fillet Blade Proc':[11305,'결','切り捨て'],
  'Flute Proc':[11402,'화음','和音'],
  'Kagotsurube Isshin Proc':[11416,'투명한 잇신의 기술','澄·一心伝'],
  'Skyward Blade Proc':[11502,'높은 하늘을 뚫는 이빨','高天を貫く牙'],
  'Sword of Descension Proc':[11412,'현세 강림','降世'],
  'Sword of Narzissenkreuz':[11428,'용자의 검','勇者の剣'],
}
const artifactEffects:Record<string,[number,string,string]>={
  'Sea-Dyed Foam':[15022,'바다에 물든 거품','海染の泡'],
}

export function equipmentDamageSourceLabels(name:string):LocalizedText|undefined {
  if(Object.hasOwn(weaponEffects,name)){
    const [id,ko,ja]=weaponEffects[name]
    return [`${builtinNames.weapons[id][0]} · ${ko}`,name,`${builtinNames.weapons[id][2]} · ${ja}`]
  }
  if(Object.hasOwn(artifactEffects,name)){
    const [id,ko,ja]=artifactEffects[name]
    return [`${builtinSetNames[id][0]} · ${ko}`,name,`${builtinSetNames[id][2]} · ${ja}`]
  }
}
