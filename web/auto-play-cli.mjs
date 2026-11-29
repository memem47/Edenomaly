#!/usr/bin/env node
// Reproducible unattended game sessions: random maps, founders and paid
// interventions; repeats until extinction or an explicit safety step limit.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {Ecosystem,MAP_PROFILES} from './simulation.js';
import {GameSession,INTERVENTIONS,GAME_PHASES} from './game-mode.js';
import {chooseChallengeSites,rankChallengeSpecies} from './map-challenge.js';
import {randomGameFounder} from './quick-start.js';
import {observeEcology} from './ecology-log.js';
import {speciesReport,speciesCSV} from './species-statistics.js';

const COLORS=['balanced','arid','wetland','rocky','cold','wilderness'];
const POLICIES=['random','none'];
const fields=['run','seed','map','founders','endReason','steps','population','eggs','peak','knownSpecies','livingSpecies','generation','phase','pointsEarned','pointsSpent','actions','births','deaths','starvation','dehydration','predation','infection','grassCellsStart','grassCellsEnd','pondCellsStart','pondCellsEnd','seedRainCount','cultivationEvents','excavationEvents','rainPondEvents','durationMs'];
const timelineFields=['run','seed','map','step','phase','population','adults','juveniles','eggs','livingSpecies','discoveredSpecies','maxGeneration','herbivores','omnivores','carnivores','grass','waterweed','food','water','meanEnergy','meanHpPercent','infected','births','deaths','deathStarvation','deathPredation','deathInfection','temperature','season','points','grassCells','pondCells'];
const actionFields=['run','seed','map','step','kind','cost','x','y','pointsBefore','pointsAfter'];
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
 'terrain0','terrain0','terrain1','terrain4','terrain2',
 'nursery','oasis','clinic','veteranCare','reserveForest',
 'autoSeeder','autoIrrigator','lakeMaker','sanctuary',
 'mutationPulse','evolutionSanctuary','worldShaper'
]);
function tryRandomIntervention(w,session,rng,run,map){
 const viable=actions.filter(k=>session.points>=INTERVENTIONS[k].cost);
 if(!viable.length)return null;
 for(let attempt=0;attempt<40;attempt++){
  const kind=pick(viable,rng);
  let x,y;
  if(w.units.length&&rng()<.84){
   const u=pick(w.units,rng),rad=kind==='terrain1'||kind==='lakeMaker'?50:100;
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
  if(policy==='random'&&step%actionInterval===0&&session.active&&!session.finished){
   const action=tryRandomIntervention(w,session,rng,run,selectedMap);
   if(action)interventions.push(action);
  }
  const ended=w.units.length===0&&w.eggs.length===0;
  if(step%interval===0||step===steps||ended)sample();
  if(ended){session.observe();break;}
 }
 const obs=observeEcology(w);
 const endReason=w.units.length===0&&w.eggs.length===0?'extinction':'step_limit';
 const top=rankChallengeSpecies(w,12);
 const ms=Math.round(performance.now()-started);
 const deaths=w.deathCauses;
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
  rainPondEvents:w.rainPondEvents,durationMs:ms
 };
 return {summary,timeline,interventions,rankings:top,world:w,session};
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
 const starve=runs.filter(r=>r.deaths>10&&r.starvation/r.deaths>.60);
 if(starve.length)issues.push({code:'starvation_dominates',count:starve.length,
  action:'Check seasonal food shortage, plant growth and foraging access'});
 return {runs:runs.length,byMap,overall:{extinctions:extinct.length,meanSteps:avg('steps'),
  meanPeak:avg('peak'),meanDiscoveries:avg('knownSpecies'),
  meanInterventions:avg('actions')},issues,
  note:'Observational diagnostics, not proof of intervention causality. Step-limit trials are censored, not game-over.'};
}
export function parseAutoArgs(args){
 const opts={seed:1001,runs:10,steps:6000,interval:100,actionInterval:80,
  map:'random',founders:'random',policy:'random',out:'results/auto-play'};
 for(let i=0;i<args.length;i++){
  const k=args[i];
  if(k==='--help'||k==='-h')return {help:true};
  const alias={'--seed':'seed','--runs':'runs','--steps':'steps',
   '--interval':'interval','--action-interval':'actionInterval',
   '--map':'map','--founders':'founders','--policy':'policy','--out':'out'};
  if(!alias[k]||i+1===args.length)throw Error('Unknown/missing argument '+k);
  const key=alias[k],val=args[++i];
  opts[key]=['map','founders','policy','out'].includes(key)?val:Number(val);
 }
 for(const k of ['seed','runs','steps','interval','actionInterval'])
  if(!Number.isSafeInteger(opts[k])||opts[k]<1)throw Error(k+' must be positive integer');
 if(opts.runs>100000||opts.steps>10000000||opts.seed+opts.runs>2147483647)throw Error('Limits exceeded');
 if(opts.interval>opts.steps)throw Error('Sampling interval exceeds steps');
 if(!COLORS.includes(opts.map)&&opts.map!=='random')throw Error('Unknown map');
 if(!POLICIES.includes(opts.policy))throw Error('Unknown policy');
 if(opts.founders!=='random'&&(!['1','2','3'].includes(String(opts.founders))))throw Error('Founders 1..3 or random');
 return opts;
}
export async function main(args=process.argv.slice(2)){
 const options=parseAutoArgs(args);
 if(options.help){
  console.log('Edenomaly unattended auto-play. Example:');
  console.log('npm run auto-play -- --runs 100 --steps 12000 --seed 1001 --interval 100 --action-interval 80 --map random --founders random --policy random --out results/auto-play');
  console.log('--map random|balanced|arid|wetland|rocky|cold|wilderness; --policy random|none; --founders 1|2|3|random');
  console.log('Each run stops on true extinction or step limit (not automatically game over). Writes per-run timeline/intervention/species CSV, summary CSV/JSON, map rankings and diagnostics.');
  return [];
 }
 const out=resolve(options.out);await mkdir(out,{recursive:true});
 const {version}=JSON.parse(await readFile(new URL('./version.json',import.meta.url),'utf8'));
 const summaries=[],byMap={};
 for(let i=0;i<options.runs;i++){
  const seed=options.seed+i,run=i+1;
  const result=runAutoTrial({...options,seed,run,version});
  summaries.push(result.summary);
  const name='run-'+String(run).padStart(4,'0')+'-seed-'+seed;
  await writeFile(join(out,name+'-timeline.csv'),toCSV(result.timeline,timelineFields),'utf8');
  await writeFile(join(out,name+'-interventions.csv'),toCSV(result.interventions,actionFields),'utf8');
  await writeFile(join(out,name+'-species.csv'),
   speciesCSV(speciesReport(result.world,{run:seed,version})),'utf8');
  (byMap[result.summary.map]??=[]).push({run,seed,ranking:result.rankings});
  console.log(JSON.stringify(result.summary));
 }
 const diagnostics=analyzeAutoRuns(summaries);
 await writeFile(join(out,'summary.csv'),toCSV(summaries,fields),'utf8');
 await writeFile(join(out,'summary.json'),JSON.stringify({version,options,runs:summaries},null,2)+'\n','utf8');
 await writeFile(join(out,'diagnostics.json'),JSON.stringify(diagnostics,null,2)+'\n','utf8');
 await writeFile(join(out,'species-by-map.json'),JSON.stringify(byMap,null,2)+'\n','utf8');
 console.log('Completed '+summaries.length+' runs in '+out+'; issues: '+diagnostics.issues.map(i=>i.code).join(','));
 return summaries;
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url)))
 main().catch(e=>{console.error(e.stack??e);process.exitCode=1;});
