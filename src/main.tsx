import React, { useEffect, useRef, useState, createContext, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, ArrowUpFromLine, ArrowLeft, ChevronDown, Flame, Gem, Globe, Plus, Search, Shield, SlidersHorizontal, Sparkles, Swords, WandSparkles, X, Repeat2 } from 'lucide-react'
import { motion } from 'motion/react'
import { toPng } from 'html-to-image'
import { format, receiveFromExtension, saveSnapshot, loadStoredData, useViewer, db, type Artifact, type Character, type CharacterEdit, type PartyPreset, type SavedEdit } from './data'
import { artifactValue, artifactValueRank, describeMainWeights, describeWeightOptions, describeWeights, mainPropertyValue, mainPropertyWeight, propertyValue, propertyWeight, totalArtifactValue, valueProfile } from './artifactValue'
import {label,hasLocalizedLabel,elementNames,slotNames,initialLanguage,localeIndex,type LocalizedText,type Language,type CatalogGroup} from './localization'
import { DpsSimulator } from './DpsSimulator'
import { PartyDpsSimulator } from './PartyDpsSimulator'
import { canSimulate, simulationMode } from './dps'
import { artifactSetId, canRunEngine, getCombatCharacter, MAX_PARTY_SIZE } from './gcsim'
import { initialTalentLevels, talentFields } from './talents'
import { demoSnapshot } from './demoData'
import { readRoute, routeHref, type ViewerRoute } from './viewerRoute'
import {applyEdit, artifactTemplates, editFields, replaceArtifact, weaponTemplates} from './characterEdit'
import {maxWeaponLevel,maxWeaponRefinement,setWeaponLevel,setWeaponRefinement} from './weaponStats'
import {ArtifactEditor} from './ArtifactEditor'
import {CharacterPresets} from './CharacterPresets'
import {exportWorkspaceBackup,parseWorkspaceBackup,restoreWorkspaceBackup,workspaceBackupSections,type WorkspaceBackup,type WorkspaceBackupSection} from './workspaceBackup'
import './style.css'

const elements: Record<string, [string,string]> = { Pyro:['불','#f5a171'], Hydro:['물','#63c4e9'], Electro:['번개','#c69aea'], Cryo:['얼음','#a0dae4'], Anemo:['바람','#83d8bc'], Geo:['바위','#eac67f'], Dendro:['풀','#b6d77a'] }
const backupSectionLabels:Record<WorkspaceBackupSection,LocalizedText>={
  snapshot:['캐릭터 및 장비 원본 데이터','Original character and equipment data','キャラクター・装備の元データ'],
  edits:['캐릭터 수정 정보','Character edits','キャラクター編集情報'],
  partyPresets:['파티 프리셋','Party presets','パーティプリセット'],
  partyCycles:['전투 커스텀 패턴','Custom combat cycles','カスタム戦闘サイクル'],
}
const LanguageContext=createContext<Language>('ko')
function useLabels(){
  const language=useContext(LanguageContext)
  const tr=(...names:LocalizedText)=>names[localeIndex[language]]
  return {language,tr,name:(group:CatalogGroup,id:number|undefined)=>label(language,group,id),slots:slotNames.map(names=>tr(...names)),elementName:(key:string)=>elementNames[key]?tr(...elementNames[key]):key}
}
const weaponTypes: Record<number,LocalizedText> = {
  1:['한손검','Sword','片手剣'],
  11:['양손검','Claymore','両手剣'],
  12:['활','Bow','弓'],
  13:['장병기','Polearm','長柄武器'],
  10:['법구','Catalyst','法器'],
}
const weaponTypeByIdPrefix: Record<number,number> = {11:1,12:11,13:13,14:10,15:12}
function characterWeaponType(character:Character) {
  const weapon=character.weapon
  const classes:Record<string,number>={WEAPON_SWORD_ONE_HAND:1,WEAPON_CLAYMORE:11,WEAPON_BOW:12,WEAPON_POLE:13,WEAPON_CATALYST:10}
  return weapon ? weapon.type ?? weaponTypeByIdPrefix[Math.floor(weapon.id/1000)] : classes[getCombatCharacter(character)?.weaponClass??'']
}
const stars = (n:number) => '★'.repeat(Math.max(0, Math.min(5,n)))
const color = (element:string) => elements[element]?.[1] ?? '#c5b6eb'

function ArtifactScore({value,total=false}:{value:number,total?:boolean}) {
  const rank=artifactValueRank(value,total)
  return <>{value.toFixed(1)} · <em className="artifact-rank" data-rank={rank}>{rank}</em></>
}

function ArtifactCard({artifact, slot, profile}:{artifact?:Artifact,slot:number,profile:ReturnType<typeof valueProfile>}) {
  const {tr,name,slots,language}=useLabels()
  if (!artifact) return <div className="artifact empty"><Gem size={27}/><small>{slots[slot-1]}</small><span>{tr('미장착','Unequipped','未装備')}</span></div>
  return <article className="artifact">
    <div className="artifact-top"><div className="artifact-icon" data-rarity={artifact.rarity}>{artifact.icon?<img src={artifact.icon} alt="" crossOrigin="anonymous"/>:<Gem size={28}/>}<span>+{artifact.level}</span></div>
      <div><small>{slots[slot-1]}</small><h3>{name('artifacts',artifact.id)}</h3><div className="stars">{stars(artifact.rarity)}</div></div></div>
    <div className={`main-stat${mainPropertyWeight(artifact,profile)>0?' effective-main':''}`} title={`${tr('가중치','Weight','重み')} ×${mainPropertyWeight(artifact,profile).toFixed(1)} · ${tr('유효 주옵션','Effective main stats','有効メイン効果')} ${describeMainWeights(profile,language,slot)}`}><small>{artifact.main?name('properties',artifact.main.property_type):tr('주옵션','Main stat','メイン効果')}</small><strong>{format(artifact.main)}</strong><small>{tr('주옵션 밸류','Main stat value','メイン効果スコア')} {mainPropertyValue(artifact,profile).toFixed(1)}</small></div>
    <div className="substats">{artifact.subs?.map((p,i)=><div key={i} className={propertyWeight(p,profile)>0?'crit':''} title={tr('가중치','Weight','重み')+' ×'+propertyWeight(p,profile).toFixed(1)+' · '+tr('밸류','Value','スコア')+' '+propertyValue(p,profile).toFixed(1)}>
      <span className="substat-label"><span className="substat-roll-slot">{p.times !== undefined && Number.isInteger(p.times) && p.times > 0 && <span className="substat-roll" title={tr('강화 횟수','Enhancement count','強化回数')}>{p.times}</span>}</span><span>{name('properties',p.property_type)}</span></span><b>{format(p)}</b>
    </div>)}
      {!artifact.subs?.length && <small>{artifact.subs ? tr('부옵션 없음','No substats','サブ効果なし'):tr('부옵션 정보 없음','Substats unavailable','サブ効果情報なし')}</small>}</div>
    <footer><span>{artifact.set.id?name('sets',artifact.set.id):tr('세트 정보 없음','Set unavailable','セット情報なし')}</span><b>{tr('밸류','Value','スコア')} <ArtifactScore value={artifactValue(artifact,profile)}/></b></footer>
  </article>
}

function Build({character:c,gear,demoMode,onChange}:{character:Character;gear:Character[];demoMode:boolean;onChange?:(edit:CharacterEdit)=>void}) {
  const [expanded,setExpanded]=useState(false)
  const {tr,name,slots,elementName,language}=useLabels()
  const profile = valueProfile(c,language,demoMode)
  const characterName=name('characters',c.id)
  const knownWeapons=gear.flatMap(character=>character.weapon&&characterWeaponType(character)===characterWeaponType(c)?[character.weapon]:[]).filter((weapon,index,all)=>all.findIndex(item=>item.id===weapon.id&&item.level===weapon.level&&item.affix_level===weapon.affix_level&&item.promote_level===weapon.promote_level)===index)
  const weaponChoices=[...knownWeapons,...weaponTemplates.filter(weapon=>weaponTypeByIdPrefix[Math.floor(weapon.id/1000)]===characterWeaponType(c)&&!knownWeapons.some(item=>item.id===weapon.id))].sort((a,b)=>b.rarity-a.rarity||name('weapons',a.id).localeCompare(name('weapons',b.id),language))
  const artifactChoices=[...gear.flatMap(character=>character.artifacts??[]),...artifactTemplates]
  const allStats = [...(c.stats.base_properties ?? []),...(c.stats.extra_properties ?? []),...(c.stats.element_properties ?? [])]
  const core = allStats.filter(p=>[2000,2001,2002,28,20,22,23].includes(p.property_type) || ([30,40,41,42,43,44,45,46].includes(p.property_type) && parseFloat(format(p))>0))
  const sets = new Map<number,number>()
  for(const a of c.artifacts ?? []) { const key=a.set.id?artifactSetId(a.set.id):0; sets.set(key,(sets.get(key) ?? 0)+1) }
  return <motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.2}} className="build" style={{'--element': color(c.element)} as React.CSSProperties}>
    <section className="hero"><div className="hero-portrait"><img src={c.icon} alt={characterName} crossOrigin="anonymous"/></div><div className="hero-info"><div className="element-label"><span className="dot"/>{tr(elementName(c.element)+' 원소',elementName(c.element),elementName(c.element)+'元素')}</div><h1>{characterName}</h1><div className="hero-meta"><span className="stars">{stars(c.rarity)}</span>{onChange?<select aria-label={tr('캐릭터 레벨','Character level','キャラクターレベル')} value={c.level} onChange={e=>onChange({...editFields(c),level:Number(e.target.value)})}>{Array.from({length:100},(_,i)=><option key={i+1} value={i+1}>Lv. {i+1}</option>)}</select>:<span>Lv. {c.level}</span>}{onChange?<select aria-label={tr('돌파','Constellation','命ノ星座')} value={c.actived_constellation_num} onChange={e=>onChange({...editFields(c),actived_constellation_num:Number(e.target.value)})}>{Array.from({length:7},(_,i)=><option key={i} value={i}>{tr(`${i}돌`,`C${i}`,`${i}凸`)}</option>)}</select>:<span>{tr('C','C','命ノ星座 ')}{c.actived_constellation_num}</span>}</div><div className="constellations">{Array.from({length:6},(_,i)=><Sparkles key={i} size={18} className={i<c.actived_constellation_num?'active':''}/>)}</div></div><div className="hero-total"><small>{tr('전체 성유물 밸류','Total artifact value','聖遺物合計スコア')}</small><strong><ArtifactScore value={totalArtifactValue(c,demoMode)} total/></strong><span>{c.artifacts?.length ?? 0} / 5 {tr('장착','equipped','装備中')}</span></div></section>
    <section className="card talent-card">
      <div className="talent-heading">
        <h2 className="section-title"><Sparkles size={17}/>{tr('특성 레벨','Talent levels','天賦レベル')}</h2>
        {c.talents&&<small>{tr('운명의 자리 보너스 제외','Before constellation bonuses','命ノ星座ボーナス適用前')}</small>}
      </div>
      <div className="talent-level-grid">
        {talentFields.map(({key,label,abbreviation})=><div className="talent-level" key={key}>
          <span className="talent-key">{abbreviation}</span>
          <span>{tr(...label)}</span>
          {onChange?<select aria-label={tr(...label)} value={initialTalentLevels(c)[key]} onChange={e=>onChange({...editFields(c),talents:{...initialTalentLevels(c),[key]:Number(e.target.value)}})}>{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>Lv. {i+1}</option>)}</select>:<strong>{c.talents?`Lv. ${c.talents[key]}`:'—'}</strong>}
        </div>)}
      </div>
      {!c.talents&&!onChange&&<p className="muted talent-unavailable">{tr('특성 정보가 없습니다. TeyTey Sync에서 다시 조회해 주세요.','Talent data unavailable. Sync again with TeyTey Sync.','天賦情報がありません。TeyTey Syncで再同期してください。')}</p>}
    </section>
    <div className="overview">
      <section className="card stats"><div className="section-title"><Shield size={17}/>{tr('캐릭터 스탯','Character stats','キャラクターステータス')}</div><div className="stat-grid">{(expanded?allStats:core).map(p=><div className="stat-row" key={p.property_type}><span>{name('properties',p.property_type)}</span><strong>{format(p)}</strong></div>)}</div><button className="text-btn" onClick={()=>setExpanded(!expanded)}>{expanded?tr('기본 보기','Show less','基本表示'):tr('전체 상세 스탯','All stats','全ステータス')} <ChevronDown size={15} className={expanded?'rotate':''}/></button></section>
      <div className="side-info"><section className="card weapon"><div className="section-title"><Swords size={17}/>{tr('장착 무기','Equipped weapon','装備中の武器')}</div>{c.weapon ? <><div className="weapon-body"><div className="weapon-icon" data-rarity={c.weapon.rarity}>{c.weapon.icon?<img src={c.weapon.icon} alt="" crossOrigin="anonymous"/>:<Swords size={28}/>}</div><div><div className="stars">{stars(c.weapon.rarity)}</div><h2>{name('weapons',c.weapon.id)}</h2><div className="weapon-meta">Lv. {c.weapon.level} <span>R{c.weapon.affix_level}</span></div></div></div><div className="stat-grid">{[c.weapon.main,c.weapon.sub].filter(Boolean).map((p,i)=><div className="stat-row" key={i}><span>{name('properties',p?.property_type)}</span><strong>{format(p)}</strong></div>)}</div></>:<p className="muted">{tr('무기 정보 없음','Weapon unavailable','武器情報なし')}</p>}</section>
      <section className="card sets"><div className="section-title"><Gem size={17}/>{tr('성유물 세트','Artifact sets','聖遺物セット')}</div>{[...sets].sort((a,b)=>b[1]-a[1]).map(([id,count])=><div className="set-row" key={id}><span>{id?name('sets',id):tr('기타','Other','その他')}</span><b className={count>=2?'activated':''}>{count>=4?tr('4세트','4-piece','4セット'):count>=2?tr('2세트','2-piece','2セット'):tr(count+'개',count+' piece',count+'個')}</b></div>)}{!sets.size&&<p className="muted">{tr('장착한 성유물이 없습니다.','No equipped artifacts.','装備中の聖遺物はありません。')}</p>}</section></div>
    </div>
    {onChange&&<section className="card gear-edit">
      <label>{tr('무기 변경','Change weapon','武器変更')}<select value="current" onChange={e=>onChange({...editFields(c),weapon:weaponChoices[Number(e.target.value)]})}><option value="current">{name('weapons',c.weapon?.id)} · Lv. {c.weapon?.level??'—'} · R{c.weapon?.affix_level??'—'}</option>{weaponChoices.map((weapon,i)=><option key={i} value={i}>{name('weapons',weapon.id)} · Lv. {weapon.level} · R{weapon.affix_level}</option>)}</select></label>
      {c.weapon&&<div className="weapon-edit-fields">
        <label>{tr('무기 레벨','Weapon level','武器レベル')}<select value={c.weapon.level} onChange={e=>onChange({...editFields(c),weapon:setWeaponLevel(c.weapon!,Number(e.target.value),knownWeapons)})}>
          {Array.from({length:maxWeaponLevel(c.weapon.rarity)},(_,i)=><option key={i+1} value={i+1}>Lv. {i+1}</option>)}
        </select></label>
        <label>{tr('재련 단계','Refinement rank','精錬ランク')}<select value={c.weapon.affix_level} disabled={maxWeaponRefinement(c.weapon.rarity)===1} onChange={e=>onChange({...editFields(c),weapon:setWeaponRefinement(c.weapon!,Number(e.target.value))})}>
          {Array.from({length:maxWeaponRefinement(c.weapon.rarity)},(_,i)=><option key={i+1} value={i+1}>R{i+1}</option>)}
        </select></label>
      </div>}
      <small>{tr('캐릭터 레벨과 무기·성유물 옵션 차이를 반영한 추정 스탯입니다. 일부 세트·무기 효과는 DPS 시뮬레이션에서 계산됩니다.','Panel stats estimate character level and equipment changes. Some set and weapon effects are calculated by DPS simulation.','変更ステータスはキャラクターレベルと装備差分の推定値です。一部のセット・武器効果はDPS計算時に適用されます。')}</small>
      {c.weapon&&!c.weapon.main&&<small className="warning">{tr('선택한 무기는 DPS 엔진에서 계산되며, 상세 스탯은 기존 무기 기준입니다.','The selected weapon is calculated by the DPS engine; panel stats use the original weapon.','選択した武器はDPSエンジンで計算され、詳細ステータスは元の武器を基準にします。')}</small>}
    </section>}
    <div className="artifact-heading"><div className="section-title"><Gem size={18}/>{tr('장착 성유물','Equipped artifacts','装備中の聖遺物')}</div><small title={describeWeights(profile,language)}>{tr(`${profile.label} 기준: 주옵션 최대 40점 | 부옵션 최대 강화 1회 10점`,`${profile.label}: Main stat up to 40 | Max substat roll 10`,`${profile.label}基準：メイン最大40点 | サブ強化最大10点`)}</small></div>
    <div className="value-weights">{profile.source?<>
      <small><strong>{tr('유효 주옵션','Effective main stats','有効メイン効果')}</strong></small>
      {[3,4,5].map(slot=><small className="value-weight-option" key={slot}>{describeMainWeights(profile,language,slot,slots[slot-1])||slots[slot-1]}</small>)}
      <hr/>
      <small><strong>{tr('유효 부옵션','Effective substats','有効サブ効果')}</strong></small>
      {describeWeightOptions(profile,language).map(option=><small className="value-weight-option" key={option}>{option}</small>)}
      <small><a href={profile.source} target="_blank" rel="noreferrer">{tr('추천 옵션 출처','Stat recommendation source','推奨ステータスの出典')}</a>{profile.crossCheck&&<> · <a href={profile.crossCheck} target="_blank" rel="noreferrer">{tr('교차 검증 출처','Cross-check source','照合先')}</a></>}</small>
      {profile.equipmentSource&&<small><a href={profile.equipmentSource} target="_blank" rel="noreferrer">{tr('체험 장비 출처','Demo equipment source','体験装備の出典')}</a></small>}
    </>:<small>{tr('캐릭터 추천 옵션 데이터 없음','Character stat recommendations unavailable','キャラクターの推奨ステータス情報なし')}</small>}</div>
    <div className={`artifact-grid${onChange?' editing-artifacts':''}`}>{slots.map((slot,i)=>{const artifact=c.artifacts?.find(a=>a.pos===i+1);return <div className="artifact-edit-cell" key={i}><ArtifactCard slot={i+1} profile={profile} artifact={artifact}/>{onChange&&<ArtifactEditor artifact={artifact} slotLabel={slot} choices={artifactChoices.filter(a=>a.pos===i+1)} tr={tr} name={name} onChange={piece=>onChange(replaceArtifact(c,i+1,piece))}/>}</div>})}</div>
  </motion.div>
}

function App() {
  const [language,setLanguage]=useState(initialLanguage)
  useEffect(()=>{
    localStorage.setItem('viewer-language',language)
    document.documentElement.lang=language
    const index=localeIndex[language]
    const titles:LocalizedText=[
      'TeyTey 테이테이 | 원신 캐릭터 뷰어 및 DPS 시뮬레이터',
      'TeyTey | Genshin Impact Character Viewer & DPS Simulator',
      'TeyTey | 原神キャラクタービューア・DPSシミュレーター',
    ]
    const descriptions:LocalizedText=[
      '테이테이(TeyTey)는 원신 캐릭터와 장비를 조회하고 성유물 밸류를 평가하며 단일 및 최대 4인 파티 DPS를 시뮬레이션하는 무료 웹 도구입니다. 호요랩 연동과 체험 모드를 지원합니다.',
      'Review Genshin Impact character builds, score artifacts and simulate single-character or four-member party DPS for free. Try Demo mode or import your HoYoLAB data with TeyTey Sync.',
      '原神のキャラクターと装備を確認し、聖遺物スコアを評価して単体・最大4人のパーティDPSを無料で計算できます。HoYoLAB連携と体験モードに対応しています。',
    ]
    document.title=titles[index]
    document.querySelector('meta[name="description"]')?.setAttribute('content',descriptions[index])
  },[language])
  return <LanguageContext.Provider value={language}><Viewer setLanguage={setLanguage}/></LanguageContext.Provider>
}
function Viewer({setLanguage}:{setLanguage:(lang:Language)=>void}) {
  const {data:personalData}=useViewer()
  const {tr,name,language,elementName}=useLabels()
  const [route,setRoute]=useState(readRoute)
  const demoMode=route.demo
  const [editing,setEditing]=useState(false)
  const [edits,setEdits]=useState<Record<string,SavedEdit>>({})
  const [modeRevision,setModeRevision]=useState(0)
  const scope=demoMode?'demo':'personal'
  const editKey=(c:Character)=>`${scope}:${c.id}:${c.element}`
  const originalData=demoMode?demoSnapshot:personalData
  const data=editing&&originalData?{...originalData,characters:originalData.characters.map(c=>edits[editKey(c)]?applyEdit(c,edits[editKey(c)].character):c)}:originalData
  const [query,setQuery]=useState('')
  const [elementFilter,setElementFilter]=useState<string[]>([])
  const [weaponFilter,setWeaponFilter]=useState<number[]>([])
  const [rarityFilter,setRarityFilter]=useState<number[]>([])
  const [constellationFilter,setConstellationFilter]=useState<number[]>([])
  const [draftElements,setDraftElements]=useState<string[]>([])
  const [draftWeapons,setDraftWeapons]=useState<number[]>([])
  const [draftRarities,setDraftRarities]=useState<number[]>([])
  const [draftConstellations,setDraftConstellations]=useState<number[]>([])
  const detailOpen=route.characterId!==undefined
  const [lastParty,setLastParty]=useState<(number|null)[]>(()=>route.party??[])
  const party=route.party?.length?route.party:lastParty
  const [draftParty,setDraftParty]=useState<(number|null)[]>([])
  const [partyQuery,setPartyQuery]=useState('')
  const [partyDrag,setPartyDrag]=useState<{from:number,to:number|null,x:number,y:number}|null>(null)
  const partyPointer=useRef<{id:number,from:number,x:number,y:number,moved:boolean}|null>(null)
  const suppressPartyClick=useRef(false)
  const collectionScroll=useRef(0)
  const filterDialog=useRef<HTMLDialogElement>(null)
  const partyDialog=useRef<HTMLDialogElement>(null)
  const ownedCharacters=[...(data?.characters ?? [])].sort((a,b)=>b.level-a.level||b.rarity-a.rarity)
  const partySlots=draftParty.map(id=>ownedCharacters.find(c=>c.id===id))
  const draggedMember=partyDrag?partySlots[partyDrag.from]:undefined
  const partyMembers=partySlots.filter((c):c is Character=>!!c)
  const validParty=partyMembers.length>0&&partyMembers.length<=MAX_PARTY_SIZE&&partyMembers.every(canSimulate)&&(partyMembers.length===1||partyMembers.every(canRunEngine))
  const confirmedMembers=party.map(id=>ownedCharacters.find(c=>c.id===id)).filter((c):c is Character=>!!c)
  const analysisOpen=Boolean(route.party?.length&&confirmedMembers.length===route.party.filter(id=>id!==null).length&&confirmedMembers.every(canSimulate)&&(confirmedMembers.length===1||confirmedMembers.every(canRunEngine)))
  const partyCandidates=ownedCharacters.filter(c=>name('characters',c.id).toLowerCase().includes(partyQuery.trim().toLowerCase())).sort((a,b)=>Number(canRunEngine(b))-Number(canRunEngine(a))||Number(canSimulate(b))-Number(canSimulate(a)))
  function canJoinParty(character:Character,members:Character[]){
    return canSimulate(character)&&members.length<MAX_PARTY_SIZE&&(!members.length||canRunEngine(character)&&members.every(canRunEngine))
  }
  function openPartySelection(){
    if(!analysisOpen&&route.party===undefined){
      collectionScroll.current=window.scrollY
      navigate({demo:demoMode,party:[]},false,true)
    }
    setDraftParty(Array.from({length:MAX_PARTY_SIZE},(_,index)=>ownedCharacters.some(c=>c.id===party[index])?party[index]:null))
    partyPointer.current=null
    suppressPartyClick.current=false
    setPartyDrag(null)
    setPartyQuery('')
    if(!partyDialog.current?.open)partyDialog.current?.showModal()
  }
  function togglePartyMember(id:number){
    setDraftParty(previous=>{
      const valid=previous.map(member=>ownedCharacters.some(c=>c.id===member)?member:null)
      if(valid.includes(id))return valid.map(member=>member===id?null:member)
      const candidate=ownedCharacters.find(c=>c.id===id)
      const members=valid.map(member=>ownedCharacters.find(c=>c.id===member)).filter((c):c is Character=>!!c)
      const emptySlot=valid.indexOf(null)
      return candidate&&emptySlot!==-1&&canJoinParty(candidate,members)?valid.map((member,index)=>index===emptySlot?id:member):valid
    })
  }
  function getPartyDropSlot(x:number,y:number){
    const slot=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-party-slot]')
    return slot&&partyDialog.current?.contains(slot)?Number(slot.dataset.partySlot):null
  }
  function startPartyDrag(event:React.PointerEvent<HTMLButtonElement>,index:number){
    if(!event.isPrimary||event.button!==0)return
    suppressPartyClick.current=false
    partyPointer.current={id:event.pointerId,from:index,x:event.clientX,y:event.clientY,moved:false}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function movePartyDrag(event:React.PointerEvent<HTMLButtonElement>){
    const pointer=partyPointer.current
    if(!pointer||pointer.id!==event.pointerId)return
    if(!pointer.moved&&Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)<6)return
    pointer.moved=true
    suppressPartyClick.current=true
    setPartyDrag({from:pointer.from,to:getPartyDropSlot(event.clientX,event.clientY),x:event.clientX,y:event.clientY})
  }
  function finishPartyDrag(event:React.PointerEvent<HTMLButtonElement>){
    const pointer=partyPointer.current
    if(!pointer||pointer.id!==event.pointerId)return
    if(pointer.moved){
      const target=getPartyDropSlot(event.clientX,event.clientY)
      if(target!==null&&target!==pointer.from){
        setDraftParty(previous=>previous.map((member,index)=>index===pointer.from?previous[target]:index===target?previous[pointer.from]:member))
      }
    }
    partyPointer.current=null
    setPartyDrag(null)
  }
  function cancelPartyDrag(event:React.PointerEvent<HTMLButtonElement>){
    if(partyPointer.current?.id!==event.pointerId)return
    partyPointer.current=null
    setPartyDrag(null)
  }
  function navigate(next:ViewerRoute,replace=false,fromCollection=false){
    const href=routeHref(next)
    if(href!==location.pathname+location.search){
      if(replace)history.replaceState(history.state,'',href)
      else history.pushState({teyteyFromCollection:fromCollection},'',href)
    }
    setRoute(next)
  }
  useEffect(()=>{
    const onPop=()=>{
      const next=readRoute()
      if(demoMode!==next.demo){setEditing(false);setLastParty(next.party??[]);setQuery('');resetFilters()}
      else if(next.party?.length)setLastParty(next.party)
      setRoute(next)
      if(next.party?.length!==0)partyDialog.current?.close()
      filterDialog.current?.close()
      requestAnimationFrame(()=>window.scrollTo(0,next.characterId||next.party?0:collectionScroll.current))
    }
    window.addEventListener('popstate',onPop)
    return ()=>window.removeEventListener('popstate',onPop)
  },[demoMode])
  function confirmParty(){
    if(!validParty)return
    if(!analysisOpen&&!detailOpen)collectionScroll.current=window.scrollY
    const members=partySlots.map(c=>c?.id??null)
    setLastParty(members)
    partyDialog.current?.close()
    navigate({demo:demoMode,party:members},true)
    window.scrollTo(0,0)
  }
  function openFilters(){
    setDraftElements([...elementFilter])
    setDraftWeapons([...weaponFilter])
    setDraftRarities([...rarityFilter])
    setDraftConstellations([...constellationFilter])
    filterDialog.current?.showModal()
  }
  function resetFilters(){
    setElementFilter([])
    setWeaponFilter([])
    setRarityFilter([])
    setConstellationFilter([])
  }
  function openCharacter(id:number){
    collectionScroll.current=window.scrollY
    navigate({demo:demoMode,characterId:id},false,true)
    window.scrollTo(0,0)
  }
  function backToCollection(){
    if(history.state?.teyteyFromCollection)history.back()
    else navigate({demo:demoMode},true)
    requestAnimationFrame(()=>window.scrollTo(0,collectionScroll.current))
  }
  const [sort,setSort]=useState('level')
  const [status,setStatus]=useState<LocalizedText>(['저장된 데이터를 확인하는 중…','Checking saved data…','保存されたデータを確認中…'])
  const [ready,setReady]=useState(false)
  const [backupBusy,setBackupBusy]=useState(false)
  const backupDialog=useRef<HTMLDialogElement>(null)
  const [pendingBackup,setPendingBackup]=useState<WorkspaceBackup|null>(null)
  const [backupSections,setBackupSections]=useState<WorkspaceBackupSection[]>([])
  const [backupError,setBackupError]=useState('')
  const input=useRef<HTMLInputElement>(null), card=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    async function init() {
      try {
        const existing=await loadStoredData()
        setEdits(Object.fromEntries((await db.edits.toArray()).map(edit=>[edit.key,edit])))
        const received=await receiveFromExtension()
        setStatus(received?['호요랩 데이터 동기화 완료','HoYoLAB data synced','HoYoLABデータの同期完了']:existing?['저장된 데이터','Saved data','保存されたデータ']:['호요랩 확장 프로그램에서 가져오거나 JSON 파일을 선택하세요.','Import from the HoYoLAB extension or select a JSON file.','HoYoLAB拡張機能からインポートするか、JSONファイルを選択してください。'])
      } catch(e){setStatus([e instanceof Error?e.message:'데이터를 불러올 수 없습니다.',e instanceof Error?e.message:'Unable to load data.',e instanceof Error?e.message:'データを読み込めませんでした。'])}
      finally{
        const initial=readRoute()
        if(!useViewer.getState().data&&!initial.demo)navigate({...initial,demo:true},true)
        setReady(true)
      }
    }
    void init()
  },[])
  function resetCollection(){
    setQuery('');resetFilters();setLastParty([]);setDraftParty([])
    collectionScroll.current=0
    window.scrollTo(0,0)
  }
  function switchDemo(enabled:boolean){
    resetCollection()
    setEditing(false)
    navigate({demo:enabled})
    setStatus(enabled?['체험용 데이터를 표시합니다.','Showing sample data.','体験用データを表示しています。']:personalData?['저장된 데이터','Saved data','保存されたデータ']:['캐릭터 데이터를 가져오세요.','Import character data.','キャラクターデータをインポートしてください。'])
  }
  function toggleEditing(){
    setEditing(value=>!value)
    setModeRevision(value=>value+1)
  }
  async function updateEdit(c:Character,character:CharacterEdit){
    const key=editKey(c)
    const record={key,scope,character}
    setEdits(previous=>({...previous,[key]:record}))
    try { await db.edits.put(record) }
    catch { setStatus(['수정 데이터를 저장하지 못했습니다.','Could not save edited data.','変更データを保存できませんでした。']) }
  }
  async function loadPartyPreset(preset:PartyPreset){
    if(preset.scope!==scope||!preset.members.length||preset.members.length>MAX_PARTY_SIZE||new Set(preset.members.map(member=>member.characterId)).size!==preset.members.length||!preset.members.every(member=>ownedCharacters.some(c=>c.id===member.characterId&&c.element===member.element)))throw Error('Invalid party preset')
    const records:SavedEdit[]=preset.members.map(member=>({key:`${preset.scope}:${member.characterId}:${member.element}`,scope:preset.scope,character:member.character}))
    await db.transaction('rw',db.edits,()=>db.edits.bulkPut(records))
    setEdits(previous=>({...previous,...Object.fromEntries(records.map(record=>[record.key,record]))}))
    setLastParty(Array.from({length:MAX_PARTY_SIZE},(_,index)=>preset.members[index]?.characterId??null))
    setEditing(false)
    setModeRevision(value=>value+1)
  }
  async function resetEdits(){
    if(!window.confirm(tr('모든 캐릭터의 변경 정보를 초기화할까요?','Reset all character edits?','すべてのキャラクターの変更情報を初期化しますか？')))return
    try {
      await db.edits.where('scope').equals(scope).delete()
      setEdits(previous=>Object.fromEntries(Object.entries(previous).filter(([,edit])=>edit.scope!==scope)))
      setModeRevision(value=>value+1)
      setStatus(['변경 정보를 초기화했습니다.','Character edits reset.','変更情報を初期化しました。'])
    } catch { setStatus(['변경 정보를 초기화하지 못했습니다.','Could not reset character edits.','変更情報を初期化できませんでした。']) }
  }
  async function importFile(file?:File) {
    if(!file)return
    setBackupBusy(true)
    try {
      const value=JSON.parse(await file.text())
      if(value?.type==='teytey-backup'){
        const backup=parseWorkspaceBackup(value)
        setPendingBackup(backup)
        setBackupSections(backup.snapshot?['snapshot']:[])
        setBackupError('')
        backupDialog.current?.showModal()
        return
      }
      await saveSnapshot(value);switchDemo(false);setStatus(['JSON 가져오기 완료','JSON imported','JSONのインポート完了'])
    }
    catch(e){setStatus(['가져오기 실패 · '+(e instanceof Error?e.message:'파일을 확인하세요.'),'Import failed · '+(e instanceof Error?e.message:'Check the file.'),'インポートに失敗しました · '+(e instanceof Error?e.message:'ファイルを確認してください。')])}
    finally{setBackupBusy(false);if(input.current) input.current.value=''}
  }
  async function confirmBackupRestore(){
    if(!pendingBackup||!backupSections.length||backupBusy)return
    setBackupBusy(true)
    setBackupError('')
    try{
      const restoredEdits=await restoreWorkspaceBackup(pendingBackup,backupSections)
      const restoredSnapshot=backupSections.includes('snapshot')&&pendingBackup.snapshot!==null
      if(restoredSnapshot){
        switchDemo(false)
        if(!demoMode)setEditing(editing)
      }
      if(backupSections.includes('edits')){
        setEdits(Object.fromEntries(restoredEdits.map(edit=>[edit.key,edit])))
        setEditing(restoredEdits.some(edit=>edit.scope===(restoredSnapshot?'personal':scope)))
      }
      if(backupSections.includes('edits')||backupSections.includes('partyCycles'))setModeRevision(value=>value+1)
      setStatus(['선택한 백업 항목을 복원했습니다.','Selected backup items restored.','選択したバックアップ項目を復元しました。'])
      backupDialog.current?.close()
    }catch(e){setBackupError(e instanceof Error?e.message:tr('백업을 복원하지 못했습니다.','Could not restore backup.','バックアップを復元できませんでした。'))}
    finally{setBackupBusy(false)}
  }
  const chars=(data?.characters ?? []).filter(c=>
    (!elementFilter.length||elementFilter.includes(c.element)) &&
    (!weaponFilter.length||weaponFilter.includes(characterWeaponType(c) ?? -1)) &&
    (!rarityFilter.length||rarityFilter.includes(c.rarity)) &&
    (!constellationFilter.length||constellationFilter.includes(c.actived_constellation_num)) &&
    name('characters',c.id).toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b)=>{
    if(sort==='name')return name('characters',a.id).localeCompare(name('characters',b.id),language)
    if(sort==='value')return totalArtifactValue(b,demoMode)-totalArtifactValue(a,demoMode)
    if(sort==='levelAsc')return a.level-b.level||b.rarity-a.rarity
    if(sort==='constellation')return b.actived_constellation_num-a.actived_constellation_num||b.level-a.level||b.rarity-a.rarity
    if(sort==='constellationAsc')return a.actived_constellation_num-b.actived_constellation_num||b.level-a.level||b.rarity-a.rarity
    return b.level-a.level||b.rarity-a.rarity
  })
  const current=detailOpen?data?.characters.find(c=>c.id===route.characterId):undefined
  useEffect(()=>{
    if(!ready)return
    if(detailOpen&&!current)navigate({demo:demoMode},true)
    else if(route.party?.length&&!analysisOpen)navigate({demo:demoMode,party:[]},true)
    else if(route.party?.length===0&&!partyDialog.current?.open)openPartySelection()
  },[ready,demoMode,detailOpen,current?.id,route.party,analysisOpen])
  const filterCount=elementFilter.length+weaponFilter.length+rarityFilter.length+constellationFilter.length
  const guideHref=import.meta.env.BASE_URL+tr('guide.html','guide.en.html','guide.ja.html')
  function downloadFile(value:unknown,filename:string) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
    const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  async function download(){
    setBackupBusy(true)
    try{
      downloadFile(await exportWorkspaceBackup(),'teytey-backup-'+Date.now()+'.json')
      setStatus(['백업 파일을 저장했습니다.','Backup downloaded.','バックアップを保存しました。'])
    }catch{
      setStatus(['백업 파일을 저장하지 못했습니다.','Could not create backup.','バックアップを保存できませんでした。'])
    }finally{setBackupBusy(false)}
  }
  async function saveImage(){
    if(!card.current||!current)return
    try{const url=await toPng(card.current,{pixelRatio:2,backgroundColor:'#151d29'});const a=document.createElement('a');a.href=url;a.download=(demoMode?'teytey-demo-':'')+name('characters',current.id)+'.png';a.click();setStatus(['빌드 이미지 저장 완료','Build image saved','ビルド画像を保存しました'])}
    catch{setStatus(['이미지를 저장하지 못했습니다. 이미지 서버 연결을 확인하세요.','Could not save the image. Check the image server connection.','画像を保存できませんでした。画像サーバーへの接続を確認してください。'])}
  }
  return <div className="app">
    <header><div className="brand"><div className="brand-icon"><WandSparkles size={23}/></div><strong>TeyTey</strong></div><div className="header-actions"><div className="language-select"><Globe size={16} aria-hidden="true"/><select aria-label={tr('언어','Language','言語')} value={language} onChange={e=>{setLanguage(e.target.value as Language);setQuery('')}}><option value="ko">한국어</option><option value="en">English</option><option value="ja">日本語</option></select></div><input ref={input} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e.target.files?.[0])}/><button type="button" className={editing?'primary':''} aria-pressed={editing} disabled={!ready||!originalData} onClick={toggleEditing}>{editing?tr('호요랩 기반','HoYoLAB build','HoYoLABベース'):tr('캐릭터 수정','Edit characters','キャラクター編集')}</button>{editing&&<button type="button" onClick={()=>void resetEdits()}>{tr('변경 정보 초기화','Reset changes','変更情報をリセット')}</button>}<button onClick={()=>input.current?.click()} disabled={!ready||backupBusy} className="primary"><ArrowUpFromLine size={16}/> {tr('가져오기','Import','インポート')}</button><button onClick={()=>void download()} disabled={!ready||backupBusy} title={tr('JSON 백업','JSON backup','JSONバックアップ')}><ArrowDownToLine size={16}/><span>{tr('백업','Backup','バックアップ')}</span></button><button type="button" disabled={!ready} className={demoMode?'':'primary'} onClick={()=>switchDemo(!demoMode)}>{demoMode?tr(personalData?'내 데이터로 돌아가기':'체험 종료',personalData?'Return to my data':'Exit demo',personalData?'自分のデータに戻る':'体験を終了'):tr('체험 모드','Demo mode','体験モード')}</button><a className="header-guide" href={guideHref} target="_blank" rel="noreferrer">{tr('사용 가이드','User guide','使い方ガイド')}</a></div></header>
    <div className="workspace collection-workspace"><main className={analysisOpen?'collection-main dps-main':current?'detail-main':'collection-main'}>
    {ready&&demoMode&&<div className="demo-banner">
      <strong><Sparkles size={17}/>{tr('체험 모드','Demo mode','体験モード')}</strong><p>{tr('샘플 빌드 · Lv. 90 · 0돌 · 특성 Lv. 10 · 성유물 +16~20. 캐릭터별 추천 장비를 장착하며 성유물 부옵션과 표시 스탯은 체험용 예시입니다.','Sample builds · Lv. 90 · C0 · Talents Lv. 10 · Artifacts +16–20. Each character uses recommended equipment with illustrative artifact rolls and displayed stats.','サンプルビルド · Lv. 90 · 無凸 · 天賦 Lv. 10 · 聖遺物 +16～20。キャラクター別の推奨装備を使用し、聖遺物のサブ効果や表示ステータスは体験用の例です。')}</p>
    </div>}
    {analysisOpen?(confirmedMembers.length>1 ? <PartyDpsSimulator key={`${confirmedMembers.map(c=>`${c.id}:${c.element}`).join(',')}:${data?.exportedAt}:${modeRevision}`} characters={confirmedMembers} demoMode={demoMode} tr={tr} name={name} color={color} onEdit={openPartySelection} onBack={backToCollection}/> : confirmedMembers[0] ? <DpsSimulator key={`${confirmedMembers[0].id}:${confirmedMembers[0].element}:${data?.exportedAt}:${modeRevision}`} character={confirmedMembers[0]} demoMode={demoMode} tr={tr} name={name} onEdit={openPartySelection} onBack={backToCollection}/> : null):<>
    <div className="topline collection-heading"><div>
      {current&&<button className="back-button" onClick={backToCollection}><ArrowLeft size={17}/>{tr('모든 캐릭터','All characters','全キャラクター')}</button>}
      <div className="collection-title-row">
        {current?<h2>{name('characters',current.id)}</h2>:<h1>{tr('모든 캐릭터','All characters','全キャラクター')} {data&&<span className="collection-count">{data.characters.length}</span>}</h1>}
        {!current&&<div className="collection-title-actions"><CharacterPresets key={scope} scope={scope} characters={ready?ownedCharacters:[]} party={party} tr={tr} characterName={id=>name('characters',id)} onLoad={loadPartyPreset}/><button type="button" className="primary dps-menu-item" disabled={!ready||!data} onClick={openPartySelection} aria-haspopup="dialog"><Swords size={17}/>{tr('DPS 측정','DPS Analysis','DPS測定')}</button></div>}
      </div>
      <p>{demoMode?tr('캐릭터별 추천 장비를 장착한 샘플 캐릭터','Sample characters with recommended equipment','推奨装備を使ったサンプルキャラクター'):data ? tr('최근 갱신 ','Last updated ','最終更新 ')+new Date(data.exportedAt).toLocaleString(language) : tr('호요랩에서 가져온 캐릭터와 장비를 확인하세요.','View characters and gear imported from HoYoLAB.','HoYoLABから取得したキャラクターと装備を確認できます。')}</p></div>
      {current&&<button onClick={()=>void saveImage()}><ArrowDownToLine size={16}/> {tr('카드 저장','Save card','カードを保存')}</button>}
    </div><div role="status" className="notice">{tr(...status)}</div>
    {data && data.characters.some(c=>!hasLocalizedLabel(language,'characters',c.id) || (c.weapon&&!hasLocalizedLabel(language,'weapons',c.weapon.id)) || c.artifacts?.some(a=>!hasLocalizedLabel(language,'artifacts',a.id)||!hasLocalizedLabel(language,'sets',a.set.id))) && <div className="notice warning">{tr('일부 항목의 내장 번역이 없어 ID가 표시됩니다.','Some items are missing built-in translations and are displayed by ID.','一部の項目に内蔵翻訳がないため、IDで表示されます。')}</div>}
    {data && (data.report.missing.length>0||data.report.issues.length>0) && <div className="notice warning">{tr('일부 데이터 확인 필요','Some data needs review','一部のデータを確認してください')} · {tr('누락','Missing','未取得')} {data.report.missing.length} · {tr('오류','Issues','要確認')} {data.report.issues.length}</div>}
    {current?<div ref={card} className="capture"><Build key={current.id} character={current} demoMode={demoMode} gear={demoMode?demoSnapshot.characters:[...(originalData?.characters??[]),...demoSnapshot.characters]} onChange={editing?edit=>void updateEdit(current,edit):undefined}/></div>:data?<section className="collection-panel">
      <div className="collection-toolbar">
        <div className="search collection-search"><Search size={18}/><input aria-label={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button onClick={()=>setQuery('')} title={tr('검색 초기화','Clear search','検索をクリア')}><X size={15}/></button>}</div>
        <div className="collection-controls">
          <select value={sort} onChange={e=>setSort(e.target.value)} aria-label={tr('캐릭터 정렬','Sort characters','キャラクターの並べ替え')}>
            <option value="level">{tr('레벨 내림차순','Level descending','レベル降順')}</option>
            <option value="levelAsc">{tr('레벨 오름차순','Level ascending','レベル昇順')}</option>
            <option value="constellation">{tr('돌파 내림차순','Constellation descending','命ノ星座降順')}</option>
            <option value="constellationAsc">{tr('돌파 오름차순','Constellation ascending','命ノ星座昇順')}</option>
            <option value="name">{tr('이름순','Name','名前順')}</option>
            <option value="value">{tr('성유물 밸류순','Artifact value','聖遺物スコア順')}</option>
          </select>
          <button onClick={openFilters} className={filterCount?'filter-active':''}><SlidersHorizontal size={17}/>{tr('필터','Filters','フィルター')}{filterCount>0&&<span className="filter-count">{filterCount}</span>}</button>
        </div>
      </div>
      <div className="collection-summary"><span>{chars.length} / {data.characters.length} {tr('명','characters','人')}</span>
        {filterCount>0&&<div className="active-filters">{elementFilter.map(key=><span key={key} style={{color:color(key)}}>{elementName(key)}</span>)}{weaponFilter.map(key=><span key={key}>{tr(...weaponTypes[key])}</span>)}{rarityFilter.map(key=><span key={key}>{tr(`${key}성`,`${key}-star`,`星${key}`)}</span>)}{constellationFilter.map(key=><span key={key}>{tr(`${key}돌`,`C${key}`,`${key}凸`)}</span>)}<button onClick={resetFilters}>{tr('필터 초기화','Clear filters','フィルターをクリア')}</button></div>}
      </div>
      {chars.length>0?<div className="character-grid">{chars.map(c=><button key={c.id} className="character-card" onClick={()=>openCharacter(c.id)} style={{'--element':color(c.element)} as React.CSSProperties} aria-label={name('characters',c.id)+' · Lv.'+c.level}>
        <div className="character-portrait" data-rarity={c.rarity}>
          {c.icon?<img src={c.icon} alt="" loading="lazy"/>:<div className="missing-portrait"><Sparkles size={38}/></div>}
          <span className="character-element"><span className="dot"/>{elementName(c.element)}</span>
          <span className="character-constellation">{tr('C','C','凸')}{c.actived_constellation_num}</span>
          <span className="character-stars">{stars(c.rarity)}</span>
        </div>
        <div className="character-level">Lv. {c.level}</div>
        <strong className="character-name">{name('characters',c.id)}</strong>
        <small className="character-artifact-score" title={tr('전체 성유물 밸류','Total artifact value','聖遺物合計スコア')}>(<ArtifactScore value={totalArtifactValue(c,demoMode)} total/>)</small>
      </button>)}</div>:<div className="blank"><Search size={32}/><h2>{tr('검색 결과가 없습니다','No search results','検索結果がありません')}</h2><p>{tr('검색어나 필터를 변경하세요.','Change the search or filters.','検索条件またはフィルターを変更してください。')}</p><button onClick={()=>{setQuery('');resetFilters()}}>{tr('전체 보기','Show all','すべて表示')}</button></div>}
    </section>:<div className="blank"><div className="blank-icon"><Flame size={38}/></div><h2>{ready?tr('캐릭터 정보를 가져오세요','Import character data','キャラクターデータをインポート'):tr('데이터를 불러오는 중','Loading data','データを読み込み中')}</h2><p>{tr('호요랩 원신 전적에서 확장 프로그램을 실행하거나 저장한 JSON을 선택하세요.','Run the extension on the HoYoLAB Battle Chronicle or select a saved JSON file.','HoYoLABの原神戦績で拡張機能を実行するか、保存済みのJSONを選択してください。')}</p><button className="primary" onClick={()=>input.current?.click()}><ArrowUpFromLine size={18}/> JSON {tr('가져오기','Import','インポート')}</button></div>}
    </>}
    <dialog ref={backupDialog} className="filter-dialog" aria-labelledby="backup-title" onCancel={e=>{if(backupBusy)e.preventDefault()}} onClose={()=>setPendingBackup(null)}>
      <div className="filter-dialog-body">
        <div className="filter-dialog-heading"><h2 id="backup-title">{tr('백업 복원','Restore backup','バックアップ復元')}</h2><button type="button" disabled={backupBusy} onClick={()=>backupDialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button></div>
        <fieldset disabled={backupBusy}>
          <legend>{tr('복원할 항목을 선택하세요.','Select items to restore.','復元する項目を選択してください。')}</legend>
          <p className="backup-restore-note">{tr('선택한 항목의 동일한 저장값은 덮어쓰고 나머지 데이터는 유지합니다.','Matching saved entries in selected items will be overwritten. All other data is kept.','選択した項目の一致する保存データを上書きし、それ以外のデータは保持します。')}</p>
          <div className="filter-options backup-restore-options">
            {workspaceBackupSections.map(section=><label key={section}><input type="checkbox" disabled={section==='snapshot'&&!pendingBackup?.snapshot} checked={backupSections.includes(section)} onChange={e=>setBackupSections(previous=>e.target.checked?[...previous,section]:previous.filter(item=>item!==section))}/>{tr(...backupSectionLabels[section])}</label>)}
          </div>
        </fieldset>
        {backupError&&<p className="backup-restore-note" role="alert">{backupError}</p>}
        <div className="filter-dialog-actions"><button type="button" disabled={backupBusy} onClick={()=>backupDialog.current?.close()}>{tr('취소','Cancel','キャンセル')}</button><button type="button" className="primary" disabled={backupBusy||!backupSections.length} onClick={()=>void confirmBackupRestore()}>{tr('복원','Restore','復元')}</button></div>
      </div>
    </dialog>
    <dialog ref={filterDialog} className="filter-dialog" aria-labelledby="filter-title" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
      <div className="filter-dialog-body">
        <div className="filter-dialog-heading"><h2 id="filter-title">{tr('필터','Filters','フィルター')}</h2><button onClick={()=>filterDialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button></div>
        <fieldset><legend>{tr('원소','Element','元素')}</legend><div className="filter-options">{Object.keys(elements).map(key=><label key={key} style={{'--option-color':color(key)} as React.CSSProperties}><input type="checkbox" checked={draftElements.includes(key)} onChange={e=>setDraftElements(list=>e.target.checked?[...list,key]:list.filter(item=>item!==key))}/><span className="option-dot"/>{elementName(key)}</label>)}</div></fieldset>
        <fieldset><legend>{tr('무기','Weapon','武器')}</legend><div className="filter-options">{[1,11,12,13,10].map(key=><label key={key}><input type="checkbox" checked={draftWeapons.includes(key)} onChange={e=>setDraftWeapons(list=>e.target.checked?[...list,key]:list.filter(item=>item!==key))}/>{tr(...weaponTypes[key])}</label>)}</div></fieldset>
        <fieldset><legend>{tr('희귀도','Rarity','レアリティ')}</legend><div className="filter-options">{[5,4].map(key=><label key={key}><input type="checkbox" checked={draftRarities.includes(key)} onChange={e=>setDraftRarities(list=>e.target.checked?[...list,key]:list.filter(item=>item!==key))}/>{tr(`${key}성`,`${key}-star`,`星${key}`)}</label>)}</div></fieldset>
        <fieldset><legend>{tr('돌파','Constellation','命ノ星座')}</legend><div className="filter-options">{[0,1,2,3,4,5,6].map(key=><label key={key}><input type="checkbox" checked={draftConstellations.includes(key)} onChange={e=>setDraftConstellations(list=>e.target.checked?[...list,key]:list.filter(item=>item!==key))}/>{tr(`${key}돌`,`C${key}`,`${key}凸`)}</label>)}</div></fieldset>
        <div className="filter-dialog-actions"><button onClick={()=>{setDraftElements([]);setDraftWeapons([]);setDraftRarities([]);setDraftConstellations([])}}>{tr('초기화','Reset','リセット')}</button><button className="primary" onClick={()=>{setElementFilter(draftElements);setWeaponFilter(draftWeapons);setRarityFilter(draftRarities);setConstellationFilter(draftConstellations);filterDialog.current?.close()}}>{tr('확인','Apply','確認')}</button></div>
      </div>
    </dialog>
    <dialog ref={partyDialog} className="party-dialog" aria-labelledby="party-title" onClose={()=>{if(readRoute().party?.length===0)backToCollection()}} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
      <div className="party-dialog-body">
        <div className="party-dialog-heading">
          <div><h2 id="party-title">{tr('DPS 파티 선택','Select DPS party','DPSパーティ選択')}</h2><p>{tr('최대 4명을 선택하세요. 로테이션 번호 순서대로 전투하고 교대합니다.','Select up to four characters. They fight and swap in rotation order.','最大4人を選択してください。ローテーション番号順に戦闘・交代します。')}</p></div>
          <button onClick={()=>partyDialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button>
        </div>
        <div className="party-summary">
          <div className="party-section-title"><strong>{tr('로테이션 순서','Rotation order','ローテーション順')}</strong><span aria-live="polite">{partyMembers.length} / {MAX_PARTY_SIZE}</span></div>
          <div className="party-slots">
            {Array.from({length:MAX_PARTY_SIZE},(_,index)=>{
              const member=partySlots[index]
              const dragClass=partyDrag?.from===index?' dragging':partyDrag?.to===index?' drop-target':''
              return member?<button key={index} data-party-slot={index} className={'party-slot filled'+dragClass} onPointerDown={event=>startPartyDrag(event,index)} onPointerMove={movePartyDrag} onPointerUp={finishPartyDrag} onPointerCancel={cancelPartyDrag} onLostPointerCapture={cancelPartyDrag} onDragStart={event=>event.preventDefault()} onClick={event=>{if(event.detail&&suppressPartyClick.current){suppressPartyClick.current=false;return}togglePartyMember(member.id)}} aria-label={`${index+1}. ${name('characters',member.id)} · ${tr('선택 해제','Remove','選択解除')}`}>
                <span className="party-slot-order">{index+1}</span>
                <div className="party-slot-avatar" data-rarity={member.rarity}>{member.icon?<img src={member.icon} alt="" draggable={false}/>:<Sparkles size={24}/>}</div>
                <span>{name('characters',member.id)}</span><X size={14} className="party-slot-remove"/>
              </button>:<div key={index} data-party-slot={index} className={'party-slot'+dragClass} aria-label={`${index+1}. ${tr('빈 자리','Empty slot','空き枠')}`}><span className="party-slot-order">{index+1}</span><Plus size={22}/><small>{tr('빈 자리','Empty slot','空き枠')}</small></div>
            })}
          </div>
          {partyDrag&&draggedMember&&<div className="party-slot-avatar party-drag-avatar" data-rarity={draggedMember.rarity} style={{left:partyDrag.x,top:partyDrag.y}} aria-hidden="true">{draggedMember.icon?<img src={draggedMember.icon} alt="" draggable={false}/>:<Sparkles size={24}/>}</div>}
          <p className="party-order-note"><Repeat2 size={15}/>{tr('캐릭터를 드래그하여 자리를 바꿀 수 있습니다. 빈 자리는 건너뛰며 마지막 캐릭터 이후 첫 캐릭터로 교대합니다.','Drag characters to swap slots. Empty slots are skipped, and the rotation returns to the first character after the last.','キャラクターをドラッグして位置を入れ替えられます。空き枠はスキップし、最後のキャラクターから最初に戻ります。')}</p>
          <small>{tr('파티 측정은 gcsim 지원 캐릭터로 구성할 수 있습니다. 단일 전용 캐릭터는 혼자 선택하세요.','Party simulation requires gcsim-supported characters. Select single-only characters individually.','パーティ測定はgcsim対応キャラクターのみです。単体専用キャラクターは1人で選択してください。')}</small>
        </div>
        <div className="party-roster-heading">
          <strong>{demoMode?tr('샘플 캐릭터','Sample characters','サンプルキャラクター'):tr('보유 캐릭터','Owned characters','所持キャラクター')} <small>{ownedCharacters.length}</small></strong>
          <div className="search party-search"><Search size={17}/><input aria-label={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={partyQuery} onChange={e=>setPartyQuery(e.target.value)}/>{partyQuery&&<button onClick={()=>setPartyQuery('')} aria-label={tr('검색 초기화','Clear search','検索をクリア')}><X size={15}/></button>}</div>
        </div>
        <div className="party-roster">
          {partyCandidates.map(c=>{
            const position=partySlots.findIndex(member=>member?.id===c.id)
            const selected=position!==-1
            return <button key={c.id} className={'party-character'+(selected?' selected':'')} style={{'--element':color(c.element)} as React.CSSProperties} aria-pressed={selected} disabled={!selected&&!canJoinParty(c,partyMembers)} onClick={()=>togglePartyMember(c.id)}>
              <div className="character-portrait" data-rarity={c.rarity}>
                {c.icon?<img src={c.icon} alt="" loading="lazy"/>:<div className="missing-portrait"><Sparkles size={28}/></div>}
                <span className="party-element"><span className="dot"/>{elementName(c.element)}</span>
                {selected&&<span className="party-selection-order">{position+1}</span>}
              </div>
              <strong>{name('characters',c.id)}</strong><small>Lv. {c.level} · {simulationMode(c)==='gcsim'?tr('파티 가능','Party supported','パーティ対応'):simulationMode(c)==='fallback'?tr('단일 전용','Single only','単体専用'):tr('데이터 누락','Unavailable','未対応')}</small>
            </button>
          })}
          {!partyCandidates.length&&<p className="party-empty">{ownedCharacters.length?tr('검색 결과가 없습니다.','No search results.','検索結果がありません。'):tr('캐릭터 데이터를 먼저 가져오세요.','Please import character data first.','キャラクターデータを先にインポートしてください。')}</p>}
        </div>
        <div className="party-dialog-actions"><button onClick={()=>partyDialog.current?.close()}>{tr('취소','Cancel','キャンセル')}</button><button className="primary" disabled={!validParty} onClick={confirmParty}>{tr('확인','Confirm','確認')}</button></div>
      </div>
    </dialog>
    </main></div><footer className="app-footer"><a className="privacy-link" href={guideHref} target="_blank" rel="noreferrer">{tr('서비스 소개 및 사용 가이드','About & user guide','サービス紹介・使い方ガイド')}</a><a className="privacy-link" href={import.meta.env.BASE_URL+'licenses.html'} target="_blank" rel="noreferrer">{tr('오픈소스 · 소스 다운로드','Open source · Source download','オープンソース · ソースダウンロード')} (AGPL v3+)</a><a className="privacy-link" href={import.meta.env.BASE_URL+'privacy.html'} target="_blank" rel="noreferrer">{tr('개인정보처리방침','Privacy policy','プライバシーポリシー')}</a></footer></div>
}
createRoot(document.getElementById('root')!).render(<App/>)
