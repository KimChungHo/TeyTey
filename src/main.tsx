import React, { useEffect, useRef, useState, createContext, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, Flame, Gem, Search, Shield, Sparkles, Swords, WandSparkles, X } from 'lucide-react'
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

function App() {
  const [language,setLanguage]=useState(initialLanguage)
  useEffect(()=>{localStorage.setItem('viewer-language',language);document.documentElement.lang=language;document.title=['원신 장비 뷰어','Genshin Gear Viewer','原神装備ビューア'][localeIndex[language]]},[language])
  return <LanguageContext.Provider value={language}><Viewer setLanguage={setLanguage}/></LanguageContext.Provider>
}
function Viewer({setLanguage}:{setLanguage:(lang:Language)=>void}) {
  const {data,selected,select}=useViewer()
  const {tr,name,catalogs,language,elementName}=useLabels()
  const [query,setQuery]=useState('')
  const [element,setElement]=useState('')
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
      await saveSnapshot(value);setStatus(['JSON 가져오기 완료','JSON imported','JSONのインポート完了']);setQuery('');setElement('')
    }
    catch(e){setStatus(['가져오기 실패 · '+(e instanceof Error?e.message:'파일을 확인하세요.'),'Import failed · '+(e instanceof Error?e.message:'Check the file.'),'インポートに失敗しました · '+(e instanceof Error?e.message:'ファイルを確認してください。')])}
    finally{if(input.current) input.current.value=''}
  }
  const chars=(data?.characters ?? []).filter(c=>(!element||c.element===element)&&name('characters',c.id).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='name'?name('characters',a.id).localeCompare(name('characters',b.id),language):sort==='value'?totalArtifactValue(b,catalogs)-totalArtifactValue(a,catalogs):b.level-a.level || b.rarity-a.rarity)
  const current=chars.find(c=>c.id===selected) ?? chars[0]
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
    <header><div className="brand"><div className="brand-icon"><WandSparkles size={23}/></div><div><strong>{tr('원신 장비 뷰어','Genshin Gear Viewer','原神装備ビューア')}</strong><small>{tr('GENSHIN · BUILD ARCHIVE','GENSHIN · BUILD ARCHIVE','原神 · ビルドアーカイブ')}</small></div></div><div className="header-actions"><select aria-label={tr('언어','Language','言語')} value={language} onChange={e=>{setLanguage(e.target.value as Language);setQuery('')}}><option value="ko">한국어</option><option value="en">English</option><option value="ja">日本語</option></select><span className="sync"><i/>{data ? tr('로컬 저장됨','Saved locally','ローカル保存済み'):tr('대기 중','Waiting','待機中')}</span><input ref={input} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e.target.files?.[0])}/><button onClick={()=>input.current?.click()} className="primary"><ArrowUpFromLine size={16}/> {tr('가져오기','Import','インポート')}</button><button onClick={download} disabled={!data} title={tr('JSON 백업','JSON backup','JSONバックアップ')}><ArrowDownToLine size={16}/><span>{tr('백업','Backup','バックアップ')}</span></button><button onClick={downloadCatalogs} disabled={!Object.keys(catalogs).length} title={tr('언어 사전 백업','Back up language catalogs','言語辞書のバックアップ')}><ArrowDownToLine size={16}/><span>{tr('사전','Catalogs','辞書')}</span></button></div></header>
    <div className="workspace"><aside><div className="aside-head"><h2>{tr('캐릭터','Characters','キャラクター')} <span>{data?.characters.length ?? 0}</span></h2><small>{tr('내 보유 캐릭터','My characters','所持キャラクター')}</small></div><div className="search"><Search size={17}/><input placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button onClick={()=>setQuery('')} title={tr('검색 초기화','Clear search','検索をクリア')}><X size={14}/></button>}</div>
      <div className="filters"><button className={!element?'chosen':''} onClick={()=>setElement('')}>{tr('전체','All','すべて')}</button>{Object.entries(elements).map(([key,[label,tint]])=><button key={key} title={elementName(key)} className={element===key?'chosen':''} style={{'--tint':tint} as React.CSSProperties} onClick={()=>setElement(key)}>{elementName(key)}</button>)}</div>
      <div className="list-label"><small>{chars.length}{tr('명',' characters','人')}</small><select value={sort} onChange={e=>setSort(e.target.value)} aria-label={tr('캐릭터 정렬','Sort characters','キャラクターの並べ替え')}><option value="level">{tr('레벨순','Level','レベル順')}</option><option value="name">{tr('이름순','Name','名前順')}</option><option value="value">{tr('성유물 밸류순','Artifact value','聖遺物スコア順')}</option></select></div>
      <div className="roster">{chars.map(c=><button key={c.id} className={'roster-item '+(current?.id===c.id?'selected':'')} onClick={()=>select(c.id)} style={{'--element':color(c.element)} as React.CSSProperties}><div className="avatar" data-rarity={c.rarity}><img src={c.icon} alt="" loading="lazy"/><span>Lv.{c.level}</span></div><div className="roster-text"><b>{name('characters',c.id)}</b><small><span className="dot"/> {tr('C','C','凸')}{c.actived_constellation_num}</small></div></button>)}{ready&&!chars.length&&<p className="muted">{tr('캐릭터가 없습니다.','No characters.','キャラクターがいません。')}</p>}</div>
    </aside><main><div className="topline"><div><span className="eyebrow">{tr('CHARACTER BUILDS','CHARACTER BUILDS','キャラクタービルド')}</span><h2>{tr('내 캐릭터 빌드','My character builds','マイキャラクタービルド')}</h2><p>{data ? tr('최근 갱신 ','Last updated ','最終更新 ')+new Date(data.exportedAt).toLocaleString(language) : tr('호요랩에서 가져온 캐릭터와 장비를 확인하세요.','View characters and gear imported from HoYoLAB.','HoYoLABから取得したキャラクターと装備を確認できます。')}</p></div>{current&&<button onClick={()=>void saveImage()}><ArrowDownToLine size={16}/> {tr('카드 저장','Save card','カードを保存')}</button>}</div><div role="status" className="notice">{tr(...status)}</div>
    {data && data.characters.some(c=>!hasLocalizedLabel(catalogs,language,'characters',c.id) || (c.weapon&&!hasLocalizedLabel(catalogs,language,'weapons',c.weapon.id)) || c.artifacts?.some(a=>!hasLocalizedLabel(catalogs,language,'artifacts',a.id)||!hasLocalizedLabel(catalogs,language,'sets',a.set.id))) && <div className="notice warning">{tr('일부 항목의 번역이 없습니다. 확장 프로그램에서 다시 동기화하거나 언어 사전 JSON을 가져오세요.','Some items are missing translations. Sync again from the extension or import a language catalog JSON file.','一部の項目に翻訳がありません。拡張機能から再同期するか、言語辞書JSONをインポートしてください。')}</div>}
    {data && (data.report.missing.length>0||data.report.issues.length>0) && <div className="notice warning">{tr('일부 데이터 확인 필요','Some data needs review','一部のデータを確認してください')} · {tr('누락','Missing','未取得')} {data.report.missing.length} · {tr('오류','Issues','要確認')} {data.report.issues.length}</div>}
    {current?<div ref={card} className="capture"><Build key={current.id} character={current}/></div>:<div className="blank"><div className="blank-icon"><Flame size={38}/></div><h2>{data?tr('검색 결과가 없습니다','No search results','検索結果がありません'):tr('캐릭터 정보를 가져오세요','Import character data','キャラクターデータをインポート')}</h2><p>{data?tr('검색어나 원소 필터를 변경하세요.','Change the search or element filter.','検索条件または元素フィルターを変更してください。'):tr('호요랩 원신 전적에서 확장 프로그램을 실행하거나 저장한 JSON을 선택하세요.','Run the extension on the HoYoLAB Battle Chronicle or select a saved JSON file.','HoYoLABの原神戦績で拡張機能を実行するか、保存済みのJSONを選択してください。')}</p>{!data&&<button className="primary" onClick={()=>input.current?.click()}><ArrowUpFromLine size={18}/> JSON {tr('가져오기','Import','インポート')}</button>}</div>}
    </main></div><footer className="app-footer">{tr('GENSHIN ARTIFACT VIEWER','GENSHIN ARTIFACT VIEWER','原神聖遺物ビューア')} <span>{tr('브라우저 로컬 저장 · HoYoLAB 데이터','Browser local storage · HoYoLAB data','ブラウザ内保存 · HoYoLABデータ')}</span></footer></div>
}
createRoot(document.getElementById('root')!).render(<App/>)
