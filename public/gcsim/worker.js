/* TeyTey's message adapter for the unmodified gcsim WASM executable. */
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

function summarize(statistics, sample, request) {
  const duration = statistics.duration.mean;
  const actions = statistics.character_actions?.[0]?.sources ?? {};
  const means = statistics.source_dps?.[0]?.sources ?? {};
  const hits = statistics.source_damage_instances?.[0]?.sources ?? {};
  const sources = Object.entries(means).map(([name, value]) => ({name, damage:value.mean*duration, hits:hits[name]?.mean??0})).sort((a,b)=>b.damage-a.damage);
  const logs = sample.logs ?? [];
  let energy = request.fullEnergy ? request.cost : 0;
  let cost = request.cost;
  const events = [];
  const energyChanges = [{time:0,energy}];
  for (const log of logs) {
    if (log.char_index!==0) continue;
    const time = log.frame/60;
    if (time > duration) continue;
    if (log.event==='energy') {
      cost = log.logs.max_energy ?? cost;
      energy = log.logs.post_recovery ?? log.logs.post_drain ?? energy;
      energyChanges.push({time,energy});
    } else if (log.event==='action' && ['skill','burst'].includes(log.logs.action)) {
      events.push({time,action:log.logs.action==='skill'?'E':'Q',energy});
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

self.onmessage=async ({data:request})=>{
  try {
    await loadEngine();
    assertSuccess(validateConfig(request.config));
    assertSuccess(initializeWorker(request.config));
    assertSuccess(initializeAggregator(request.config));
    for(let i=0;i<request.iterations;i++) {
      const buffer=assertSuccess(simulate());
      assertSuccess(aggregate(buffer));
      if((i+1)%4===0)postMessage({type:'progress',completed:i+1});
    }
    const output=assertSuccess(flush());
    const result=assertSuccess(output.result);
    const example=assertSuccess(sample(request.config,result.statistics.p50_seed??'42'));
    postMessage({type:'result',result:summarize(result.statistics,example,request)});
  } catch(error) {
    postMessage({type:'error',message:error instanceof Error?error.message:String(error)});
  }
};
