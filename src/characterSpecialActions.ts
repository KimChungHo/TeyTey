// SPDX-License-Identifier: AGPL-3.0-or-later
import type {LocalizedText} from './localization'
import {burstReady,particleAction,waitForSkillParticles} from './gcsimEnergy'

type ActionContext = ReturnType<typeof createActionContext>

export function createActionContext(key:string,castBurst:(after?:string)=>string,repeatCount:number){
  const ready=(action:string)=>action==='burst'?burstReady(key):`.${key}.${action}.ready`
  const status=(name:string)=>`.${key}.status.${name} > 0`
  const act=(action:string)=>particleAction(key,action)
  const cast=(action:string,params='',after='')=>action==='burst'&&!params?castBurst(after):`if ${ready(action)} { ${act(action+params)} ${after} }`
  const normals=(count:number)=>Array.from({length:count},()=>cast('attack')).join(' ')
  const repeat=(count:number,body:string)=>`for let j = 0; j < ${count}; j = j + 1 { ${body} }`
  const window=(condition:string,body:string)=>`while ${condition} { ${body} }`
  const guard=(condition:string,body:string)=>`if ${condition} { ${body} }`
  // Recheck the active window once the engine can actually start the next action.
  const stateCast=(condition:string,action:string,params='',after='')=>window(`(${condition}) && !.${key}.${action}.unlocked`,'sleep(1);')+guard(condition,cast(action,params,after))
  const stateAttack=(condition:string)=>`if ${ready('attack')} { ${stateCast(condition,'attack')} } else { sleep(12); }`
  const combo=(count:number,condition='1')=>Array.from({length:count},()=>stateCast(condition,'attack')).join(' ')+stateCast(condition,'charge')
  const during=(condition:string,body=stateAttack(condition))=>window(condition,body)
  const infusion=(name:string)=>`.${key}.infusion.${name}`
  const nightsoul=`.${key}.nightsoul.state`
  return {key,ready,status,act,cast,normals,repeat,guard,stateAttack,stateCast,combo,during,infusion,nightsoul,burst:castBurst,waitForBurst:()=>waitForSkillParticles(key),repeatCount}
}

type SpecialAction={characters:readonly string[];label:LocalizedText;build:(context:ActionContext)=>string;minCons?:number;maxCons?:number}
const define=(characters:string,label:LocalizedText,build:SpecialAction['build'],minCons?:number,maxCons?:number):SpecialAction=>({characters:characters.split(' '),label,build,minCons,maxCons})
const normalWindow=(characters:string,condition:(c:ActionContext)=>string,label:LocalizedText,minCons?:number)=>define(characters,label,c=>c.during(condition(c)),minCons)
const statusNormals=(characters:string,status:string,label:LocalizedText,minCons?:number)=>normalWindow(characters,c=>c.status(status),label,minCons)
const eNormals:LocalizedText=['E 강화 상태가 끝날 때까지 평타','Normal attacks until E enhancement ends','E強化状態終了まで通常攻撃']
const qNormals:LocalizedText=['Q 강화 상태가 끝날 때까지 평타','Normal attacks until Q enhancement ends','Q強化状態終了まで通常攻撃']
const nightsoulNormals:LocalizedText=['밤혼 상태가 끝날 때까지 평타','Normal attacks until Nightsoul state ends','夜魂状態終了まで通常攻撃']
const stateNormals:LocalizedText=['강화 상태가 끝날 때까지 평타','Normal attacks until enhanced state ends','強化状態終了まで通常攻撃']
const stateCombo=(characters:string,condition:(c:ActionContext)=>string,count:number,label:LocalizedText,minCons?:number)=>define(characters,label,c=>c.during(condition(c),`if ${c.ready('attack')} { ${c.combo(count,condition(c))} } else { sleep(12); }`),minCons)
const skillWindow=(characters:string,condition:(c:ActionContext)=>string,extra:(c:ActionContext)=>string,label:LocalizedText)=>define(characters,label,c=>c.during(condition(c),`if ${c.ready('skill')}${extra(c)} { ${c.stateCast(condition(c)+extra(c),'skill')} } else { ${c.stateAttack(condition(c))} }`))
const qSkillLabel:LocalizedText=['Q 상태가 끝날 때까지 평타, E 사용 가능 시 E','Normal attacks until Q ends, E when ready','Q状態終了まで通常攻撃、E使用可能時にE']
const qSkill=(characters:string,status:string,global=false)=>skillWindow(characters,c=>global?`.status.${status} > 0`:c.status(status),()=>'',qSkillLabel)
const qCombo=(characters:string,status:string,count:number,global=false)=>stateCombo(characters,c=>global?`.status.${status} > 0`:c.status(status),count,[`Q 강화 상태가 끝날 때까지 평타 ${count}회 + 강공격 반복`,`Repeat ${count} normals + charged attack until Q ends`,`Q強化状態終了まで通常${count}回＋重撃を繰り返す`])

const skillSequence=(characters:string,label:LocalizedText,after:(c:ActionContext)=>string,minCons?:number,maxCons?:number)=>define(characters,label,c=>c.cast('skill','',after(c)),minCons,maxCons)
const aimCount=(c:ActionContext,count:number)=>c.repeat(count,c.cast('aim','[hold=2]'))
const shortCombo=(characters:string,count:number,sets:number)=>define(characters,[`평타 ${count}회 + 강공격${sets>1?` ${sets}세트`:''}`,`${sets} sets of ${count} normals + charged attack`,`通常${count}回＋重撃${sets>1?`を${sets}セット`:''}`],c=>c.repeat(sets,c.combo(count)))
const eNormalSequence=(characters:string,count:number,sets=1)=>skillSequence(characters,[`E 이후 평타 ${count}회${sets>1?` 최대 ${sets}세트`:''}`,`E then ${count} normals${sets>1?` (up to ${sets} sets)`:''}`,`E後に通常攻撃${count}回${sets>1?`を最大${sets}セット`:''}`],c=>c.normals(count)+(sets>1?c.cast('skill','',c.normals(count)):''))
const plungeLabel:LocalizedText=['E 이후 낙하 공격','E then plunging attack','E後に落下攻撃']
const aimedLabel:LocalizedText=['E 이후 조준 강공격','E then aimed shot','E後に狙い撃ち']
const plunges=(c:ActionContext,condition:string)=>c.stateCast(condition,'jump','',c.act('high_plunge'))
const chioriSkillNormals=(c:ActionContext,count:number)=>`if ${c.status('chiori-a1-window')} { ${c.normals(count)} } else { ${c.cast('skill','',c.normals(count))} }`
export const specialActions={
  hutaoParamitaCombo:stateCombo('hutao',c=>c.status('paramita'),1,['E 강화 상태가 끝날 때까지 평타 1회 + 강공격 반복','Repeat 1 normal + charged attack until E ends','E強化状態終了まで通常1回＋重撃を繰り返す']),
  wriothesleySkillCombo:stateCombo('wriothesley',c=>c.status('wriothesley-e'),3,['E 강화 상태가 끝날 때까지 평타 3회 + 강공격 반복','Repeat 3 normals + charged attack until E ends','E強化状態終了まで通常3回＋重撃を繰り返す']),
  arlecchinoBondNormals:normalWindow('arlecchino',c=>'.arlecchino.bolratio >= 0.3',['생명의 계약이 30% 이상인 동안 평타 반복','Repeat normals while Bond of Life is at least 30%','命の契約30%以上の間、通常攻撃を繰り返す']),
  alhaithamMirrorNormals:normalWindow('alhaitham',()=>'.alhaitham.mirrors > 0',['빛조각이 소진될 때까지 평타','Normal attacks until mirrors run out','光幕がなくなるまで通常攻撃']),
  chascaNightsoulAim:define('chasca',['밤혼 상태가 끝날 때까지 조준 강공격 반복','Repeat aimed shots until Nightsoul ends','夜魂状態終了まで狙い撃ちを繰り返す'],c=>c.during(c.nightsoul,`if ${c.ready('aim')} { ${c.stateCast(c.nightsoul,'aim')} } else { sleep(12); }`)),
  kinichNightsoulSkill:skillWindow('kinich',c=>c.nightsoul,()=> ' && .kinich.nightsoul.points >= 20',['밤혼 상태가 끝날 때까지 평타, 밤혼 게이지가 20 이상이고 사용 가능하면 E','Normals until Nightsoul ends, E when ready at 20+ points','夜魂終了まで通常攻撃、夜魂値20以上でE']),
  mualaniNightsoulSurf:define('mualani',['밤혼 상태가 끝날 때까지 3스택 강화 평타 반복','Surf for 3 stacks and repeat enhanced normals until Nightsoul ends','夜魂終了まで3層獲得と強化通常攻撃を繰り返す'],c=>c.during(c.nightsoul,`if .mualani.momentum >= 3 && ${c.ready('attack')} { ${c.stateCast(c.nightsoul,'attack')} } else { ${c.act('walk')} }`)),
  clorindeNightWatch:skillWindow('clorinde',c=>c.status('clorinde-night-watch'),()=> ' && .clorinde.bolratio >= 1',['E 강화 상태가 끝날 때까지 평타, 생명의 계약이 100% 이상이면 E','Normals until E ends, E at 100%+ Bond of Life','E強化終了まで通常攻撃、命の契約100%以上でE']),
  flinsFlameBurst:define('flins',['강화 상태가 끝날 때까지 평타, Q 사용 가능 시 즉시 Q','Normals until enhancement ends, Q when ready','強化終了まで通常攻撃、Q使用可能時にQ'],c=>c.during(c.status('manifest-flame'),`if ${c.ready('burst')} { ${c.stateCast(c.status('manifest-flame'),'burst')} } else { ${c.stateAttack(c.status('manifest-flame'))} }`)),
  zibaiRadianceSkill:skillWindow('zibai',c=>c.status('zibai-skill'),()=> ' && .zibai.radiance >= 70',['E 강화 상태가 끝날 때까지 평타, 전용 게이지가 70 이상이고 사용 가능하면 E','Normals until E ends, E when ready at 70+ Radiance','E強化終了まで通常攻撃、輝き70以上でE']),
  nightsoulNormals:normalWindow('xilonen ifa',c=>c.nightsoul,nightsoulNormals),
  kachinaMountedNormals:normalWindow('kachina',c=>`${c.nightsoul} && .kachina.mounted`,['탑승한 팽이의 밤혼 상태가 끝날 때까지 평타','Normal attacks until mounted Nightsoul ends','コマ搭乗の夜魂状態終了まで通常攻撃']),
  skirkEnhancedNormals:statusNormals('skirk','seven-phase-flash',stateNormals),
  varkaEnhancedNormals:statusNormals('varka','sturm-und-drang',stateNormals),
  alyoshaBurstNormals:statusNormals('alyosha','alyosha-burst',qNormals),
  noelleBurstNormals:statusNormals('noelle','noelle-burst',qNormals),
  kokomiBurstNormals:normalWindow('sangonomiyakokomi',()=>'.status.kokomiburst > 0',qNormals),
  sethosBurstNormals:statusNormals('sethos','sethos-burst',qNormals),
  chongyunFieldNormals:define('chongyun',['E 얼음 원소 부여 장판이 끝날 때까지 평타','Normal attacks until Cryo infusion field ends','氷付与フィールド終了まで通常攻撃'],c=>c.during('.chongyun.status.chongyun-field-pending > 0 && .status.chongyunfield == 0','sleep(1);')+c.during('.status.chongyunfield > 0')),
  aloyInfusionNormals:statusNormals('aloy','rushingice',['얼음 원소 부여 강화 상태가 끝날 때까지 평타','Normal attacks until Cryo infusion ends','氷付与強化終了まで通常攻撃']),
  nilouSwordDanceNormals:statusNormals('nilou','lunarprayer',['검의 춤 강화 상태가 끝날 때까지 평타','Normal attacks until Sword Dance ends','剣舞強化終了まで通常攻撃']),
  fischlOzNormals:normalWindow('fischl',()=>'.fischl.oz',['오즈가 사라질 때까지 평타','Normal attacks until Oz expires','オズ終了まで通常攻撃']),
  razorBurstSkill:qSkill('razor','razor-q'),
  cynoBurstSkill:qSkill('cyno','cyno-q'),
  kavehBurstSkill:qSkill('kaveh','kaveh-q'),
  beidouBurstSkill:qSkill('beidou','beidouburst'),
  bennettBurstSkill:qSkill('bennett','bennettburst',true),
  freminetBurstCombo:define('freminet',['Q 강화 상태가 끝날 때까지 평타 4회 + E 반복','Repeat 4 normals + E until Q ends','Q強化終了まで通常4回＋Eを繰り返す'],c=>{const active=c.status('freminet-stalking');return c.during(active,`if ${c.ready('attack')} { ${c.repeat(4,c.stateCast(active,'attack'))} ${c.stateCast(active,'skill')} } else { sleep(12); }`)}),
  ittoBurstCombo:define('aratakiitto',['Q 강화 상태가 끝날 때까지 평타 4회 + 강공격 최대 3회 + E 반복','Repeat 4 normals + up to 3 charged attacks + E until Q ends','Q強化終了まで通常4回＋重撃最大3回＋E'],c=>{const active=c.status('itto-q');return c.during(active,`if ${c.ready('attack')} { ${c.repeat(4,c.stateCast(active,'attack'))} ${c.repeat(3,c.stateCast(active,'charge'))} ${c.stateCast(active,'skill')} } else { sleep(12); }`)}),
  raidenBurstCombo:stateCombo('raidenshogun',c=>c.status('raidenburst'),1,['몽상의 일심 상태가 끝날 때까지 평타 1회 + 강공격 반복','Repeat 1 normal + charged attack until Musou Isshin ends','夢想の一心終了まで通常1回＋重撃']),
  eulaSwordNormals:normalWindow('eula',()=>'.status.eula-q > 0',['Q 빛의 검이 폭발할 때까지 평타','Normal attacks until Lightfall Sword detonates','光臨の剣爆発まで通常攻撃']),
  xingqiuBurstNormals:statusNormals('xingqiu','xingqiuburst',['Q 우렴검 상태가 끝날 때까지 평타','Normal attacks until Rain Swords expire','雨すだれの剣終了まで通常攻撃']),
  kaeyaBurstNormals:normalWindow('kaeya',()=>'.status.kaeya-q > 0',['Q 얼음 기둥 상태가 끝날 때까지 평타','Normal attacks until icicles expire','氷柱終了まで通常攻撃']),
  rosariaBurstNormals:normalWindow('rosaria',()=>'.status.rosariaburst > 0',['Q 얼음 창이 끝날 때까지 평타','Normal attacks until Ice Lance expires','氷槍終了まで通常攻撃']),
  candaceBurstNormals:statusNormals('candace','candace-q',qNormals),
  nahidaBurstCombo:qCombo('nahida','nahida-q',2,true),
  columbinaBurstCombo:qCombo('columbina','columbina-q',2,true),
  kleeBurstCombo:qCombo('klee','kleeq',2,true),
  yanfeiBurstCombo:qCombo('yanfei','yanfei-q',3),
  dehyaBurstWait:define('dehya',['Q 상태가 끝날 때까지 지속','Stay until Q ends','Q状態終了まで継続'],c=>c.during(c.status('dehya-burst'),'sleep(12);')),
  yaoyaoBurstJump:define('yaoyao',['Q 상태가 끝날 때까지 점프 반복','Repeat jumps until Q ends','Q状態終了までジャンプを繰り返す'],c=>c.during(c.status('yaoyaoburst'),`if ${c.ready('jump')} { ${c.stateCast(c.status('yaoyaoburst'),'jump')} } else { sleep(12); }`)),
  yaoyaoBurstNormals:statusNormals('yaoyao','yaoyaoburst',qNormals),
  xiaoBurstPlunge:define('xiao',['Q 강화 상태가 끝날 때까지 점프 후 낙하 공격 반복','Repeat jump and plunge until Q ends','Q強化終了までジャンプと落下攻撃'],c=>c.during(c.status('xiaoburst'),plunges(c,c.status('xiaoburst')))),
  gamingSkillPlunge:skillSequence('gaming',plungeLabel,c=>c.act('low_plunge')),
  gamingBurstPlunge:define('gaming',['Q 상태가 끝날 때까지 E 이후 낙하 공격, 그 사이 평타','E and plunge when ready during Q, normals between','Q終了までE可能時にE＋落下攻撃、合間に通常攻撃'],c=>c.during(c.status('gaming-q'),`if ${c.ready('skill')} { ${c.stateCast(c.status('gaming-q'),'skill','',c.act('low_plunge'))} } else { ${c.stateAttack(c.status('gaming-q'))} }`)),
  xianyunSkillPlunge:skillSequence('xianyun',plungeLabel,c=>c.act('high_plunge')),
  xianyunAssistancePlunge:define('xianyun',['Q 선력이 소진될 때까지 점프 후 낙하 공격 반복','Repeat jump and plunge until Adeptal Assistance runs out','仙力が尽きるまでジャンプと落下攻撃'],c=>c.during('.xianyun.adeptal-assistance > 0',plunges(c,'.xianyun.adeptal-assistance > 0'))),
  varesaSkillPlunge:skillSequence('varesa',['E 이후 강공격 + 낙하 공격','E then charged attack and plunge','E後に重撃＋落下攻撃'],c=>c.act('charge')+c.act('high_plunge')),
  tighnariSkillAim:skillSequence('tighnari',['E 이후 2단 차지 조준 강공격 3회','E then 3 level-2 charged aimed shots','E後に2段チャージ狙い撃ち3回'],c=>aimCount(c,3)),
  doubleLevel2Aim:define('lyney sethos',['2단 차지 조준 강공격 2회','2 level-2 charged aimed shots','2段チャージ狙い撃ち2回'],c=>c.key==='sethos'?c.guard('!(.sethos.status.sethos-burst > 0)',aimCount(c,2)):aimCount(c,2)),
  faruzanSkillAim:skillSequence('faruzan',aimedLabel,c=>c.cast('aim')),
  saraSkillAim:skillSequence('kujousara',['E 이후 조준 강공격 (2돌 미만)','E then aimed shot (below C2)','E後に狙い撃ち（2凸未満）'],c=>c.cast('aim'),undefined,1),
  nilouWaterRing:define('nilou',['E 4회로 물의 고리 발동','4 E to activate water ring','E4回で水環発動'],c=>c.repeat(4,c.cast('skill'))),
  nilouSwordDance:skillSequence('nilou',['E 이후 평타 3회로 검의 춤 발동','E then 3 normals to activate Sword Dance','E後に通常3回で剣舞発動'],c=>c.normals(3)),
  durinWhiteForm:skillSequence('durin',['E 2회로 백색 형태 선택','2 E to select White Flame form','E2回で白炎の竜形態'],c=>c.cast('skill')),
  durinDarkForm:skillSequence('durin',['E 이후 평타 1회로 흑색 형태 선택','E then 1 normal to select Dark Decay form','E後に通常1回で黒蝕の竜形態'],c=>c.normals(1)),
  odetteDanceDouble:skillSequence('odette',['E 이후 E 재발동으로 무도 인형 강화','E then recast E to enhance Dance Double','E後にE再発動で舞踏の分身強化'],c=>c.cast('skill')),
  yaeTripleSkill:define('yaemiko',['사용 가능한 E 최대 3회 연속 사용','Cast E up to 3 times when ready','使用可能なEを最大3回連続使用'],c=>c.repeat(3,c.cast('skill'))),
  yaeBurstReinstall:define('yaemiko',['Q 사용 가능 시 Q 이후 E 최대 3회 재설치','Q when ready then reinstall up to 3 E','Q使用可能時にQ後E最大3回再設置'],c=>c.burst(c.repeat(3,c.cast('skill')))),
  fischlSummonOz:define('fischl',['오즈가 없을 때 E, E를 사용할 수 없으면 Q','E when Oz is absent, otherwise Q if E unavailable','オズ不在時にE、E不可ならQ'],c=>c.guard('!.fischl.oz',`if ${c.ready('skill')} { ${c.act('skill')} } else { ${c.burst()} }`)),
  kokomiRefreshJellyfish:define('sangonomiyakokomi',['E 사용 가능 시 E, 불가능하고 해파리가 남아 있으면 Q로 갱신','E when ready, otherwise refresh existing jellyfish with Q','E使用可能時にE、不可でクラゲが残っていればQで更新'],c=>`if ${c.ready('skill')} { ${c.act('skill')} } else if .status.kokomiskill > 0 { ${c.burst()} }`),
  chevreuseConditionalSkill:define('chevreuse',['과부하탄 보유 시 E 홀드, 없으면 E 터치','Hold E with Overcharged Ball, otherwise tap E','過負荷弾があればE長押し、なければ短押し'],c=>`if .chevreuse.overcharged-ball { ${c.cast('skill','[hold=1]')} } else { ${c.cast('skill','[hold=0]')} }`),
  laumaConditionalSkill:define('lauma',['푸른 이슬 보유 시 E 홀드, 없으면 E 터치','Hold E with Verdant Dew, otherwise tap E','翠露があればE長押し、なければ短押し'],c=>`if .verdant-dew > 0 { ${c.cast('skill','[hold=1]')} } else { ${c.cast('skill','[hold=0]')} }`),
  kachinaSkillOutsideNightsoul:define('kachina',['밤혼 상태가 아닐 때만 E 터치','Tap E only outside Nightsoul state','夜魂状態でない時のみE短押し'],c=>c.guard('!'+c.nightsoul,c.cast('skill','[hold=0]'))),
  iansanSkillNormal:eNormalSequence('iansan',1),
  ifaSkillLand:define('ifa',['E 이후 평타 3회, 비행 중이면 E로 비행 종료','E then 3 normals, recast E to land if airborne','E後に通常3回、飛行中ならEで着地'],c=>`if !${c.nightsoul} { ${c.cast('skill')} } ${c.guard(c.nightsoul,c.normals(3)+c.guard(c.nightsoul,c.cast('skill')))}`),
  chioriSkillNormals:define('chiori',['E 이후 평타 5회','E then 5 normals','E後に通常攻撃5回'],c=>chioriSkillNormals(c,5)),
  chioriDoubleSkillNormals:define('chiori',['E 이후 평타 5회, E 재사용 시 한 세트 추가','E then 5 normals, repeat once if E is ready','E後に通常5回、E再使用可能ならもう1セット'],c=>chioriSkillNormals(c,5)+chioriSkillNormals(c,5)),
  arlecchinoSkillCharge:skillSequence('arlecchino',['E 이후 강공격','E then charged attack','E後に重撃'],c=>c.cast('charge')),
  alhaithamBurstNormals:define('alhaitham',['Q 사용 가능 시 Q 이후 평타 2회','Q when ready then 2 normals','Q使用可能時にQ後通常2回'],c=>c.burst(c.normals(2))),
  eulaBurstSkill:define('eula',['Q 사용 가능 시 Q 이후 평타 4회 + E 홀드','Q when ready then 4 normals + hold E','Q使用可能時にQ後通常4回＋E長押し'],c=>c.burst(c.normals(4)+c.cast('skill','[hold=1]'))),
  dilucTripleSkill:skillSequence('diluc',['E → 평타 2회 → E → 평타 2회 → E','E → 2 normals → E → 2 normals → E','E → 通常2回 → E → 通常2回 → E'],c=>c.normals(2)+c.cast('skill','',c.normals(2)+c.cast('skill'))),
  naviaSkillNormals:eNormalSequence('navia',3),
  naviaDoubleSkillNormals:eNormalSequence('navia',3,2),
  tartagliaMeleeCombo:define('tartaglia',['근접 상태에서 평타 3회 + 강공격 4세트','4 sets of 3 normals + charged attack in melee stance','近接状態で通常3回＋重撃を4セット'],c=>c.repeat(4,c.guard(c.status('tartagliamelee'),c.combo(3,c.status('tartagliamelee'))))),
  tartagliaEnterMelee:define('tartaglia',['근접 상태가 아닐 때 E로 근접 상태 진입','Enter melee stance with E when ranged','遠隔状態でEから近接状態へ'],c=>c.guard('!('+c.status('tartagliamelee')+')',c.cast('skill'))),
  tartagliaExitMelee:define('tartaglia',['근접 상태일 때 E로 원거리 상태 복귀','Return to ranged stance with E when melee','近接状態でEから遠隔状態へ'],c=>c.guard(c.status('tartagliamelee'),c.cast('skill'))),
  keqingDoubleSkill:skillSequence('keqing',['E 설치 이후 사용 가능 시 E 재발동','Place E then recast when ready','E設置後、使用可能時にE再発動'],c=>c.cast('skill')),
  ayakaDash:define('kamisatoayaka',['대시 후 얼음 원소 부여','Dash for Cryo infusion','ダッシュで氷元素付与'],c=>c.cast('dash')),
  ayatoBurstOrSkill:define('kamisatoayato',['Q 사용 가능 시 Q, 불가능하면 E 이후 평타 3회','Q when ready, otherwise E then 3 normals','Q使用可能時にQ、不可ならE後通常3回'],c=>`${c.waitForBurst()} if ${c.ready('burst')} { ${c.act('burst')} } else { ${c.cast('skill','',c.normals(3))} }`),
  qiqiSkillHeal:skillSequence('qiqi',['E 이후 평타 4회로 치유','E then 4 normals for healing','E後に通常4回で回復'],c=>c.normals(4)),
  skillTap:define('mavuika kachina shenhe candace mika charlotte kirara sayu bennett',['E 터치','Tap E','E短押し'],c=>c.cast('skill','[hold=0]')),
  skillHold:define('mavuika kachina zhongli diona yunjin lisa eula skirk chevreuse lauma nahida shenhe candace mika charlotte kirara sayu jean yelan lynette navia aetheranemo lumineanemo',['E 홀드','Hold E','E長押し'],c=>c.key==='lauma'?c.guard('.verdant-dew > 0',c.cast('skill','[hold=1]')):c.cast('skill','[hold=1]')),
  yelanC6BurstNormals:define('yelan',['Q 사용 가능 시 Q 이후 강화 평타 5회','Q when ready then 5 enhanced normals','Q使用可能時にQ後強化通常5回'],c=>c.burst(c.normals(5)),6),
  emilieC6Normals:define('emilie',['Q 사용 가능 시 Q, 불가능하면 E 사용 후 강화 평타 4회','Q or E when ready then 4 enhanced normals','Q使用可能時にQ、不可ならE後強化通常4回'],c=>{const enhanced=c.repeat(4,c.stateCast(c.status('emilie-c6'),'attack'));return `${c.waitForBurst()} if ${c.ready('burst')} { ${c.act('burst')} ${enhanced} } else { ${c.cast('skill','',enhanced)} }`},6),
  doriC6SkillNormals:skillSequence('dori',['E 이후 번개 원소 부여 평타 3회','E then 3 Electro-infused normals','E後に雷付与通常3回'],c=>c.repeat(3,c.stateCast(c.infusion('dori-c6'),'attack')),6),
  kazuhaC6Combo:stateCombo('kaedeharakazuha',c=>c.status('kazuha-c6-dmgup'),2,['강화 상태가 끝날 때까지 평타 2회 + 강공격 반복','Repeat 2 normals + charged attack until enhancement ends','強化終了まで通常2回＋重撃'],6),
  lynetteC6Normals:statusNormals('lynette','lynette-c6-buff',['E 바람 원소 부여 강화 상태가 끝날 때까지 평타','Normals until E Anemo infusion ends','E風付与強化終了まで通常攻撃'],6),
  laumaC6Normals:define('lauma',stateNormals,c=>c.during('.lauma.status.lauma-c6-pending > 0 && .lauma.pale-hymn == 0','sleep(1);')+c.during('.lauma.pale-hymn > 0'),6),
  pyroTravelerC6Normals:normalWindow('aetherpyro luminepyro',c=>c.nightsoul,['밤혼 상태가 끝날 때까지 불 원소 부여 평타','Pyro-infused normals until Nightsoul ends','夜魂終了まで炎付与通常攻撃'],6),
  noelleC1Heal:skillSequence('noelle',['E 이후 사용 가능 시 Q + 평타 4회로 치유','E then Q when ready and 4 normals for healing','E後にQ使用可能時Q＋通常4回で回復'],c=>c.burst()+c.normals(4),1),
  xinyanC2Shield:skillSequence('xinyan',['E 이후 사용 가능 시 Q로 보호막 갱신','E then Q when ready to refresh shield','E後にQ使用可能時シールド更新'],c=>c.burst(),2),
  normalCharge1x3:shortCombo('keqing mona',1,3),
  normalCharge2x2:shortCombo('kamisatoayaka ningguang lisa aethercryo luminecryo',2,2),
  normalCharge2x3:shortCombo('sucrose lanyan yaemiko',2,3),
  normalCharge3x2:shortCombo('jean',3,2),
  normalCharge2x1:shortCombo('shikanoinheizou',2,1),
  beidouSkillTap:define('beidou',['E 터치','Tap E','E短押し'],c=>c.cast('skill','[counter=0]')),
  beidouSkillHold:define('beidou',['E 홀드 (최대 반격)','Hold E (full counter)','E長押し（最大反撃）'],c=>c.cast('skill','[counter=2]')),
  sayuFullRoll:define('sayu',['E 홀드 구르기 상태가 끝날 때까지 지속','Stay in hold E roll until it ends','E長押し転がり終了まで継続'],c=>c.cast('skill','[hold=600]')),
  sigewinneHold:define('sigewinne',['E 홀드','Hold E','E長押し'],c=>c.cast('skill','[hold=2]')),
  bennettHoldLevel1:define('bennett',['E 홀드 1단 차지','Hold E level 1','E長押し1段チャージ'],c=>c.cast('skill','[hold=1]')),
  bennettHoldLevel2:define('bennett',['E 홀드 2단 차지','Hold E level 2','E長押し2段チャージ'],c=>c.cast('skill','[hold=2]')),
  hydroTravelerFullHold:define('aetherhydro luminehydro',['E 홀드 상태가 끝날 때까지 지속','Hold E until it ends','E長押し終了まで継続'],c=>c.cast('skill','[hold=1]')),
  ganyuLevel2Aim:define('ganyu',['2단 차지 조준 강공격 반복','Repeat level-2 charged aimed shots','2段チャージ狙い撃ちを繰り返す'],c=>aimCount(c,c.repeatCount)),
  ayakaDashNormals:define('kamisatoayaka',['대시 이후 얼음 원소 부여 상태가 끝날 때까지 평타','Dash then normals until Cryo infusion ends','ダッシュ後に氷付与終了まで通常攻撃'],c=>c.cast('dash','',c.during(c.infusion('ayaka-dash')))),
  keqingInfusionNormals:define('keqing',['E 재발동 이후 번개 원소 부여 상태가 끝날 때까지 평타','Recast E then normals until Electro infusion ends','E再発動後に雷付与終了まで通常攻撃'],c=>c.guard('.status.keqingstiletto > 0',c.cast('skill'))+c.during(c.infusion('keqing-a1'))),
  chioriSkillRecast:define('chiori',['E 이후 E 재발동','E then recast E','E後にE再発動'],c=>`if !(${c.status('chiori-a1-window')}) { ${c.cast('skill')} } ${c.guard(c.status('chiori-a1-window'),c.cast('skill'))}`),
  chioriC6SkillNormals:define('chiori',['E 재사용 가능 시 E, 강화 평타 반복','Recast E when ready and repeat enhanced normals','E使用可能時にE、強化通常攻撃を繰り返す'],c=>{
    const tailoring='.chiori.tailoring'
    const followUp=c.status('chiori-a1-window')
    const skillReady=c.ready('skill')
    // During the A1 follow-up window, use a normal attack to apply Tailoring instead of recasting E (which swaps characters).
    const enhanced=`${tailoring} || ${followUp}`
    return `for let j = 0; j < ${c.repeatCount} && (${enhanced} || ${skillReady}); j = j + 1 { if ${skillReady} && !(${followUp}) { ${c.stateCast('!('+followUp+')','skill')} } ${c.stateCast('('+enhanced+')','attack')} }`
  },6),
  chioriSkillInfusion:define('chiori',['E 이후 평타로 바위 원소 부여 발동','E then normal attack to activate Geo infusion','E後に通常攻撃で岩付与発動'],c=>chioriSkillNormals(c,1)),
  barbaraSkillNormals:normalWindow('barbara',()=>'.status.barbara-e > 0',['E 치유 상태가 끝날 때까지 평타','Normals until E healing state ends','E回復状態終了まで通常攻撃']),
  furinaC6SkillNormals:skillSequence('furina',['E 이후 강화 평타 최대 6회','E then up to 6 enhanced normals','E後に強化通常攻撃最大6回'],c=>c.repeat(6,c.stateCast('.furina.status.center-of-attention > 0 && .furina.c6-count < 6','attack')),6),
} satisfies Record<string,SpecialAction>

export type SpecialActionId=keyof typeof specialActions
export function getSpecialActions(key:string|undefined,cons:number):SpecialActionId[]{
  return (Object.keys(specialActions) as SpecialActionId[]).filter(id=>{
    const action=specialActions[id]
    return key!==undefined&&action.characters.includes(key)&&cons>=(action.minCons??0)&&cons<=(action.maxCons??6)
  })
}
export function buildSpecialAction(id:SpecialActionId,key:string,burst:(after?:string)=>string,repeatCount=1){
  return specialActions[id].build(createActionContext(key,burst,repeatCount))
}
export const specialActionLabels=Object.fromEntries(Object.entries(specialActions).map(([id,action])=>[id,action.label])) as Record<SpecialActionId,LocalizedText>
export const isSpecialAction=(id:string):id is SpecialActionId=>Object.hasOwn(specialActions,id)
