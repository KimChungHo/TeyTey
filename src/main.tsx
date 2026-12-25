import React, { useEffect, useRef, useState, createContext, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, ArrowUpFromLine, ArrowLeft, ChevronDown, Flame, Gem, Plus, Search, Shield, SlidersHorizontal, Sparkles, Swords, WandSparkles, X } from 'lucide-react'
import { motion } from 'motion/react'
import { toPng } from 'html-to-image'
import { format, receiveFromExtension, saveSnapshot, saveCatalogs, loadStoredData, useViewer, type Artifact, type Character } from './data'
import { artifactValue, describeWeights, propertyValue, propertyWeight, totalArtifactValue, valueProfile } from './artifactValue'
import {label,hasLocalizedLabel,elementNames,slotNames,initialLanguage,localeIndex,type LocalizedText,type Language,type CatalogGroup} from './localization'
import './style.css'

const elements: Record<string, [string,string]> = { Pyro:['불','#f5a171'], Hydro:['물','#63c4e9'], Electro:['번개','#c69aea'], Cryo:['얼음','#a0dae4'], Anemo:['바람','#83d8bc'], Geo:['바위','#eac67f'], Dendro:['풀','#b6d77a'] }
const LanguageContext=createContext<Language>('ko')
function useLabels(){
  const language=useContext(LanguageContext)
  const catalogs=useViewer(state=>state.catalogs)
  const tr=(...names:LocalizedText)=>names[localeIndex[language]]
  return {language,catalogs,tr,name:(group:CatalogGroup,id:number|undefined)=>label(catalogs,language,group,id),slots:slotNames.map(names=>tr(...names)),elementName:(key:string)=>elementNames[key]?tr(...elementNames[key]):key}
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
  return weapon ? weapon.type ?? weaponTypeByIdPrefix[Math.floor(weapon.id/1000)] : undefined
}
const stars = (n:number) => '★'.repeat(Math.max(0, Math.min(5,n)))
const color = (element:string) => elements[element]?.[1] ?? '#c5b6eb'

function ArtifactCard({artifact, slot, profile}:{artifact?:Artifact,slot:number,profile:ReturnType<typeof valueProfile>}) {
  const {tr,name,slots}=useLabels()
  if (!artifact) return <div className="artifact empty"><Gem size={27}/><small>{slots[slot-1]}</small><span>{tr('미장착','Unequipped','未装備')}</span></div>
  return <article className="artifact">
    <div className="artifact-top"><div className="artifact-icon" data-rarity={artifact.rarity}><img src={artifact.icon} alt="" crossOrigin="anonymous"/><span>+{artifact.level}</span></div>
      <div><small>{slots[slot-1]}</small><h3>{name('artifacts',artifact.id)}</h3><div className="stars">{stars(artifact.rarity)}</div></div></div>
    <div className="main-stat"><small>{artifact.main?name('properties',artifact.main.property_type):tr('주옵션','Main stat','メイン効果')}</small><strong>{format(artifact.main)}</strong></div>
    <div className="substats">{artifact.subs?.map((p,i)=><div key={i} className={propertyWeight(p,profile)>0?'crit':''} title={tr('가중치','Weight','重み')+' ×'+propertyWeight(p,profile).toFixed(1)+' · '+tr('밸류','Value','スコア')+' '+propertyValue(p,profile).toFixed(1)}><span>{name('properties',p.property_type)}</span><b>{format(p)}</b></div>)}
      {!artifact.subs?.length && <small>{artifact.subs ? tr('부옵션 없음','No substats','サブ効果なし'):tr('부옵션 정보 없음','Substats unavailable','サブ効果情報なし')}</small>}</div>
    <footer><span>{artifact.set.id?name('sets',artifact.set.id):tr('세트 정보 없음','Set unavailable','セット情報なし')}</span><b>{tr('밸류','Value','スコア')} {artifactValue(artifact,profile).toFixed(1)}</b></footer>
  </article>
}

function Build({character:c}:{character:Character}) {
  const [expanded,setExpanded]=useState(false)
  const {tr,name,slots,elementName,catalogs,language}=useLabels()
  const profile = valueProfile(c,catalogs,language)
  const characterName=name('characters',c.id)
  const allStats = [...(c.stats.base_properties ?? []),...(c.stats.extra_properties ?? []),...(c.stats.element_properties ?? [])]
  const core = allStats.filter(p=>[2000,2001,2002,28,20,22,23].includes(p.property_type) || ([30,40,41,42,43,44,45,46].includes(p.property_type) && parseFloat(format(p))>0))
  const sets = new Map<number,number>()
  for(const a of c.artifacts ?? []) { const key=a.set.id ?? 0; sets.set(key,(sets.get(key) ?? 0)+1) }
  return <motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.2}} className="build" style={{'--element': color(c.element)} as React.CSSProperties}>
    <section className="hero"><div className="hero-portrait"><img src={c.icon} alt={characterName} crossOrigin="anonymous"/></div><div className="hero-info"><div className="element-label"><span className="dot"/>{tr(elementName(c.element)+' 원소',elementName(c.element),elementName(c.element)+'元素')}</div><h1>{characterName}</h1><div className="hero-meta"><span className="stars">{stars(c.rarity)}</span><span>Lv. {c.level}</span><span>{tr('C','C','命ノ星座 ')}{c.actived_constellation_num}</span></div><div className="constellations">{Array.from({length:6},(_,i)=><Sparkles key={i} size={18} className={i<c.actived_constellation_num?'active':''}/>)}</div></div><div className="hero-total"><small>{tr('전체 성유물 밸류','Total artifact value','聖遺物合計スコア')}</small><strong>{totalArtifactValue(c,catalogs).toFixed(1)}</strong><span>{c.artifacts?.length ?? 0} / 5 {tr('장착','equipped','装備中')}</span></div></section>
    <div className="overview">
      <section className="card stats"><div className="section-title"><Shield size={17}/>{tr('캐릭터 스탯','Character stats','キャラクターステータス')}</div><div className="stat-grid">{(expanded?allStats:core).map(p=><div className="stat-row" key={p.property_type}><span>{name('properties',p.property_type)}</span><strong>{format(p)}</strong></div>)}</div><button className="text-btn" onClick={()=>setExpanded(!expanded)}>{expanded?tr('기본 보기','Show less','基本表示'):tr('전체 상세 스탯','All stats','全ステータス')} <ChevronDown size={15} className={expanded?'rotate':''}/></button></section>
      <div className="side-info"><section className="card weapon"><div className="section-title"><Swords size={17}/>{tr('장착 무기','Equipped weapon','装備中の武器')}</div>{c.weapon ? <><div className="weapon-body"><div className="weapon-icon" data-rarity={c.weapon.rarity}><img src={c.weapon.icon} alt="" crossOrigin="anonymous"/></div><div><div className="stars">{stars(c.weapon.rarity)}</div><h2>{name('weapons',c.weapon.id)}</h2><div className="weapon-meta">Lv. {c.weapon.level} <span>R{c.weapon.affix_level}</span></div></div></div><div className="stat-grid">{[c.weapon.main,c.weapon.sub].filter(Boolean).map((p,i)=><div className="stat-row" key={i}><span>{name('properties',p?.property_type)}</span><strong>{format(p)}</strong></div>)}</div></>:<p className="muted">{tr('무기 정보 없음','Weapon unavailable','武器情報なし')}</p>}</section>
      <section className="card sets"><div className="section-title"><Gem size={17}/>{tr('성유물 세트','Artifact sets','聖遺物セット')}</div>{[...sets].sort((a,b)=>b[1]-a[1]).map(([id,count])=><div className="set-row" key={id}><span>{id?name('sets',id):tr('기타','Other','その他')}</span><b className={count>=2?'activated':''}>{count>=4?tr('4세트','4-piece','4セット'):count>=2?tr('2세트','2-piece','2セット'):tr(count+'개',count+' piece',count+'個')}</b></div>)}{!sets.size&&<p className="muted">{tr('장착한 성유물이 없습니다.','No equipped artifacts.','装備中の聖遺物はありません。')}</p>}</section></div>
    </div>
    <div className="artifact-heading"><div className="section-title"><Gem size={18}/>{tr('장착 성유물','Equipped artifacts','装備中の聖遺物')}</div><small title={describeWeights(profile,language)}>{profile.label} {tr('기준 · 최대 강화 1회 = 10점','· Maximum enhancement roll = 10 points','基準 · 強化1回の最大値 = 10点')}</small></div>
    <div className="value-weights"><small>{tr('유효 부옵션','Effective substats','有効サブ効果')} · {describeWeights(profile,language)}</small></div>
    <div className="artifact-grid">{slots.map((_,i)=><ArtifactCard key={i} slot={i+1} profile={profile} artifact={c.artifacts?.find(a=>a.pos===i+1)}/>)}</div>
  </motion.div>
}

function DpsAnalysis({members,onEditParty,onBack}:{members:Character[],onEditParty:()=>void,onBack:()=>void}) {
  const {tr,name,elementName}=useLabels()
  const metrics=[tr('파티 DPS','Party DPS','パーティDPS'),tr('총 피해량','Total damage','合計ダメージ'),tr('딜 사이클 시간','Rotation duration','ローテーション時間')]
  return <div className="dps-page">
    <div className="dps-heading">
      <button className="back-button" onClick={onBack}><ArrowLeft size={17}/>{tr('모든 캐릭터','All characters','全キャラクター')}</button>
      <h1>{tr('딜 분석','Damage analysis','ダメージ分析')}</h1>
      <p>{tr('선택한 파티의 전투 조건과 피해량을 확인합니다.','Review your party’s combat conditions and damage.','選択したパーティの戦闘条件とダメージを確認します。')}</p>
    </div>
    <section className="card dps-party-panel">
      <div className="dps-panel-heading">
        <h2 className="section-title"><Swords size={18}/>{tr('파티 구성','Party lineup','パーティ編成')} <span className="dps-count">{members.length} / 4</span></h2>
        <button onClick={onEditParty} aria-haspopup="dialog">{tr('파티 변경','Change party','パーティ変更')}</button>
      </div>
      <div className="dps-party-grid">
        {Array.from({length:4},(_,index)=>{
          const member=members[index]
          return member?<article key={member.id} className="dps-member" style={{'--element':color(member.element)} as React.CSSProperties}>
            <div className="dps-member-portrait" data-rarity={member.rarity}>{member.icon?<img src={member.icon} alt=""/>:<Sparkles size={28}/>}</div>
            <div className="dps-member-info"><div className="dps-member-element"><span className="dot"/>{elementName(member.element)}</div><h3>{name('characters',member.id)}</h3><small>Lv. {member.level} · {tr('C','C','凸')}{member.actived_constellation_num}</small><div className="dps-member-weapon">{member.weapon?name('weapons',member.weapon.id):tr('무기 정보 없음','Weapon unavailable','武器情報なし')}</div></div>
          </article>:<button key={'empty-'+index} className="dps-member dps-member-empty" onClick={onEditParty} aria-haspopup="dialog"><Plus size={22}/>{tr('빈 자리','Empty slot','空き枠')}</button>
        })}
      </div>
    </section>
    <section className="dps-metrics" aria-label={tr('분석 결과 요약','Analysis summary','分析結果の概要')}>
      {metrics.map((label,index)=><div className={'card dps-metric'+(index===0?' dps-metric-primary':'')} key={label}><h2>{label}</h2><strong>—{index===2&&<small> {tr('초','s','秒')}</small>}</strong><small>{tr('측정 전','Pending measurement','未測定')}</small></div>)}
    </section>
    <div className="dps-workspace">
      <section className="card dps-rotation-panel">
        <h2 className="section-title"><Swords size={18}/>{tr('딜 사이클','Damage rotation','ダメージローテーション')}</h2>
        <div className="dps-rotation-empty"><Swords size={30}/><p>{tr('등록된 행동이 없습니다.','No actions added.','行動が登録されていません。')}</p></div>
      </section>
      <section className="card dps-conditions-panel">
        <h2 className="section-title"><SlidersHorizontal size={18}/>{tr('전투 조건','Combat conditions','戦闘条件')}</h2>
        <dl className="dps-conditions">
          <div><dt>{tr('적 대상','Enemy target','敵対象')}</dt><dd>—</dd></div>
          <div><dt>{tr('적 레벨','Enemy level','敵レベル')}</dt><dd>—</dd></div>
          <div><dt>{tr('원소 내성','Elemental resistance','元素耐性')}</dt><dd>—</dd></div>
        </dl>
      </section>
    </div>
    <section className="card dps-breakdown-panel">
      <h2 className="section-title"><Shield size={18}/>{tr('캐릭터별 피해량','Damage by character','キャラクター別ダメージ')}</h2>
      <table className="dps-breakdown"><thead><tr><th scope="col">{tr('캐릭터','Character','キャラクター')}</th><th scope="col">{tr('총 피해량','Total damage','合計ダメージ')}</th><th scope="col">DPS</th><th scope="col">{tr('피해 비중','Damage share','ダメージ割合')}</th></tr></thead>
        <tbody>{members.map(member=><tr key={member.id}><th scope="row"><span className="dps-breakdown-name" style={{'--element':color(member.element)} as React.CSSProperties}><span className="dot"/>{name('characters',member.id)}</span></th><td>—</td><td>—</td><td>—</td></tr>)}</tbody>
      </table>
    </section>
  </div>
}

function App() {
  const [language,setLanguage]=useState(initialLanguage)
  useEffect(()=>{localStorage.setItem('viewer-language',language);document.documentElement.lang=language},[language])
  return <LanguageContext.Provider value={language}><Viewer setLanguage={setLanguage}/></LanguageContext.Provider>
}
function Viewer({setLanguage}:{setLanguage:(lang:Language)=>void}) {
  const {data,selected,select}=useViewer()
  const {tr,name,catalogs,language,elementName}=useLabels()
  const [query,setQuery]=useState('')
  const [elementFilter,setElementFilter]=useState<string[]>([])
  const [weaponFilter,setWeaponFilter]=useState<number[]>([])
  const [draftElements,setDraftElements]=useState<string[]>([])
  const [draftWeapons,setDraftWeapons]=useState<number[]>([])
  const [detailOpen,setDetailOpen]=useState(false)
  const [analysisOpen,setAnalysisOpen]=useState(false)
  const [party,setParty]=useState<number[]>([])
  const [draftParty,setDraftParty]=useState<number[]>([])
  const [partyQuery,setPartyQuery]=useState('')
  const collectionScroll=useRef(0)
  const filterDialog=useRef<HTMLDialogElement>(null)
  const partyDialog=useRef<HTMLDialogElement>(null)
  const ownedCharacters=[...(data?.characters ?? [])].sort((a,b)=>b.level-a.level||b.rarity-a.rarity)
  const partyMembers=draftParty.map(id=>ownedCharacters.find(c=>c.id===id)).filter((c):c is Character=>!!c)
  const confirmedMembers=party.map(id=>ownedCharacters.find(c=>c.id===id)).filter((c):c is Character=>!!c)
  const partyCandidates=ownedCharacters.filter(c=>name('characters',c.id).toLowerCase().includes(partyQuery.trim().toLowerCase()))
  function openPartySelection(){
    setDraftParty(party.filter(id=>ownedCharacters.some(c=>c.id===id)))
    setPartyQuery('')
    partyDialog.current?.showModal()
  }
  function togglePartyMember(id:number){
    setDraftParty(previous=>{
      const valid=previous.filter(member=>ownedCharacters.some(c=>c.id===member))
      if(valid.includes(id))return valid.filter(member=>member!==id)
      return valid.length<4?[...valid,id]:valid
    })
  }
  function confirmParty(){
    if(!partyMembers.length)return
    if(!analysisOpen&&!detailOpen)collectionScroll.current=window.scrollY
    setParty(partyMembers.map(c=>c.id))
    partyDialog.current?.close()
    setDetailOpen(false)
    setAnalysisOpen(true)
    window.scrollTo(0,0)
  }
  function openFilters(){
    setDraftElements([...elementFilter])
    setDraftWeapons([...weaponFilter])
    filterDialog.current?.showModal()
  }
  function resetFilters(){
    setElementFilter([])
    setWeaponFilter([])
  }
  function openCharacter(id:number){
    collectionScroll.current=window.scrollY
    select(id)
    setDetailOpen(true)
    window.scrollTo(0,0)
  }
  function backToCollection(){
    setDetailOpen(false)
    setAnalysisOpen(false)
    requestAnimationFrame(()=>window.scrollTo(0,collectionScroll.current))
  }
  const [sort,setSort]=useState('level')
  const [status,setStatus]=useState<LocalizedText>(['저장된 데이터를 확인하는 중…','Checking saved data…','保存されたデータを確認中…'])
  const [ready,setReady]=useState(false)
  const input=useRef<HTMLInputElement>(null), card=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    async function init() {
      try {
        const existing=await loadStoredData()
        const received=await receiveFromExtension()
        setStatus(received?['호요랩 데이터 동기화 완료','HoYoLAB data synced','HoYoLABデータの同期完了']:existing?['저장된 데이터','Saved data','保存されたデータ']:['호요랩 확장 프로그램에서 가져오거나 JSON 파일을 선택하세요.','Import from the HoYoLAB extension or select a JSON file.','HoYoLAB拡張機能からインポートするか、JSONファイルを選択してください。'])
      } catch(e){setStatus([e instanceof Error?e.message:'데이터를 불러올 수 없습니다.',e instanceof Error?e.message:'Unable to load data.',e instanceof Error?e.message:'データを読み込めませんでした。'])}
      finally{setReady(true)}
    }
    void init()
  },[])
  async function importFile(file?:File) {
    if(!file)return
    try {
      const value=JSON.parse(await file.text())
      if(value?.type==='genshin-catalogs'){await saveCatalogs(value.catalogs);setStatus(['언어 사전 가져오기 완료','Language catalogs imported','言語辞書のインポート完了']);return}
      await saveSnapshot(value);setStatus(['JSON 가져오기 완료','JSON imported','JSONのインポート完了']);setQuery('');resetFilters();setDetailOpen(false);setAnalysisOpen(false);setParty([]);setDraftParty([])
    }
    catch(e){setStatus(['가져오기 실패 · '+(e instanceof Error?e.message:'파일을 확인하세요.'),'Import failed · '+(e instanceof Error?e.message:'Check the file.'),'インポートに失敗しました · '+(e instanceof Error?e.message:'ファイルを確認してください。')])}
    finally{if(input.current) input.current.value=''}
  }
  const chars=(data?.characters ?? []).filter(c=>
    (!elementFilter.length||elementFilter.includes(c.element)) &&
    (!weaponFilter.length||weaponFilter.includes(characterWeaponType(c) ?? -1)) &&
    name('characters',c.id).toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a,b)=>sort==='name'?name('characters',a.id).localeCompare(name('characters',b.id),language):sort==='value'?totalArtifactValue(b,catalogs)-totalArtifactValue(a,catalogs):sort==='levelAsc'?a.level-b.level||b.rarity-a.rarity:b.level-a.level||b.rarity-a.rarity)
  const current=detailOpen?data?.characters.find(c=>c.id===selected):undefined
  const filterCount=elementFilter.length+weaponFilter.length
  function downloadFile(value:unknown,filename:string) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
    const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  function download() { if(data) downloadFile(data,'genshin-'+Date.now()+'.json') }
  function downloadCatalogs() { downloadFile({type:'genshin-catalogs',catalogs},'genshin-catalogs.json') }
  async function saveImage(){
    if(!card.current||!current)return
    try{const url=await toPng(card.current,{pixelRatio:2,backgroundColor:'#151d29'});const a=document.createElement('a');a.href=url;a.download=name('characters',current.id)+'.png';a.click();setStatus(['빌드 이미지 저장 완료','Build image saved','ビルド画像を保存しました'])}
    catch{setStatus(['이미지를 저장하지 못했습니다. 이미지 서버 연결을 확인하세요.','Could not save the image. Check the image server connection.','画像を保存できませんでした。画像サーバーへの接続を確認してください。'])}
  }
  return <div className="app">
    <header><div className="brand"><div className="brand-icon"><WandSparkles size={23}/></div><div><strong>TeyTey</strong><small>{tr('원신 · 캐릭터 아카이브','GENSHIN · CHARACTER ARCHIVE','原神 · キャラクターアーカイブ')}</small></div></div><nav className="header-menu" aria-label={tr('주 메뉴','Main menu','メインメニュー')}><button type="button" className="dps-menu-item" onClick={openPartySelection} aria-haspopup="dialog"><Swords size={17}/>{tr('DPS 측정','DPS Analysis','DPS測定')}</button></nav><div className="header-actions"><select aria-label={tr('언어','Language','言語')} value={language} onChange={e=>{setLanguage(e.target.value as Language);setQuery('')}}><option value="ko">한국어</option><option value="en">English</option><option value="ja">日本語</option></select><span className="sync"><i/>{data ? tr('로컬 저장됨','Saved locally','ローカル保存済み'):tr('대기 중','Waiting','待機中')}</span><input ref={input} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e.target.files?.[0])}/><button onClick={()=>input.current?.click()} className="primary"><ArrowUpFromLine size={16}/> {tr('가져오기','Import','インポート')}</button><button onClick={download} disabled={!data} title={tr('JSON 백업','JSON backup','JSONバックアップ')}><ArrowDownToLine size={16}/><span>{tr('백업','Backup','バックアップ')}</span></button><button onClick={downloadCatalogs} disabled={!Object.keys(catalogs).length} title={tr('언어 사전 백업','Back up language catalogs','言語辞書のバックアップ')}><ArrowDownToLine size={16}/><span>{tr('사전','Catalogs','辞書')}</span></button></div></header>
    <div className="workspace collection-workspace"><main className={analysisOpen?'collection-main dps-main':current?'detail-main':'collection-main'}>
    {analysisOpen?<DpsAnalysis members={confirmedMembers} onEditParty={openPartySelection} onBack={backToCollection}/>:<>
    <div className="topline collection-heading"><div>
      {current&&<button className="back-button" onClick={backToCollection}><ArrowLeft size={17}/>{tr('모든 캐릭터','All characters','全キャラクター')}</button>}
      <h2>{current?name('characters',current.id):tr('모든 캐릭터','All characters','全キャラクター')} {!current&&data&&<span className="collection-count">{data.characters.length}</span>}</h2>
      <p>{data ? tr('최근 갱신 ','Last updated ','最終更新 ')+new Date(data.exportedAt).toLocaleString(language) : tr('호요랩에서 가져온 캐릭터와 장비를 확인하세요.','View characters and gear imported from HoYoLAB.','HoYoLABから取得したキャラクターと装備を確認できます。')}</p></div>
      {current&&<button onClick={()=>void saveImage()}><ArrowDownToLine size={16}/> {tr('카드 저장','Save card','カードを保存')}</button>}
    </div><div role="status" className="notice">{tr(...status)}</div>
    {data && data.characters.some(c=>!hasLocalizedLabel(catalogs,language,'characters',c.id) || (c.weapon&&!hasLocalizedLabel(catalogs,language,'weapons',c.weapon.id)) || c.artifacts?.some(a=>!hasLocalizedLabel(catalogs,language,'artifacts',a.id)||!hasLocalizedLabel(catalogs,language,'sets',a.set.id))) && <div className="notice warning">{tr('일부 항목의 번역이 없습니다. 확장 프로그램에서 다시 동기화하거나 언어 사전 JSON을 가져오세요.','Some items are missing translations. Sync again from the extension or import a language catalog JSON file.','一部の項目に翻訳がありません。拡張機能から再同期するか、言語辞書JSONをインポートしてください。')}</div>}
    {data && (data.report.missing.length>0||data.report.issues.length>0) && <div className="notice warning">{tr('일부 데이터 확인 필요','Some data needs review','一部のデータを確認してください')} · {tr('누락','Missing','未取得')} {data.report.missing.length} · {tr('오류','Issues','要確認')} {data.report.issues.length}</div>}
    {current?<div ref={card} className="capture"><Build key={current.id} character={current}/></div>:data?<section className="collection-panel">
      <div className="collection-toolbar">
        <div className="search collection-search"><Search size={18}/><input aria-label={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button onClick={()=>setQuery('')} title={tr('검색 초기화','Clear search','検索をクリア')}><X size={15}/></button>}</div>
        <div className="collection-controls">
          <select value={sort} onChange={e=>setSort(e.target.value)} aria-label={tr('캐릭터 정렬','Sort characters','キャラクターの並べ替え')}>
            <option value="level">{tr('레벨 내림차순','Level descending','レベル降順')}</option>
            <option value="levelAsc">{tr('레벨 오름차순','Level ascending','レベル昇順')}</option>
            <option value="name">{tr('이름순','Name','名前順')}</option>
            <option value="value">{tr('성유물 밸류순','Artifact value','聖遺物スコア順')}</option>
          </select>
          <button onClick={openFilters} className={filterCount?'filter-active':''}><SlidersHorizontal size={17}/>{tr('필터','Filters','フィルター')}{filterCount>0&&<span className="filter-count">{filterCount}</span>}</button>
        </div>
      </div>
      <div className="collection-summary"><span>{chars.length} / {data.characters.length} {tr('명','characters','人')}</span>
        {filterCount>0&&<div className="active-filters">{elementFilter.map(key=><span key={key} style={{color:color(key)}}>{elementName(key)}</span>)}{weaponFilter.map(key=><span key={key}>{tr(...weaponTypes[key])}</span>)}<button onClick={resetFilters}>{tr('필터 초기화','Clear filters','フィルターをクリア')}</button></div>}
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
      </button>)}</div>:<div className="blank"><Search size={32}/><h2>{tr('검색 결과가 없습니다','No search results','検索結果がありません')}</h2><p>{tr('검색어나 필터를 변경하세요.','Change the search or filters.','検索条件またはフィルターを変更してください。')}</p><button onClick={()=>{setQuery('');resetFilters()}}>{tr('전체 보기','Show all','すべて表示')}</button></div>}
    </section>:<div className="blank"><div className="blank-icon"><Flame size={38}/></div><h2>{ready?tr('캐릭터 정보를 가져오세요','Import character data','キャラクターデータをインポート'):tr('데이터를 불러오는 중','Loading data','データを読み込み中')}</h2><p>{tr('호요랩 원신 전적에서 확장 프로그램을 실행하거나 저장한 JSON을 선택하세요.','Run the extension on the HoYoLAB Battle Chronicle or select a saved JSON file.','HoYoLABの原神戦績で拡張機能を実行するか、保存済みのJSONを選択してください。')}</p><button className="primary" onClick={()=>input.current?.click()}><ArrowUpFromLine size={18}/> JSON {tr('가져오기','Import','インポート')}</button></div>}
    </>}
    <dialog ref={filterDialog} className="filter-dialog" aria-labelledby="filter-title" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
      <div className="filter-dialog-body">
        <div className="filter-dialog-heading"><h2 id="filter-title">{tr('필터','Filters','フィルター')}</h2><button onClick={()=>filterDialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button></div>
        <fieldset><legend>{tr('원소','Element','元素')}</legend><div className="filter-options">{Object.keys(elements).map(key=><label key={key} style={{'--option-color':color(key)} as React.CSSProperties}><input type="checkbox" checked={draftElements.includes(key)} onChange={e=>setDraftElements(list=>e.target.checked?[...list,key]:list.filter(item=>item!==key))}/><span className="option-dot"/>{elementName(key)}</label>)}</div></fieldset>
        <fieldset><legend>{tr('무기','Weapon','武器')}</legend><div className="filter-options">{[1,11,12,13,10].map(key=><label key={key}><input type="checkbox" checked={draftWeapons.includes(key)} onChange={e=>setDraftWeapons(list=>e.target.checked?[...list,key]:list.filter(item=>item!==key))}/>{tr(...weaponTypes[key])}</label>)}</div></fieldset>
        <div className="filter-dialog-actions"><button onClick={()=>{setDraftElements([]);setDraftWeapons([])}}>{tr('초기화','Reset','リセット')}</button><button className="primary" onClick={()=>{setElementFilter(draftElements);setWeaponFilter(draftWeapons);filterDialog.current?.close()}}>{tr('확인','Apply','確認')}</button></div>
      </div>
    </dialog>
    <dialog ref={partyDialog} className="party-dialog" aria-labelledby="party-title" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
      <div className="party-dialog-body">
        <div className="party-dialog-heading">
          <div><h2 id="party-title">{tr('파티 선택','Select party','パーティ選択')}</h2><p>{tr('보유 캐릭터 중 최대 4명을 선택하세요.','Select up to 4 of your owned characters.','所持キャラクターから最大4人を選択してください。')}</p></div>
          <button onClick={()=>partyDialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button>
        </div>
        <div className="party-summary">
          <div className="party-section-title"><strong>{tr('선택한 파티','Selected party','選択したパーティ')}</strong><span aria-live="polite">{partyMembers.length} / 4</span></div>
          <div className="party-slots">
            {Array.from({length:4},(_,index)=>{
              const member=partyMembers[index]
              return member?<button key={index} className="party-slot filled" onClick={()=>togglePartyMember(member.id)} aria-label={name('characters',member.id)+' · '+tr('선택 해제','Remove','選択解除')}>
                <div className="party-slot-avatar" data-rarity={member.rarity}>{member.icon?<img src={member.icon} alt=""/>:<Sparkles size={24}/>}</div>
                <span>{name('characters',member.id)}</span><X size={14} className="party-slot-remove"/>
              </button>:<div key={index} className="party-slot" aria-label={tr('빈 자리','Empty slot','空き枠')}><Plus size={22}/><small>{index+1}</small></div>
            })}
          </div>
        </div>
        <div className="party-roster-heading">
          <strong>{tr('보유 캐릭터','Owned characters','所持キャラクター')} <small>{ownedCharacters.length}</small></strong>
          <div className="search party-search"><Search size={17}/><input aria-label={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={partyQuery} onChange={e=>setPartyQuery(e.target.value)}/>{partyQuery&&<button onClick={()=>setPartyQuery('')} aria-label={tr('검색 초기화','Clear search','検索をクリア')}><X size={15}/></button>}</div>
        </div>
        <div className="party-roster">
          {partyCandidates.map(c=>{
            const position=partyMembers.findIndex(member=>member.id===c.id)
            const selected=position!==-1
            return <button key={c.id} className={'party-character'+(selected?' selected':'')} style={{'--element':color(c.element)} as React.CSSProperties} aria-pressed={selected} disabled={!selected&&partyMembers.length>=4} onClick={()=>togglePartyMember(c.id)}>
              <div className="character-portrait" data-rarity={c.rarity}>
                {c.icon?<img src={c.icon} alt="" loading="lazy"/>:<div className="missing-portrait"><Sparkles size={28}/></div>}
                <span className="party-element"><span className="dot"/>{elementName(c.element)}</span>
                {selected&&<span className="party-selection-order">{position+1}</span>}
              </div>
              <strong>{name('characters',c.id)}</strong><small>Lv. {c.level}</small>
            </button>
          })}
          {!partyCandidates.length&&<p className="party-empty">{ownedCharacters.length?tr('검색 결과가 없습니다.','No search results.','検索結果がありません。'):tr('캐릭터 데이터를 먼저 가져오세요.','Please import character data first.','キャラクターデータを先にインポートしてください。')}</p>}
        </div>
        <div className="party-dialog-actions"><button onClick={()=>partyDialog.current?.close()}>{tr('취소','Cancel','キャンセル')}</button><button className="primary" disabled={!partyMembers.length} onClick={confirmParty}>{tr('확인','Confirm','確認')}</button></div>
      </div>
    </dialog>
    </main></div><footer className="app-footer">TeyTey <span>{tr('브라우저 로컬 저장 · HoYoLAB 데이터','Browser local storage · HoYoLAB data','ブラウザ内保存 · HoYoLABデータ')}</span></footer></div>
}
createRoot(document.getElementById('root')!).render(<App/>)
