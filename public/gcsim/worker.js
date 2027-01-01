/* SPDX-License-Identifier: AGPL-3.0-or-later
 * TeyTey's message adapter for the gcsim WASM executable.
 */
importScripts('wasm_exec.js');

function assertSuccess(value) {
  if (typeof value !== 'string') return value;
  const parsed = JSON.parse(value);
  if (parsed.error) throw new Error(parsed.error);
  return parsed;
}

async function loadEngine() {
  const response = await fetch('engine.wasm.gz');
  if (!response.ok) throw new Error('Cannot load the combat engine.');
  let bytes = await response.arrayBuffer();
  const header = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 4));
  // Fetch already decodes HTTP Content-Encoding, while some static hosts serve the raw gzip file.
  if (header[0] === 0x1f && header[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await new Response(stream).arrayBuffer();
  }
  if (!WebAssembly.validate(bytes)) throw new Error('Invalid combat engine (WASM) response.');
  const go = new Go();
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
  void go.run(instance);
}

function sourceAttackTags(logs, charIndex) {
  const tags = new Map();
  for (const log of logs) {
    if (log.char_index===charIndex && log.event==='damage' && typeof log.logs?.abil==='string' && typeof log.logs['attack-tag']==='number') {
      tags.set(log.logs.abil,log.logs['attack-tag']);
    }
  }
  return tags;
}

function summarize(statistics, sample, request) {
  const duration = statistics.duration.mean;
  const actions = statistics.character_actions?.[0]?.sources ?? {};
  const means = statistics.source_dps?.[0]?.sources ?? {};
  const hits = statistics.source_damage_instances?.[0]?.sources ?? {};
  const logs = sample.logs ?? [];
  const tags = sourceAttackTags(logs,0);
  const sources = Object.entries(means).map(([name, value]) => ({name, damage:value.mean*duration, hits:hits[name]?.mean??0, attackTag:tags.get(name)})).sort((a,b)=>b.damage-a.damage);
  let energy = request.fullEnergy ? request.cost : 0;
  let cost = request.cost;
  let resourceValue;
  const events = [];
  const energyChanges = [{time:0,energy}];
  for (const log of logs) {
    const time = log.frame/60;
    if (time > duration) continue;
    if(log.event==='user'&&log.msg?.startsWith('teytey-build-resource|')){
      const value=Number(log.msg.split('|')[2]);
      if(Number.isFinite(value))resourceValue=value;
      continue;
    }
    if (log.char_index!==0) continue;
    if (log.event==='energy') {
      cost = log.logs.max_energy ?? cost;
      energy = log.logs.post_recovery ?? log.logs.post_drain ?? energy;
      energyChanges.push({time,energy});
    } else if (log.event==='action' && ['skill','burst'].includes(log.logs.action)) {
      events.push({time,action:log.logs.action==='skill'?'E':'Q',energy,resourceValue});
    }
  }
  const timeline = [{time:0,damage:0,energy:request.fullEnergy?cost:0}];
  const buckets = statistics.damage_buckets?.buckets ?? [];
  const bucketSize = (statistics.damage_buckets?.bucket_size ?? 30)/60;
  let damage=0,index=0, currentEnergy=timeline[0].energy;
  for(let i=0;i<buckets.length;i++) {
    const time=Math.min(duration,(i+1)*bucketSize);
    damage += buckets[i].mean;
    while(index<energyChanges.length && energyChanges[index].time<=time)currentEnergy=energyChanges[index++].energy;
    timeline.push({time,damage,energy:currentEnergy});
  }
  if(timeline.at(-1).time<duration)timeline.push({time:duration,damage:statistics.total_damage.mean,energy});
  return {
    total:statistics.total_damage.mean,dps:statistics.dps.mean,duration,iterations:statistics.iterations,
    castCounts:{N:(actions.attack?.mean??0)+(actions.charge?.mean??0)+(actions.aim?.mean??0)+(actions.high_plunge?.mean??0)+(actions.low_plunge?.mean??0),E:actions.skill?.mean??0,Q:actions.burst?.mean??0},
    sources,timeline,events,energy,cost
  };
}

function summarizeParty(statistics, sample, request) {
  const duration = statistics.duration.mean;
  const profiles = sample.character_details ?? [];
  const states = profiles.map(profile => {
    const cost = request.members.find(member => member.key === profile.name)?.cost ?? 0;
    return {key:profile.name,cost,energy:request.fullEnergy?cost:0};
  });
  const reactions = new Map();
  const members = states.map(({key}, index) => {
    const actions = statistics.character_actions?.[index]?.sources ?? {};
    const means = statistics.source_dps?.[index]?.sources ?? {};
    const hits = statistics.source_damage_instances?.[index]?.sources ?? {};
    const tags = sourceAttackTags(sample.logs??[],index);
    const memberReactions = Object.entries(statistics.source_reactions?.[index]?.sources ?? {})
      .map(([name,value])=>({name,count:value.mean})).filter(reaction=>reaction.count>0);
    for (const {name,count} of memberReactions) reactions.set(name,(reactions.get(name)??0)+count);
    const dps = statistics.character_dps?.[index]?.mean ?? 0;
    return {
      key,dps,damage:dps*duration,fieldTime:statistics.field_time?.[index]?.mean??0,
      castCounts:{N:(actions.attack?.mean??0)+(actions.charge?.mean??0)+(actions.aim?.mean??0)+(actions.high_plunge?.mean??0)+(actions.low_plunge?.mean??0),E:actions.skill?.mean??0,Q:actions.burst?.mean??0},
      sources:Object.entries(means).map(([name,value])=>({name,damage:value.mean*duration,hits:hits[name]?.mean??0,attackTag:tags.get(name)})).sort((a,b)=>b.damage-a.damage),
      reactions:memberReactions,
    };
  });
  const {events}=partyEvents(sample,request,duration);
  const timeline=[{time:0,damage:0}];
  const bucketSize=(statistics.damage_buckets?.bucket_size??30)/60;
  let damage=0;
  for (const [index,bucket] of (statistics.damage_buckets?.buckets??[]).entries()) {
    damage+=bucket.mean;
    timeline.push({time:Math.min(duration,(index+1)*bucketSize),damage});
  }
  if (timeline.at(-1).time<duration)timeline.push({time:duration,damage:statistics.total_damage.mean});
  return {total:statistics.total_damage.mean,dps:statistics.dps.mean,duration,iterations:statistics.iterations,members,timeline,events,reactions:[...reactions].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count)};
}

function partyEvents(sample,request,duration) {
  const states=(sample.character_details??[]).map(profile=>{
    const cost=request.members.find(member=>member.key===profile.name)?.cost??0;
    return {key:profile.name,cost,energy:request.fullEnergy?cost:0};
  });
  const events = [];
  const steps = [];
  const actions={swap:'swap',skill:'E',burst:'Q'};
  if(request.mode==='party-build')Object.assign(actions,{attack:'normal',charge:'charge',aim:'charge',high_plunge:'highPlunge',low_plunge:'lowPlunge'});
  let stepNumber;
  let specialChargeKey;
  let specialChargeLogged=false;
  const resources=new Map();
  for (const log of sample.logs ?? []) {
    const state=states[log.char_index];
    const time=log.frame/60;
    if (time<0 || time>duration) continue;
    if (log.event==='user' && log.msg?.startsWith('teytey-build-step|')) {
      const [,step,key]=log.msg.split('|');
      stepNumber=Number(step);
      specialChargeKey=key;
      specialChargeLogged=false;
      steps.push({stepNumber,time});
      continue;
    }
    if(log.event==='user'&&log.msg?.startsWith('teytey-build-resource|')){
      const [,key,value]=log.msg.split('|');
      if(Number.isFinite(Number(value)))resources.set(key,Number(value));
      continue;
    }
    if (log.event==='user' && (log.msg?.startsWith('teytey-q-skip|') || log.msg?.startsWith('teytey-e-skip|'))) {
      const [,step,key,energy,cooldown,resource]=log.msg.split('|');
      const member=states.find(state=>state.key===key);
      if (member && Number.isFinite(Number(energy))) {
        events.push({time,key,action:log.msg.startsWith('teytey-e-skip|')?'E-skip':'Q-skip',energy:Number(energy),cost:member.cost,stepNumber:Number(step),cooldownFrames:Number.isFinite(Number(cooldown))?Math.max(0,Number(cooldown)):undefined,resourceValue:Number.isFinite(Number(resource))?Number(resource):undefined});
      }
      continue;
    }
    if (!state) continue;
    if (log.event==='energy') {
      state.cost=log.logs.max_energy??state.cost;
      state.energy=log.logs.post_recovery??log.logs.post_drain??state.energy;
    } else if (log.event==='action' && Object.hasOwn(actions,log.logs.action)) {
      let action=actions[log.logs.action];
      if(action==='charge'&&state.key===specialChargeKey){
        if(specialChargeLogged)continue;
        specialChargeLogged=true;
        action='specialCharge';
      }
      events.push({time,key:state.key,action,energy:state.energy,cost:state.cost,stepNumber,resourceValue:resources.get(state.key)});
    }
  }
  return {events,steps};
}

self.onmessage=async ({data:request})=>{
  try {
    await loadEngine();
    assertSuccess(validateConfig(request.config));
    if(request.mode==='party-build'){
      const example=assertSuccess(sample(request.config,'42'));
      postMessage({type:'result',result:partyEvents(example,request,request.duration)});
      return;
    }
    assertSuccess(initializeWorker(request.config));
    assertSuccess(initializeAggregator(request.config));
    for(let i=0;i<request.iterations;i++) {
      const buffer=assertSuccess(simulate());
      assertSuccess(aggregate(buffer));
      if((i+1)%4===0)postMessage({type:'progress',completed:i+1});
    }
    const output=assertSuccess(flush());
    const result=assertSuccess(output.result);
    const example=assertSuccess(sample(request.sampleConfig??request.config,result.statistics.p50_seed??'42'));
    const summary=request.mode==='party'?summarizeParty(result.statistics,example,request):summarize(result.statistics,example,request);
    postMessage({type:'result',result:summary});
  } catch(error) {
    postMessage({type:'error',message:error instanceof Error?error.message:String(error)});
  }
};
