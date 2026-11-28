import {cards} from './cards.js';
import {coords, corners, objectives, activeSites, claimResult, total, units, structures, guarded, planAction, chooseOption} from './engine.js';

function mapPlacement(g, p) {
  const empty=coords.flatMap((_,i)=>g.board[i]?[]:[i]);
  let best;
  for(const id of g.players[p].locations)for(const i of empty){
    const score=(id==='L04'?1:0)+(id==='L11'?0.5:0)+(id==='L01'&&corners.includes(i)?1.2:0)+Math.random();
    if(!best||score>best.score)best={id,i,score};
  }
  return best;
}

function evaluate(g, p, finalAction) {
  const enemy=1-p, owners=[];
  let score=0;
  for(const i of activeSites(g)){
    const own=total(g,i,p), opposing=total(g,i,enemy);
    const owner=claimResult(g,i,p===0?own:opposing,p===0?opposing:own);
    owners[i]=owner;
    const weight=2.9+(i===4?0.7:0)+(g.board[i].card==='L04'?0.5:0);
    if(owner===p)score+=weight;
    if(owner===enemy)score-=weight;
    score+=0.10*(own-opposing);
  }
  const patterns=objectives(g);
  const wins=player=>patterns.some(pattern=>pattern.every(i=>owners[i]===player));
  if(finalAction && wins(p)!==wins(enemy))return wins(p)?100000:-100000;
  for(const objective of patterns){
    const ours=objective.filter(i=>owners[i]===p).length;
    const theirs=objective.filter(i=>owners[i]===enemy).length;
    if(!theirs)score+=ours===objective.length?5.8:ours*ours*0.39;
    if(!ours)score-=theirs===objective.length?6.1:theirs*theirs*0.45;
  }
  const valueOfUnits=player=>units(g,player).reduce((sum,q)=>sum+0.22+(guarded(g,q)?0.16:0),0);
  score+=valueOfUnits(p)-valueOfUnits(enemy);
  score+=0.35*(structures(g,p).length-structures(g,enemy).length);
  return score;
}

function resolutions(root,visit){
  let inspected=0;
  function walk(step){
    if(!step || inspected>=85)return;
    if(step.done){
      inspected++;
      visit(step);
      return;
    }
    if(step.defense){
      // Consider every defense site for each underlying seventh-action plan.
      inspected++;
      for(const option of step.options)visit(chooseOption(step,option));
      return;
    }
    for(const option of step.options)walk(chooseOption(step,option));
  }
  walk(root);
}

function bestCardAction(g){
  const p=g.active, hand=g.players[p].hand;
  const finalAction=hand.length===1 && g.players[1-p].hand.length===0;
  let best=null;
  function examine(mode,i,adjustment=0){
    resolutions(planAction(g,i,mode),step=>{
      const score=evaluate(step.g,p,finalAction)+adjustment+Math.random()*0.04;
      if(!best || score>best.score)best={step,score};
    });
  }
  const unique=hand.map((id,i)=>({id,i})).filter(({id,i})=>hand.indexOf(id)===i);
  for(const {id,i} of unique)examine(cards[id].type,i);
  // March and Burn have identical results for all payment cards. Keep a playable unit if possible.
  const payment=unique.find(({id})=>cards[id].type!=='unit') ?? unique[0];
  for(const mode of ['march','order','burn'])examine(mode,payment.i,-0.37);
  return best;
}

function botAction(g) {
  return bestCardAction(g).step.commit();
}

export {mapPlacement, botAction};
