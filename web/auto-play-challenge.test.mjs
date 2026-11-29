import test from 'node:test';
import assert from 'node:assert/strict';
import {Ecosystem,MAP_PROFILES} from './simulation.js';
import {GameSession,GAME_PHASES} from './game-mode.js';
import {chooseChallengeSites,rankChallengeSpecies} from './map-challenge.js';
import {runAutoTrial,analyzeAutoRuns,toCSV} from './auto-play-core.js';

test('five map profiles have distinct climate and habitat patterns',()=>{
 const counts=[];
 for(const name of Object.keys(MAP_PROFILES)){
  const world=new Ecosystem(2026113001);
  world.mapProfile=name;world.reset();
  counts.push({name,grass:world.tiles.filter(t=>t===0).length,
   rocky:world.tiles.filter(t=>t===3).length,
   rainfall:world.rainfall,temperature:world.baseTemperature});
 }
 assert.equal(new Set(counts.map(r=>r.rainfall)).size,5);
 assert.ok(counts.find(r=>r.name==='arid').grass<counts.find(r=>r.name==='cold').grass);
 assert.ok(counts.find(r=>r.name==='rocky').rocky>counts.find(r=>r.name==='balanced').rocky);
 assert.ok(counts.find(r=>r.name==='wetland').grass!==counts.find(r=>r.name==='balanced').grass);
});

test('three founder lineages start at distinct niches and phase opens on progress',()=>{
 const w=new Ecosystem(2026113002);
 w.mapProfile='wetland';w.reset();
 const sites=chooseChallengeSites(w,3);
 assert.equal(sites.length,3);
 assert.equal(new Set(sites.map(s=>s.x+','+s.y)).size,3);
 const s=new GameSession(w);
 assert.ok(s.start(sites[0].x,sites[0].y,{founderCount:3,
  founderSites:sites,exploration:true}));
 assert.ok(s.founderCount>=2 && s.founderCount<=3);
 assert.equal(w.units.length,s.founderCount*8);
 assert.equal(w.founderSpeciesCount,w.species.size);
 assert.equal(s.exploration,true);
 assert.equal(s.phase,0);
 assert.equal(GAME_PHASES.length,4);
 const rank=rankChallengeSpecies(w,5);
 assert.ok(rank.length>=2&&rank.length<=3);
 assert.ok(rank.every(r=>Number.isFinite(r.score)&&Number.isFinite(r.fitness)));
 // Confirm a genuine second generation triggers phase advancement after
 // a full first seasonal interval, without rewarding merely elapsed time.
 w.tick=600;w.units[0].generation=2;
 s.updatePhase();
 assert.equal(s.phase,1);
 assert.ok(s.milestones.has('phase:expansion'));
});

test('automated random player charges points, records decisions and ends safely',()=>{
 const a=runAutoTrial({seed:20261130,map:'balanced',founders:3,policy:'random',
  run:1,steps:160,interval:40,actionInterval:40});
 assert.equal(a.summary.steps,160);
 assert.equal(a.summary.founders,3);
 assert.ok(a.summary.actions>0);
 assert.equal(a.summary.actions,a.interventions.length);
 assert.equal(a.summary.pointsSpent,a.interventions.reduce((n,r)=>n+r.cost,0));
 assert.equal(a.timeline.at(-1).step,160);
 assert.ok(a.rankings.length>0);
 assert.match(toCSV(a.interventions,['kind','cost','step']),/kind,cost,step/);
 const b=runAutoTrial({seed:20261130,map:'balanced',founders:3,policy:'random',
  run:1,steps:160,interval:40,actionInterval:40});
 assert.deepEqual(a.interventions,b.interventions,'same seed gives same paid decisions');
 assert.equal(a.summary.population,b.summary.population);
 assert.equal(a.summary.knownSpecies,b.summary.knownSpecies);
 const report=analyzeAutoRuns([a.summary,b.summary]);
 assert.equal(report.runs,2);
 assert.equal(report.byMap.balanced.runs,2);
});

test('wilderness stays sparse without deliberate interventions',()=>{
 const w=new Ecosystem(2026113003);w.wildernessMode=true;w.reset();w.headless=true;
 assert.equal(w.tiles.filter(t=>t===0).length,3);
 for(let i=0;i<300;i++)w.step();
 assert.ok(w.tiles.filter(t=>t===0).length<25,
  'natural airborne seed rain should not automatically terraform the barren world');
});
