import React, {useEffect,useRef,useState} from 'react'
import {ArrowLeft,Swords,SlidersHorizontal} from 'lucide-react'
import type {Character} from './data'
import type {LocalizedText,CatalogGroup} from './localization'
import {localizeCharacterDamageSource} from './characterSkillNames'
import {simulate,simulationMode,type SimulationOptions} from './dps'
import {ENGINE_COMMIT,ITERATIONS,getCombatCharacter,partyBuildResources,type EngineResult} from './gcsim'
import {supplementalParticles} from './supplementalDps'
import {initialTalentLevels,talentFields} from './talents'

type Props={character:Character;demoMode?:boolean;tr:(...names:LocalizedText)=>string;name:(group:CatalogGroup,id:number|undefined)=>string;onEdit:()=>void;onBack:()=>void}
export function DpsSimulator({character:c,demoMode,tr,name,onEdit,onBack}:Props){
  const mode=simulationMode(c)
  const defaultTalents=initialTalentLevels(c)
  const [options,setOptions]=useState<SimulationOptions>(()=>({duration:60,enemyLevel:105,resistance:10,...defaultTalents,fullEnergy:false,useNormals:true,particlesPerSkill:supplementalParticles(c)}))
  const [result,setResult]=useState<EngineResult|null>(null)
  const [progress,setProgress]=useState<number|null>(null)
  const [error,setError]=useState('')
  const currentRun=useRef<AbortController|null>(null)
  useEffect(()=>()=>currentRun.current?.abort(),[])
  const update=<K extends keyof SimulationOptions>(key:K,value:SimulationOptions[K])=>{setOptions(o=>({...o,[key]:value}));setResult(null);setError('')}
  const talentsModified=talentFields.some(({key})=>options[key]!==defaultTalents[key])
  function resetTalents(){
    setOptions(o=>({...o,...defaultTalents}))
    setResult(null)
    setError('')
  }
  const number=(n:number)=>Math.round(n).toLocaleString()
  const average=(n:number)=>Number.isInteger(n)?String(n):n.toFixed(1)
  const fields={duration:[tr('측정 시간 (초)','Duration (s)','測定時間 (秒)'),5,180],enemyLevel:[tr('적 레벨','Enemy level','敵レベル'),1,120],resistance:[tr('적 내성 (%)','Enemy RES (%)','敵耐性 (%)'),-100,100]} as const
  const attackLabel={N:tr('일반·강공격','Normal / charged attack','通常・重撃'),E:tr('원소 스킬','Elemental skill','元素スキル'),Q:tr('원소폭발','Elemental burst','元素爆発')}
  const resource=partyBuildResources[getCombatCharacter(c)?.key??'']
  const max=result?Math.max(1,result.total,...result.timeline.map(p=>p.damage)):1
  const running=progress!==null
  const measure=async()=>{
    if(running)return
    setError('');setResult(null);setProgress(0)
    const controller=new AbortController();currentRun.current=controller
    try{const measured=await simulate(c,options,p=>setProgress(p.completed),controller.signal);if(!controller.signal.aborted)setResult(measured)}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:String(e))}finally{if(currentRun.current===controller){setProgress(null);currentRun.current=null}}
  }
  return <div className="dps-page">
    <div className="dps-heading"><button className="back-button" onClick={onBack}><ArrowLeft size={17}/>{tr('모든 캐릭터','All characters','全キャラクター')}</button><h1>{tr('단일 캐릭터 DPS','Single-character DPS','単体キャラクターDPS')}</h1><p>{tr('장착 중인 무기와 성유물로 E/Q 우선 전투를 시뮬레이션합니다.','Simulate skill/burst-first combat with equipped gear.','装備中の武器・聖遺物で元素スキル・爆発優先の戦闘を再現します。')}</p></div>
    <section className="card"><div className="dps-panel-heading"><div className="dps-selected"><div className="dps-member-portrait" data-rarity={c.rarity}><img src={c.icon} alt=""/></div><div><h2>{name('characters',c.id)} · Lv. {c.level} · C{c.actived_constellation_num}</h2><small>{name('weapons',c.weapon?.id)} · R{c.weapon?.affix_level??'—'}</small><div className="dps-engine-tag">{mode==='gcsim'?'gcsim · '+tr('전투 시뮬레이션','Combat simulation','戦闘シミュレーション'):mode==='fallback'?tr('특성 데이터 기반 기본 계산','Talent-data basic calculation','天賦データ基本計算'):tr('데이터 미지원','Data unavailable','未対応')}</div></div></div><button onClick={onEdit}>{tr('캐릭터 변경','Change character','キャラクター変更')}</button></div></section>
    {!mode?<section className="card"><p>{tr('캐릭터, 무기 또는 성유물 계산 데이터가 부족합니다.','Character, weapon or artifact combat data is unavailable.','キャラクター・武器・聖遺物の計算データが不足しています。')}</p></section>:<>
    <section className="card">
      <h2 className="section-title"><SlidersHorizontal size={18}/>{tr('전투 조건','Combat conditions','戦闘条件')}</h2>
      <fieldset disabled={running} className="dps-fieldset">
        <div className="dps-inputs">
          {(Object.keys(fields) as (keyof typeof fields)[]).map(key=>{
            const [label,min,max]=fields[key]
            return <label key={key}>{label}<input type="number" min={min} max={max} value={options[key]} onChange={e=>update(key,Math.min(max,Math.max(min,e.target.value===''?min:Number(e.target.value))))}/></label>
          })}
          {mode==='fallback'&&<label>{tr('E 1회당 원소 입자','Particles per E','元素スキルの粒子数')}<input type="number" min={0} max={20} step={0.5} value={options.particlesPerSkill??0} onChange={e=>update('particlesPerSkill',Math.min(20,Math.max(0,Number(e.target.value))))}/></label>}
        </div>
        <div className="dps-talent-settings">
          <div className="talent-heading">
            <h3>{tr('기본 특성 레벨','Base talent levels','基本天賦レベル')}</h3>
            <button type="button" className="talent-reset" onClick={resetTalents} disabled={!talentsModified}>
              {demoMode?tr('체험 값 복원','Restore demo levels','体験値に戻す'):c.talents?tr('동기화 값 복원','Restore synced levels','同期値に戻す'):tr('기본값 복원','Restore defaults','初期値に戻す')}
            </button>
          </div>
          <div className="dps-inputs dps-talent-inputs">
            {talentFields.map(({key,label,abbreviation})=><label key={key}>
              {tr(...label)} ({abbreviation})
              <input type="number" min={1} max={10} step={1} value={options[key]} onChange={e=>update(key,Math.min(10,Math.max(1,Math.round(Number(e.target.value)))))}/>
            </label>)}
          </div>
          <small className="dps-talent-source" aria-live="polite">
            {talentsModified?tr('수동 설정값을 사용합니다.','Using manually edited levels.','手動設定値を使用します。'):demoMode?tr('체험 모드의 특성 레벨 1을 사용합니다.','Using demo talent levels of 1.','体験モードの天賦レベル1を使用します。'):c.talents?tr('동기화한 특성 레벨을 사용합니다.','Using synced talent levels.','同期した天賦レベルを使用します。'):tr('특성 데이터가 없어 기본 8로 설정했습니다.','Talent data is unavailable; levels default to 8.','天賦データがないため初期値8です。')}
            {' '}{tr('운명의 자리 보너스는 계산 시 자동 반영됩니다.','Constellation bonuses are applied during calculation.','命ノ星座ボーナスは計算時に自動反映されます。')}
          </small>
        </div>
        {mode==='fallback'&&supplementalParticles(c)===undefined&&<p className="dps-warning">{tr('검증된 입자 수량 데이터가 없어 초기값 0으로 설정했습니다. 실제 수량을 알면 입력하세요.','Verified particle counts unavailable. Enter a known value; default is zero.','検証済み粒子数がないため初期値0です。実際の数値を入力してください。')}</p>}
        <div className="dps-toggles">
          <label><input type="checkbox" checked={options.fullEnergy} onChange={e=>update('fullEnergy',e.target.checked)}/>{tr('원소 에너지 가득 충전 상태로 시작','Start with full energy','元素エネルギー満タンで開始')}</label>
          <label><input type="checkbox" checked={options.useNormals} onChange={e=>update('useNormals',e.target.checked)}/>{tr('스킬 사이 일반/강공격 사용','Use normal/charged attacks between skills','スキル間に通常・重撃を使用')}</label>
        </div>
      </fieldset>
      <div className="dps-actions">
        <button className="primary dps-run" disabled={running} onClick={()=>void measure()}><Swords size={17}/>{running?tr('측정 중…','Simulating…','測定中…'):tr('DPS 측정 시작','Run DPS simulation','DPS測定開始')}</button>
        {running&&<><span role="status">{progress===0?tr('엔진 준비 중','Loading engine','エンジン準備中'):`${progress} / ${ITERATIONS}`}</span><button onClick={()=>currentRun.current?.abort()}>{tr('취소','Cancel','キャンセル')}</button></>}
      </div>
      {running&&<progress className="dps-progress" value={progress||undefined} max={ITERATIONS}/>}
      {error&&<p className="dps-warning" role="alert">{tr('시뮬레이션 오류','Simulation error','シミュレーションエラー')} · {error}</p>}
    </section>
    <div className="dps-metrics">{[[tr('평균 DPS','Average DPS','平均DPS'),result?number(result.dps):'—'],[tr('총 피해량','Total damage','合計ダメージ'),result?number(result.total):'—'],[tr('측정 시간','Duration','測定時間'),`${result?.duration??options.duration}s`]].map(([label,value],i)=><section className={'card dps-metric'+(i===0?' dps-metric-primary':'')} key={label}><h2>{label}</h2><strong>{value}</strong></section>)}</div>
    {result&&<><section className="card"><h2 className="section-title">{tr('누적 피해량 및 원소 에너지','Cumulative damage & energy','累積ダメージと元素エネルギー')}</h2><div className="dps-chart"><svg viewBox="0 0 700 200" role="img" aria-label={tr('시간별 피해량과 에너지','Damage and energy over time','時間別ダメージとエネルギー')} preserveAspectRatio="none"><path d="M 0 199 H 700 M 0 100 H 700 M 0 1 H 700" stroke="#485568" strokeDasharray="5 5" fill="none"/><polyline points={result.timeline.map(p=>`${p.time/result.duration*700},${199-p.damage/max*198}`).join(' ')} stroke="#e9bc83" strokeWidth="3" fill="none"/>{result.cost>0&&<polyline points={result.timeline.map(p=>`${p.time/result.duration*700},${199-p.energy/Math.max(1,result.cost)*198}`).join(' ')} stroke="#83d8bc" strokeWidth="2" fill="none"/>}</svg><div className="dps-chart-label"><span>0s</span><span className="damage-legend">● {tr('누적 평균 피해','Mean cumulative damage','平均累積ダメージ')}</span>{result.cost>0&&<span className="energy-legend">● {tr('에너지 (샘플)','Energy (sample)','元素エネルギー（サンプル）')}</span>}<span>{result.duration}s</span></div></div></section>
    <section className="card"><h2 className="section-title">{tr('평균 행동 횟수','Mean action counts','平均行動回数')}</h2><div className="dps-action-counts">{(['N','E','Q'] as const).map(key=><div key={key}><span>{attackLabel[key]}</span><strong>{average(result.castCounts[key])}</strong></div>)}</div></section>
    <section className="card"><h2 className="section-title">{tr('피해원별 평균 피해량','Average damage by source','ダメージ源別平均ダメージ')}</h2><div className="dps-source-scroll"><table className="dps-breakdown dps-source-table"><thead><tr><th>{tr('피해원','Damage source','ダメージ源')}</th><th>{tr('적중 횟수','Hits','命中回数')}</th><th>{tr('피해량','Damage','ダメージ')}</th><th>{tr('비중','Share','割合')}</th></tr></thead><tbody>{result.sources.map(source=>{const label=localizeCharacterDamageSource(source,tr,getCombatCharacter(c)?.key,c.id);return <tr key={source.name}><th title={label}>{label}</th><td>{average(source.hits)}</td><td>{number(source.damage)}</td><td>{(result.total?source.damage/result.total*100:0).toFixed(1)}%</td></tr>})}</tbody></table></div></section>
    <section className="card"><h2 className="section-title">{tr('E/Q 사용 기록 (대표 샘플)','E/Q cast log (representative sample)','E/Q使用履歴（代表サンプル）')}</h2><div className="dps-log">{result.events.map((e,i)=><div key={i}><strong>{e.time.toFixed(2)}s</strong><span>{e.action} · {attackLabel[e.action]}</span><small>{resource?`${tr(...resource.label)} ${e.resourceValue?.toFixed(1)??'—'} / ${resource.maximum}`:result.cost>0?`${tr('사용 직전 에너지','Energy before cast','使用直前エネルギー')} ${e.energy.toFixed(1)} / ${result.cost}`:''}</small></div>)}</div></section></>}
    <section className="card dps-notes"><h2 className="section-title">{tr('계산 기준과 지원 범위','Calculation assumptions & coverage','計算条件と対応範囲')}</h2>{mode==='gcsim'?<><p>{tr('gcsim 전투 엔진으로 캐릭터의 레벨·별자리, 무기 레벨·재련, 성유물 주·부옵션과 세트를 다시 계산합니다. 원소 에너지와 쿨타임을 확인해 캐릭터에 맞는 순서로 Q와 E를 사용하며 기본 공격은 빈 시간에 수행합니다.','The gcsim engine recalculates character levels, constellations, weapon refinement, artifact stats and set effects. Burst and skill are prioritized when ready.','gcsimでキャラクター・武器・精錬・聖遺物効果を再計算します。爆発とスキルを使用可能時に優先します。')}</p><p>{tr(`단일 적, 배경 원소 및 적의 공격·드롭 입자 없음. ${ITERATIONS}회 확률 시뮬레이션 평균이며, 가변적인 실제 로테이션 및 데이터에서 확인되지 않는 돌파는 근사합니다.`,`Single target, no external aura, enemy attacks or dropped particles. Mean of ${ITERATIONS} simulations; rotation and unknown ascension at level boundaries are approximated.`,`単一敵、外部元素・敵攻撃・ドロップ粒子なし。${ITERATIONS}回の平均。行動順と不明な突破は近似です。`)}</p><p><a href={`https://github.com/genshinsim/gcsim/tree/${ENGINE_COMMIT}`} target="_blank" rel="noreferrer">gcsim · {ENGINE_COMMIT.slice(0,7)} {tr('소스','source','ソース')}</a> · <a href={`${import.meta.env.BASE_URL}gcsim/LICENSE.txt`} target="_blank" rel="noreferrer">GNU AGPL v3+</a> · <a href={`${import.meta.env.BASE_URL}gcsim/NOTICE.md`} target="_blank" rel="noreferrer">{tr('엔진 수정 소스','Engine source modifications','エンジン修正ソース')}</a> · <a href="https://docs.gcsim.app/reference/characters/" target="_blank" rel="noreferrer">{tr('엔진 지원 정보','Engine coverage','エンジン対応情報')}</a></p></>:<><p className="dps-warning">{tr('gcsim에 아직 구현되지 않은 캐릭터입니다. 실제 계수와 쿨타임을 사용하는 기본 계산이며, 일부 스킬 상태·별자리·입자·전투 중 장비 효과와 공격 타이밍은 미검증 또는 근사입니다.','This character is missing from gcsim. The basic calculation uses actual multipliers and cooldowns, with partial or estimated states, constellations, particles, gear effects and timing.','gcsim未実装キャラクターの基本計算です。実際の倍率・クールタイムを用いますが、一部の状態・命ノ星座・粒子・装備効果・タイミングは未検証または近似です。')}</p><a href="https://github.com/theBowja/genshin-db" target="_blank" rel="noreferrer">genshin-db 7.3</a> · <a href="https://genshinimpact.th.gl/db/characters/char_10000117" target="_blank" rel="noreferrer">Manekin data</a> · <a href="https://library.keqingmains.com/characters" target="_blank" rel="noreferrer">KQM</a></>}{result?.unsupportedWeapon&&<p className="dps-warning">{tr('이 무기의 조건부 효과는 미지원입니다.','Conditional weapon effects are unsupported.','武器の条件付き効果は未対応です。')}</p>}{result&&result.unsupportedSets.length>0&&<p className="dps-warning">{tr('미지원 성유물 전투 효과','Unsupported artifact combat effects','未対応聖遺物戦闘効果')} · {result.unsupportedSets.map(id=>name('sets',id)).join(', ')}</p>}{result&&result.partialSets.length>0&&<p className="dps-warning">{tr('부분 적용된 성유물 세트 효과','Partially applied artifact effects','一部対応聖遺物効果')} · {result.partialSets.map(id=>name('sets',id)).join(', ')}</p>}</section>
    </>}
  </div>
}
