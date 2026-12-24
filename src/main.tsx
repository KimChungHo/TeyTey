import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, Flame, Gem, Search, Shield, Sparkles, Swords, WandSparkles, X } from 'lucide-react'
import { motion } from 'motion/react'
import { toPng } from 'html-to-image'
import { db, format, receiveFromExtension, saveSnapshot, useViewer, type Artifact, type Character } from './data'
import { artifactValue, describeWeights, propertyValue, propertyWeight, totalArtifactValue, valueProfile } from './artifactValue'
import './style.css'

const elements: Record<string, [string,string]> = { Pyro:['불','#f5a171'], Hydro:['물','#63c4e9'], Electro:['번개','#c69aea'], Cryo:['얼음','#a0dae4'], Anemo:['바람','#83d8bc'], Geo:['바위','#eac67f'], Dendro:['풀','#b6d77a'] }
const slots = ['생명의 꽃','죽음의 깃털','시간의 모래','공간의 성배','이성의 왕관']
const stars = (n:number) => '★'.repeat(Math.max(0, Math.min(5,n)))
const color = (element:string) => elements[element]?.[1] ?? '#c5b6eb'

function ArtifactCard({artifact, slot, profile}:{artifact?:Artifact,slot:number,profile:ReturnType<typeof valueProfile>}) {
  if (!artifact) return <div className="artifact empty"><Gem size={27}/><small>{slots[slot-1]}</small><span>미장착</span></div>
  return <article className="artifact">
    <div className="artifact-top"><div className="artifact-icon" data-rarity={artifact.rarity}><img src={artifact.icon} alt="" crossOrigin="anonymous"/><span>+{artifact.level}</span></div>
      <div><small>{slots[slot-1]}</small><h3>{artifact.name}</h3><div className="stars">{stars(artifact.rarity)}</div></div></div>
    <div className="main-stat"><small>{artifact.main?.name ?? '주옵션'}</small><strong>{format(artifact.main)}</strong></div>
    <div className="substats">{artifact.subs?.map((p,i)=><div key={i} className={propertyWeight(p,profile)>0?'crit':''} title={'가중치 ×'+propertyWeight(p,profile).toFixed(1)+' · 밸류 '+propertyValue(p,profile).toFixed(1)}><span>{p.name ?? '옵션'}</span><b>{format(p)}</b></div>)}
      {!artifact.subs?.length && <small>{artifact.subs ? '부옵션 없음':'부옵션 정보 없음'}</small>}</div>
    <footer><span>{artifact.set.name ?? '세트 정보 없음'}</span><b>밸류 {artifactValue(artifact,profile).toFixed(1)}</b></footer>
  </article>
}

function Build({character:c}:{character:Character}) {
  const [expanded,setExpanded]=useState(false)
  const profile = valueProfile(c)
  const allStats = [...(c.stats.base_properties ?? []),...(c.stats.extra_properties ?? []),...(c.stats.element_properties ?? [])]
  const core = allStats.filter(p=>[2000,2001,2002,28,20,22,23].includes(p.property_type) || (p.name?.includes('피해 보너스') && parseFloat(format(p))>0))
  const sets = new Map<string,number>()
  for(const a of c.artifacts ?? []) { const key=a.set.name ?? '기타'; sets.set(key,(sets.get(key) ?? 0)+1) }
  return <motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:.2}} className="build" style={{'--element': color(c.element)} as React.CSSProperties}>
    <section className="hero"><div className="hero-portrait"><img src={c.icon} alt={c.name} crossOrigin="anonymous"/></div><div className="hero-info"><div className="element-label"><span className="dot"/>{elements[c.element]?.[0] ?? c.element} 원소</div><h1>{c.name}</h1><div className="hero-meta"><span className="stars">{stars(c.rarity)}</span><span>Lv. {c.level}</span><span>C{c.actived_constellation_num}</span></div><div className="constellations">{Array.from({length:6},(_,i)=><Sparkles key={i} size={18} className={i<c.actived_constellation_num?'active':''}/>)}</div></div><div className="hero-total"><small>전체 성유물 밸류</small><strong>{totalArtifactValue(c).toFixed(1)}</strong><span>{c.artifacts?.length ?? 0} / 5 장착</span></div></section>
    <div className="overview">
      <section className="card stats"><div className="section-title"><Shield size={17}/>캐릭터 스탯</div><div className="stat-grid">{(expanded?allStats:core).map(p=><div className="stat-row" key={p.property_type}><span>{p.name}</span><strong>{format(p)}</strong></div>)}</div><button className="text-btn" onClick={()=>setExpanded(!expanded)}>{expanded?'기본 보기':'전체 상세 스탯'} <ChevronDown size={15} className={expanded?'rotate':''}/></button></section>
      <div className="side-info"><section className="card weapon"><div className="section-title"><Swords size={17}/>장착 무기</div>{c.weapon ? <><div className="weapon-body"><div className="weapon-icon" data-rarity={c.weapon.rarity}><img src={c.weapon.icon} alt="" crossOrigin="anonymous"/></div><div><div className="stars">{stars(c.weapon.rarity)}</div><h2>{c.weapon.name}</h2><div className="weapon-meta">Lv. {c.weapon.level} <span>R{c.weapon.affix_level}</span></div></div></div><div className="stat-grid">{[c.weapon.main,c.weapon.sub].filter(Boolean).map((p,i)=><div className="stat-row" key={i}><span>{p?.name}</span><strong>{format(p)}</strong></div>)}</div></>:<p className="muted">무기 정보 없음</p>}</section>
      <section className="card sets"><div className="section-title"><Gem size={17}/>성유물 세트</div>{[...sets].sort((a,b)=>b[1]-a[1]).map(([name,count])=><div className="set-row" key={name}><span>{name}</span><b className={count>=2?'activated':''}>{count>=4?'4세트':count>=2?'2세트':count+'개'}</b></div>)}{!sets.size&&<p className="muted">장착한 성유물이 없습니다.</p>}</section></div>
    </div>
    <div className="artifact-heading"><div className="section-title"><Gem size={18}/>장착 성유물</div><small title={describeWeights(profile)}>{profile.label} 기준 · 최대 강화 1회 = 10점</small></div>
    <div className="value-weights"><small>유효 부옵션 · {describeWeights(profile)}</small></div>
    <div className="artifact-grid">{slots.map((_,i)=><ArtifactCard key={i} slot={i+1} profile={profile} artifact={c.artifacts?.find(a=>a.pos===i+1)}/>)}</div>
  </motion.div>
}

function App() {
  const {data,selected,select}=useViewer()
  const [query,setQuery]=useState('')
  const [element,setElement]=useState('')
  const [sort,setSort]=useState('level')
  const [status,setStatus]=useState('저장된 데이터를 확인하는 중…')
  const [ready,setReady]=useState(false)
  const input=useRef<HTMLInputElement>(null), card=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    async function init() {
      try {
        const existing=await db.snapshots.get('current')
        if(existing) useViewer.getState().setData(existing.data)
        const received=await receiveFromExtension()
        setStatus(received?'호요랩 데이터 동기화 완료':existing?'저장된 데이터':'호요랩 확장 프로그램에서 가져오거나 JSON 파일을 선택하세요.')
      } catch(e){setStatus(e instanceof Error?e.message:'데이터를 불러올 수 없습니다.')}
      finally{setReady(true)}
    }
    void init()
  },[])
  async function importFile(file?:File) {
    if(!file)return
    try {await saveSnapshot(JSON.parse(await file.text()));setStatus('JSON 가져오기 완료');setQuery('');setElement('')}
    catch(e){setStatus('가져오기 실패 · '+(e instanceof Error?e.message:'파일을 확인하세요.'))}
    finally{if(input.current) input.current.value=''}
  }
  const chars=(data?.characters ?? []).filter(c=>(!element||c.element===element)&&c.name.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name,'ko'):sort==='value'?totalArtifactValue(b)-totalArtifactValue(a):b.level-a.level || b.rarity-a.rarity)
  const current=chars.find(c=>c.id===selected) ?? chars[0]
  function download() {
    if(!data)return
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    const link=document.createElement('a');link.href=url;link.download='genshin-'+Date.now()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  async function saveImage(){
    if(!card.current||!current)return
    try{const url=await toPng(card.current,{pixelRatio:2,backgroundColor:'#151d29'});const a=document.createElement('a');a.href=url;a.download=current.name+'.png';a.click();setStatus('빌드 이미지 저장 완료')}
    catch{setStatus('이미지를 저장하지 못했습니다. 이미지 서버 연결을 확인하세요.')}
  }
  return <div className="app">
    <header><div className="brand"><div className="brand-icon"><WandSparkles size={23}/></div><div><strong>원신 장비 뷰어</strong><small>GENSHIN · BUILD ARCHIVE</small></div></div><div className="header-actions"><span className="sync"><i/>{data ? '로컬 저장됨':'대기 중'}</span><input ref={input} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e.target.files?.[0])}/><button onClick={()=>input.current?.click()} className="primary"><ArrowUpFromLine size={16}/> 가져오기</button><button onClick={download} disabled={!data} title="JSON 백업"><ArrowDownToLine size={16}/><span>백업</span></button></div></header>
    <div className="workspace"><aside><div className="aside-head"><h2>캐릭터 <span>{data?.characters.length ?? 0}</span></h2><small>내 보유 캐릭터</small></div><div className="search"><Search size={17}/><input placeholder="캐릭터 이름 검색" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button onClick={()=>setQuery('')} title="검색 초기화"><X size={14}/></button>}</div>
      <div className="filters"><button className={!element?'chosen':''} onClick={()=>setElement('')}>전체</button>{Object.entries(elements).map(([key,[label,tint]])=><button key={key} title={label} className={element===key?'chosen':''} style={{'--tint':tint} as React.CSSProperties} onClick={()=>setElement(key)}>{label}</button>)}</div>
      <div className="list-label"><small>{chars.length}명</small><select value={sort} onChange={e=>setSort(e.target.value)} aria-label="캐릭터 정렬"><option value="level">레벨순</option><option value="name">이름순</option><option value="value">성유물 밸류순</option></select></div>
      <div className="roster">{chars.map(c=><button key={c.id} className={'roster-item '+(current?.id===c.id?'selected':'')} onClick={()=>select(c.id)} style={{'--element':color(c.element)} as React.CSSProperties}><div className="avatar" data-rarity={c.rarity}><img src={c.icon} alt="" loading="lazy"/><span>Lv.{c.level}</span></div><div className="roster-text"><b>{c.name}</b><small><span className="dot"/> C{c.actived_constellation_num}</small></div></button>)}{ready&&!chars.length&&<p className="muted">캐릭터가 없습니다.</p>}</div>
    </aside><main><div className="topline"><div><span className="eyebrow">CHARACTER BUILDS</span><h2>내 캐릭터 빌드</h2><p>{data ? '최근 갱신 '+new Date(data.exportedAt).toLocaleString('ko-KR') : '호요랩에서 가져온 캐릭터와 장비를 확인하세요.'}</p></div>{current&&<button onClick={()=>void saveImage()}><ArrowDownToLine size={16}/> 카드 저장</button>}</div><div role="status" className="notice">{status}</div>
    {data && (data.report.missing.length>0||data.report.issues.length>0) && <div className="notice warning">일부 데이터 확인 필요 · 누락 {data.report.missing.length}명 · {data.report.issues.length}건</div>}
    {current?<div ref={card} className="capture"><Build key={current.id} character={current}/></div>:<div className="blank"><div className="blank-icon"><Flame size={38}/></div><h2>{data?'검색 결과가 없습니다':'캐릭터 정보를 가져오세요'}</h2><p>{data?'검색어나 원소 필터를 변경하세요.':'호요랩 원신 전적에서 확장 프로그램을 실행하거나 저장한 JSON을 선택하세요.'}</p>{!data&&<button className="primary" onClick={()=>input.current?.click()}><ArrowUpFromLine size={18}/> JSON 가져오기</button>}</div>}
    </main></div><footer className="app-footer">GENSHIN ARTIFACT VIEWER <span>브라우저 로컬 저장 · HoYoLAB 데이터</span></footer></div>
}
createRoot(document.getElementById('root')!).render(<App/>)
