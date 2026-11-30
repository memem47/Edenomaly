#!/usr/bin/env node
// Reproducible unattended game sessions: random maps, founders and paid
// interventions; repeats until extinction or an explicit safety step limit.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {speciesReport,speciesCSV} from './species-statistics.js';

import {COLORS,POLICIES,fields,timelineFields,actionFields,achievementFields,toCSV,runAutoTrial,analyzeAutoRuns} from './auto-play-core.js';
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
  console.log('--map random|balanced|arid|wetland|rocky|cold|wilderness; --policy random|adaptive|none; --founders 1|2|3|random');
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
  await writeFile(join(out,name+'-milestones.csv'),toCSV(result.achievements,achievementFields),'utf8');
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
