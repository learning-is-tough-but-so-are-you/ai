import {cards} from './cards.js';
import {coords, corners, lines, activeSites, updateClaims, victory, total, units, structures, clone, planAction, chooseOption} from './engine.js';

function mapPlacement(g, p) {
  const empty=coords.flatMap((_,i)=>g.board[i]?[]:[i]);
  let best;
  for(const id of g.players[p].locations)for(const i of empty){
    const score=(id==='L04'?1:0)+(id==='L11'?0.7:0)+(id==='L01'&&corners.includes(i)?1.2:0)+Math.random();
    if(!best||score>best.score)best={id,i,score};
  }
  return best;
}
function evaluate(g, p, finalAction) {
  const e=1-p;
  updateClaims(g);
  if(finalAction){
    const won=Boolean(victory(g,p)), lost=Boolean(victory(g,e));
    if(won!==lost)return won?100000:-100000;
  }
  let score=0;
  for(const i of activeSites(g)){
    const s=g.board[i];
    const own=total(g,i,p), they=total(g,i,e);
    if(s.owner===p)score+=2.9+(i===4?0.7:0);
    if(s.owner===e)score-=3.1+(i===4?0.7:0);
    score+=0.16*(own-they);
    if(s.owner===p && s.card==='L04')score+=0.55;
    if(s.owner===e && s.card==='L04')score-=0.55;
  }
  const objectives=g.cycle>3?[[3,4],[4,5],[3,5]]:lines;
  for(const objective of objectives){
    const ours=objective.filter(i=>g.board[i].owner===p).length;
    const theirs=objective.filter(i=>g.board[i].owner===e).length;
    if(!theirs)score+=ours===objective.length?5.8:ours*ours*0.39;
    if(!ours)score-=theirs===objective.length?6.1:theirs*theirs*0.45;
  }
  score+=0.12*(units(g,p).length-units(g,e).length);
  score+=0.15*(structures(g,p).length-structures(g,e).length);
  return score;
}
function botAction(g) {
  const p=g.active;
  const hand=g.players[p].hand;
  const finalAction=g.players.every((player,i)=>player.hand.length===(i===p?1:0));
  let best=null,bestScore=-Infinity;
  function examine(root,mode,id){
    let inspected=0;
    function visit(step){
      if(!step||inspected>=100)return;
      if(!step.done){
        for(const option of step.options)visit(chooseOption(step,option));
        return;
      }
      inspected++;
      const savedUse=(mode==='march'||mode==='order'||mode==='burn') && cards[id].type==='unit'?-0.37:0;
      const score=evaluate(clone(step.g),p,finalAction)+savedUse+Math.random()*0.09;
      if(score>bestScore){best=step;bestScore=score;}
    }
    visit(root);
  }
  const unique=hand.map((id,i)=>({id,i})).filter(({id,i})=>hand.indexOf(id)===i);
  for(const {id,i} of unique)examine(planAction(g,i,cards[id].type),cards[id].type,id);
  const payment=unique.find(({id})=>cards[id].type!=='unit') ?? unique[0];
  for(const mode of ['march','order','burn'])examine(planAction(g,payment.i,mode),mode,payment.id);
  return best.commit();
}

export {mapPlacement, botAction};
