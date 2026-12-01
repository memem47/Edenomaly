// Cross-platform deterministic unattended game engine: runs in Node and Web Workers.
import {Ecosystem} from './simulation.js?v=2026.12.03.1';
import {GameSession,INTERVENTIONS,GAME_PHASES} from './game-mode.js?v=2026.12.03.1';
import {chooseChallengeSites,rankChallengeSpecies} from './map-challenge.js';
import {randomGameFounder} from './quick-start.js';
import {observeEcology} from './ecology-log.js';
export const COLORS=['balanced','arid','wetland','rocky','cold','wilderness'];
export const POLICIES=['random','adaptive','none'];
export const fields=['run','seed','map','founders','endReason','steps','population','eggs','peak','knownSpecies','livingSpecies','generation','phase','pointsEarned','pointsSpent','actions','births','deaths','starvation','dehydration','predation','infection','grassCellsStart','grassCellsEnd','pondCellsStart','pondCellsEnd','seedRainCount','cultivationEvents','excavationEvents','rainPondEvents',
 'championName','championScore','championStamina','championDiet','championFitness','milestones',
 'juvenileStarvation','adultStarvation','starvedNearFood','eggOnlyMax','eggBankRecoveries','durationMs'];
export const timelineFields=['run','seed','map','step','phase','population','adults','juveniles','eggs','livingSpecies','discoveredSpecies','maxGeneration','herbivores','omnivores','carnivores','grass','waterweed','food','water','meanEnergy','meanHpPercent','infected','births','deaths','deathStarvation','deathPredation','deathInfection','temperature','season','points','grassCells','pondCells'];
export const actionFields=['run','seed','map','step','kind','cost','x','y','reason','pointsBefore','pointsAfter'];
export const achievementFields=['run','seed','map','step','phase','key','label','points'];
const esc=x=>/[,\n"\r]/.test(String(x??''))?'"'+String(x??'').replaceAll('"','""')+'"':String(x??'');
export const toCSV=(rows,columns)=>[columns.join(','),...rows.map(row=>columns.map(k=>esc(row[k])).join(','))].join('\n')+'\n';
const countTiles=(w,kind)=>w.tiles.reduce((n,t)=>n+(t===kind?1:0),0);
function random(seed){
 let n=(seed^0x9e3779b9)>>>0;
 return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
}
const pick=(items,rng)=>items[Math.floor(rng()*items.length)];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const actions=Object.freeze([
 'seed','seed','seed','fertilize','fertilize','rain','rain',
 'moistureRetention','moistureRetention',
 'nursery','oasis','clinic','veteranCare','reserveForest',
 'autoSeeder','autoIrrigator','sanctuary',
 'mutationPulse','evolutionSanctuary'
]);
function tryRandomIntervention(w,session,rng,run,map){
 const viable=actions.filter(k=>session.points>=INTERVENTIONS[k].cost);
 if(!viable.length)return null;
 for(let attempt=0;attempt<40;attempt++){
  const kind=pick(viable,rng);
  let x,y;
  if(w.units.length&&rng()<.84){
   const u=pick(w.units,rng),rad=100;
   x=clamp(u.x+(rng()-.5)*rad,1,1199);
   y=clamp(u.y+(rng()-.5)*rad,1,699);
  }else{
   x=clamp(Math.floor(rng()*60)*20+10,1,1199);
   y=clamp(Math.floor(rng()*35)*20+10,1,699);
  }
  if(!session.canIntervene(kind,x,y))continue;
  const pointsBefore=session.points;
  if(!session.intervene(kind,x,y))continue;
  return {run,seed:w.initialSeed,map,step:w.tick,kind,cost:INTERVENTIONS[kind].cost,
   x:+x.toFixed(1),y:+y.toFixed(1),pointsBefore,pointsAfter:session.points};
 }
 return null;
}
// No omniscience: observations are restricted to current population, local
// vegetation, soil moisture and infection. Candidate actions are charged by
// the same GameSession.intervene rules as manual play.
export function tryAdaptiveIntervention(w,session,rng,run,map){
 const living=w.units.filter(u=>!u.dead);
 if(!living.length)return null;
 const candidates=living.map(u=>{
  const i=w.cell(u.x,u.y),tile=w.tiles[i];
  return {u,i,tile,plant:tile===1?w.waterweed[i]:w.grass[i],
   moisture:w.soilWater[i],soil:w.soil[i]};
 });
 const starving=candidates.filter(c=>c.u.energy<100);
 const weakest=(starving.length?starving:candidates)
  .sort((a,b)=>a.u.energy-b.u.energy)[0];
 const infected=candidates.filter(c=>c.u.infection>15);
 const dry=candidates.filter(c=>c.moisture<25||c.u.hydration<48);
 const steps=[];
 if(infected.length>=2){
  steps.push({kind:'clinic',site:infected[0],reason:'infection_cluster'});
 }
 if(dry.length>living.length*.35){
  steps.push({kind:'moistureRetention',site:dry[0],reason:'dry_soil_retention'});
  steps.push({kind:'rain',site:weakest,reason:'dry_habitat'});
  steps.push({kind:'oasis',site:dry[0],reason:'low_hydration'});
 }
 if(starving.length>0){
  steps.push({kind:'seed',site:weakest,reason:'low_energy'});
  if(weakest.moisture<16)steps.unshift({kind:'moistureRetention',site:weakest,reason:'prepare_dry_soil_for_seeds'});
  if(weakest.soil<32&&weakest.moisture>=16)
   steps.push({kind:'fertilize',site:weakest,reason:'depleted_soil'});
 }
 if(w.eggs.length>=5&&living.length<20)
  steps.push({kind:'nursery',site:weakest,reason:'egg_survival'});
 if(w.wildernessMode&&w.tick>350&&living.length>=4)
  steps.push({kind:'autoSeeder',site:weakest,reason:'wilderness_expansion'});
 if(session.points>=240&&w.tick>450)
  steps.push({kind:'autoSeeder',site:weakest,reason:'sustained_food_supply'});
 // Deterministic jitter prevents targeting the exact same location every time
 // while keeping repeated seeds reproducible.
 for(const step of steps){
  const {kind,site,reason}=step;
  const x=clamp(site.u.x+(rng()-.5)*18,1,1199),
   y=clamp(site.u.y+(rng()-.5)*18,1,699);
  if(!session.canIntervene(kind,x,y))continue;
  const pointsBefore=session.points;
  if(!session.intervene(kind,x,y))continue;
  return {run,seed:w.initialSeed,map,step:w.tick,kind,reason,
   cost:INTERVENTIONS[kind].cost,x:+x.toFixed(1),y:+y.toFixed(1),
   pointsBefore,pointsAfter:session.points};
 }
 return null;
}
export function runAutoTrial({seed=1001,steps=6000,interval=100,actionInterval=80,
 map='random',founders='random',policy='random',version='development',run=1}={}){
 if(!Number.isInteger(seed)||seed<1||seed>2147483647)throw Error('Invalid seed');
 if(!Number.isInteger(steps)||steps<1||steps>10000000)throw Error('Invalid step limit');
 if(!Number.isInteger(interval)||interval<1||interval>steps)throw Error('Invalid sample interval');
 if(!Number.isInteger(actionInterval)||actionInterval<1)throw Error('Invalid action interval');
 if(!COLORS.includes(map)&&map!=='random')throw Error('Invalid map');
 if(!POLICIES.includes(policy))throw Error('Invalid policy');
 const rng=random(seed+run*7919);
 const selectedMap=map==='random'?pick(COLORS,rng):map;
 const founderCount=founders==='random'?1+Math.floor(rng()*3):Math.trunc(founders);
 if(!Number.isInteger(founderCount)||founderCount<1||founderCount>3)throw Error('Invalid founders');
 const w=new Ecosystem(seed);
 w.mapProfile=selectedMap==='wilderness'?'balanced':selectedMap;
 w.wildernessMode=selectedMap==='wilderness';w.reset();w.headless=true;w.headlessEventCounts={};
 const candidates=selectedMap==='wilderness'?
  chooseChallengeSites(w,founderCount,w.wildernessOrigin):
  chooseChallengeSites(w,founderCount);
 const site=candidates[0];
 if(!site)throw Error('No viable founder site');
 const founder=randomGameFounder(w,site);
 const session=new GameSession(w);
 if(!session.start(site.x,site.y,{founderGenome:founder,founderCount,
   founderSites:candidates,exploration:founderCount>1}))throw Error('Failed to start game');
 const beginGrass=countTiles(w,0),beginWater=countTiles(w,1);
 const timeline=[],interventions=[];
 let peak=w.units.length;
 const started=performance.now();
 const sample=()=>{
  const obs=observeEcology(w);
  timeline.push({run,seed,map:selectedMap,...Object.fromEntries(
   timelineFields.filter(k=>Object.hasOwn(obs,k)).map(k=>[k,obs[k]])),
   phase:session.phase,points:session.points,grassCells:countTiles(w,0),pondCells:countTiles(w,1)});
 };
 sample();
 for(let step=1;step<=steps;step++){
  w.step();
  peak=Math.max(peak,w.units.length);
  if(step%20===0)session.observe();
  if(policy!=='none'&&step%actionInterval===0&&session.active&&!session.finished){
   const action=policy==='adaptive'?tryAdaptiveIntervention(w,session,rng,run,selectedMap):
    tryRandomIntervention(w,session,rng,run,selectedMap);
   if(action)interventions.push(action);
  }
  const ended=w.units.length===0&&w.eggs.length===0;
  if(step%interval===0||step===steps||ended)sample();
  if(ended){session.observe();break;}
 }
 const obs=observeEcology(w);
 const endReason=w.units.length===0&&w.eggs.length===0?'extinction':'step_limit';
 const top=rankChallengeSpecies(w,12);
 const winner=top[0]??null;
 const ms=Math.round(performance.now()-started);
 const deaths=w.deathCauses;
 const starvingDeaths=(w.deathRecords??[]).filter(d=>d.cause==='飢餓・栄養不足'||d.cause==='飢餓');
 const summary={
  run,seed,map:selectedMap,founders:session.founderCount,endReason,steps:w.tick,
  population:w.units.length,eggs:w.eggs.length,peak,knownSpecies:w.species.size,
  livingSpecies:obs.livingSpecies,generation:obs.maxGeneration,
  phase:GAME_PHASES[session.phase].name,pointsEarned:session.earned,
  pointsSpent:session.spent,actions:interventions.length,births:obs.births,
  deaths:obs.deaths,starvation:obs.deathStarvation,
  dehydration:(deaths['脱水・水分不足']??0),predation:obs.deathPredation,
  infection:obs.deathInfection,grassCellsStart:beginGrass,
  grassCellsEnd:countTiles(w,0),pondCellsStart:beginWater,
  pondCellsEnd:countTiles(w,1),seedRainCount:w.seedRainCount,
  cultivationEvents:w.cultivationEvents,excavationEvents:w.excavationEvents,
  rainPondEvents:w.rainPondEvents,
  championName:winner?.name??'',championScore:winner?.score??0,
  championStamina:winner?.stamina??null,championDiet:winner?.diet??null,
  championFitness:winner?.fitness??null,milestones:session.achievementHistory.length,
  juvenileStarvation:starvingDeaths.filter(d=>d.stage==='juvenile').length,
  adultStarvation:starvingDeaths.filter(d=>d.stage==='adult').length,
  starvedNearFood:starvingDeaths.filter(d=>d.nearbyEdibleFood>=20).length,
  eggOnlyMax:w.longestEggOnlySteps??0,eggBankRecoveries:w.eggRescueProgress??0,
  durationMs:ms
 };
 return {summary,timeline,interventions,achievements:session.achievementHistory.map(entry=>({run,seed,map:selectedMap,...entry})),rankings:top,world:w,session};
}
export function analyzeAutoRuns(runs){
 const groups={};
 const count=runs.length||1;
 const avg=(key)=>+(runs.reduce((s,r)=>s+(Number(r[key])||0),0)/count).toFixed(2);
 for(const row of runs){
  (groups[row.map]??=[]).push(row);
 }
 const byMap=Object.fromEntries(Object.entries(groups).map(([map,arr])=>{
  const average=k=>+(arr.reduce((n,r)=>n+(Number(r[k])||0),0)/arr.length).toFixed(2);
  return [map,{runs:arr.length,extinctions:arr.filter(r=>r.endReason==='extinction').length,
   meanSteps:average('steps'),meanPeak:average('peak'),
   meanDiscoveredSpecies:average('knownSpecies'),meanSurvivors:average('population'),
   meanWinnerStamina:average('championStamina'),meanWinnerDiet:average('championDiet'),
   meanWinnerFitness:average('championFitness'),
   meanGrassExpansion:+(arr.reduce((n,r)=>n+r.grassCellsEnd-r.grassCellsStart,0)/arr.length).toFixed(1)}];
 }));
 const issues=[];
 const extinct=runs.filter(r=>r.endReason==='extinction');
 if(extinct.length)issues.push({code:'extinction',count:extinct.length,rate:+(extinct.length/count).toFixed(2),
  action:'Reduce seasonal collapse and test adaptation or intervention timing against no-intervention baseline'});
 const early=runs.filter(r=>r.endReason==='extinction'&&r.steps<=1200);
 if(early.length)issues.push({code:'early_extinction',count:early.length,
  action:'Inspect food, hydration, founder viability and eggs at the extinction tick'});
 const low=runs.filter(r=>r.knownSpecies<=2);
 if(low.length)issues.push({code:'low_diversity',count:low.length,
  action:'Compare mixed founder starts, niche accessibility and mutation opportunities'});
 const green=runs.filter(r=>r.map==='wilderness'&&r.grassCellsEnd-r.grassCellsStart>300&&r.steps>=2400);
 if(green.length)issues.push({code:'wilderness_greening',count:green.length,
  action:'Investigate natural seed spread versus deliberate planting and creature cultivation'});
 const eggStall=runs.filter(r=>r.eggOnlyMax>=600);
 if(eggStall.length)issues.push({code:'egg_only_stagnation',count:eggStall.length,
  action:'Inspect hatch readiness, suitable egg temperatures and incubation rate'});
 const juvenile=runs.filter(r=>r.starvation>=10&&r.juvenileStarvation/r.starvation>.65);
 if(juvenile.length)issues.push({code:'juvenile_starvation',count:juvenile.length,
  action:'Review actual feeding successes, accessible food and juvenile survival'});
 const starve=runs.filter(r=>r.deaths>10&&r.starvation/r.deaths>.60);
 if(starve.length)issues.push({code:'starvation_dominates',count:starve.length,
  action:'Check seasonal food shortage, plant growth and foraging access'});
 return {runs:runs.length,byMap,overall:{extinctions:extinct.length,meanSteps:avg('steps'),
  meanPeak:avg('peak'),meanDiscoveries:avg('knownSpecies'),
  meanInterventions:avg('actions')},issues,
  note:'Observational diagnostics, not proof of intervention causality. Step-limit trials are censored, not game-over.'};
}
