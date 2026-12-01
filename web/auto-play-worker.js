// Browser counterpart to npm run auto-play; runs completely off the UI thread.
import {runAutoTrial,analyzeAutoRuns,toCSV,fields,timelineFields,actionFields,achievementFields} from './auto-play-core.js?v=2026.12.03.1';
import {speciesReport,speciesCSV} from './species-statistics.js';
let cancelled=false,working=false;
self.onmessage=async event=>{
 if(event.data?.type==='cancel'){cancelled=true;return;}
 if(event.data?.type!=='start'||working)return;
 working=true;cancelled=false;
 const config=event.data.options??{};
 const summaries=[],byMap={};
 try{
  const runs=Math.min(100,Math.max(1,Math.floor(Number(config.runs)||3)));
  const steps=Math.min(200000,Math.max(50,Math.floor(Number(config.steps)||3000)));
  const interval=Math.min(steps,Math.max(20,Math.floor(Number(config.interval)||100)));
  for(let index=0;index<runs&&!cancelled;index++){
   const seed=Number(config.seed||1001)+index;
   const trial=runAutoTrial({run:index+1,seed,steps,interval,actionInterval:80,
    map:config.map??'random',founders:config.founders??'random',
    policy:config.policy??'random',version:config.version??'development'});
   const filename='run-'+String(index+1).padStart(4,'0')+'-seed-'+seed;
   summaries.push(trial.summary);
   (byMap[trial.summary.map]??=[]).push({run:index+1,seed,ranking:trial.rankings});
   self.postMessage({type:'trial',done:index+1,total:runs,summary:trial.summary,
    files:[
     [filename+'-timeline.csv',toCSV(trial.timeline,timelineFields)],
     [filename+'-interventions.csv',toCSV(trial.interventions,actionFields)],
     [filename+'-milestones.csv',toCSV(trial.achievements,achievementFields)],
     [filename+'-species.csv',speciesCSV(speciesReport(trial.world,{run:seed,version:config.version??'development'}))]
    ]});
   // Give the worker a message-processing opportunity between trials.
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  const diagnostics=analyzeAutoRuns(summaries);
  self.postMessage({type:'done',partial:cancelled,diagnostics,
   files:[
    ['summary.csv',toCSV(summaries,fields)],
    ['summary.json',JSON.stringify({version:config.version,config,runs:summaries},null,2)],
    ['diagnostics.json',JSON.stringify(diagnostics,null,2)],
    ['species-by-map.json',JSON.stringify(byMap,null,2)]
   ]});
 }catch(error){self.postMessage({type:'error',message:String(error?.stack??error)});}
 finally{working=false;}
};
