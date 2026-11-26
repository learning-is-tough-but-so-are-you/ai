import {cards} from './cards.js';

const coords = ['A1','A2','A3','B1','B2','B3','C1','C2','C3'];
const corners = [0,2,6,8];
const middle = [3,4,5];
const lines = [[0,1,2],middle,[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6],corners];
const playerName = ['琥珀方','碧青方'];
const actionNames = {unit:'部署', construct:'建造', spell:'施法', march:'行軍', order:'使用命令', burn:'棄牌'};
const row = n => Math.floor(n/3);
const col = n => n%3;
const adjacent = (a,b) => Math.abs(row(a)-row(b))+Math.abs(col(a)-col(b))===1;
const diagonal = (a,b) => Math.abs(row(a)-row(b))===1 && Math.abs(col(a)-col(b))===1;
const aligned = (a,b) => a!==b && (row(a)===row(b) || col(a)===col(b));
const clone = value => JSON.parse(JSON.stringify(value));
const freshSite = (card,builder=null) => ({card,builder,owner:null,used:false,jam:[false,false]});
const activeSites = g => g.board.flatMap((site,i)=>site?[i]:[]);
const at = (g,i,p,type) => g.pieces.filter(q=>q.at===i && q.p===p && cards[q.card].type===type);
const units = (g,p) => g.pieces.filter(q=>q.p===p && cards[q.card].type==='unit');
const structures = (g,p) => g.pieces.filter(q=>q.p===p && cards[q.card].type==='construct');
const siteName = (g,i) => coords[i]+' '+(cards[g.board[i]?.card]?.name ?? '');
const tokenName = (g,q) => cards[q.card].name+' · '+coords[q.at];
const log = (g,text,p=null) => {
  g.log.push({text,p,cycle:g.cycle,turn:g.turn});
  if(g.log.length>90)g.log.shift();
};
function shuffle(list) {
  const out=[...list];
  for(let i=out.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [out[i],out[j]]=[out[j],out[i]];
  }
  return out;
}
function validDeck(deck) {
  return deck.deck.length===20 && deck.deck.every(id=>cards[id] && cards[id].type!=='location' && deck.deck.filter(x=>x===id).length<=2)
    && deck.locations.length===6 && new Set(deck.locations).size===6 && deck.locations.every(id=>/^L\d\d$/.test(id) && cards[id]);
}
function newGame(mode,decks) {
  const builder=Math.random()<0.5?0:1;
  const g={mode,phase:'setup',cycle:1,turn:1,opener:1-builder,active:builder,nextId:1,board:Array(9).fill(null),pieces:[],
    players:decks.map(d=>{
      const sites=shuffle(d.locations);
      return {name:d.name,original:[...d.deck],deck:shuffle(d.deck),hand:[],discards:[],locations:sites.slice(0,4),
        reserve:sites.slice(4),cast:false};
    }),log:[],result:null,replacement:null};
  g.board[4]=freshSite('M01');
  return g;
}
function setupPlace(g,card,i) {
  const p=g.active;
  const hand=g.players[p].locations;
  if(g.phase!=='setup'||!coords[i]||g.board[i]||!hand.includes(card))return false;
  hand.splice(hand.indexOf(card),1);
  g.board[i]=freshSite(card,p);
  log(g,'設置 '+siteName(g,i),p);
  g.active=1-p;
  if(g.board.every(Boolean))draw(g);
  return true;
}
function draw(g) {
  g.phase='battle';
  g.active=g.opener;
  for(const p of g.players)p.hand=p.deck.splice(0,4);
  log(g,(g.cycle>3?'決戰':'第 '+g.cycle+' 輪')+' · 第 '+g.turn+' 大回合。'+playerName[g.active]+'先行。');
}
function guarded(g,q,owners=g.board.map(s=>s?.owner)) {
  if(cards[q.card].type!=='unit')return false;
  const allies=at(g,q.at,q.p,'unit');
  return (g.board[q.at].card==='L11' && owners[q.at]===q.p) ||
    allies.some(other=>other.id!==q.id && other.card==='D24') ||
    (allies.length===1 && at(g,q.at,q.p,'construct').some(x=>x.card==='D29'));
}
function unitPower(g,q) {
  const s=q.at,p=q.p;
  const allies=at(g,s,p,'unit');
  const building=at(g,s,p,'construct')[0]?.card;
  const neighbor=g.pieces.some(x=>x.p===p && cards[x.card].type==='unit' && adjacent(s,x.at));
  let amt=cards[q.card].power+q.mod+allies.filter(x=>x.id!==q.id && x.card==='D14').length;
  if(q.card==='D04' && corners.includes(s))amt++;
  if(q.card==='D07' && building)amt++;
  if(q.card==='D20' && neighbor)amt++;
  if(q.card==='D23' && allies.length===1)amt--;
  if(q.card==='D26' && g.players[p].cast)amt+=2;
  if(building==='D18' && g.pieces.some(x=>x.p===p && cards[x.card].type==='unit' && diagonal(s,x.at)))amt++;
  return Math.max(0,amt);
}
function total(g,i,p) {
  const here=at(g,i,p,'unit');
  const building=at(g,i,p,'construct')[0]?.card;
  const extra=building==='D06' && here.length?2:building==='D28'?Math.min(2,structures(g,p).filter(x=>adjacent(i,x.at)).length):0;
  return here.reduce((sum,q)=>sum+unitPower(g,q),extra);
}
function updateClaims(g,record=false) {
  for(const i of activeSites(g)){
    const a=total(g,i,0),b=total(g,i,1);
    if(a===b)continue;
    const owner=a>b?0:1;
    if(g.board[i].owner!==owner && record)log(g,'佔領 '+siteName(g,i)+'（'+a+' : '+b+'）',owner);
    g.board[i].owner=owner;
  }
}
function victory(g,p) {
  if(g.cycle>3){
    const held=middle.filter(i=>g.board[i]?.owner===p);
    return held.length>=2?held:null;
  }
  return lines.find(line=>line.every(i=>g.board[i]?.owner===p)) ?? null;
}
function eligibleReplacement(g) {
  return activeSites(g).filter(i=>i!==4 && g.board[i].owner===null && g.board[i].builder===g.active);
}
function nextReplacement(g) {
  if(g.replacement?.player===1-g.opener){resetCycle(g);return;}
  const p=g.replacement===null?g.opener:1-g.opener;
  g.phase='replace';
  g.active=p;
  const card=g.players[p].reserve.shift();
  g.replacement={player:p,card};
  if(!eligibleReplacement(g).length){
    log(g,'公開 '+cards[card].name+'。沒有可更換的地點。',p);
    nextReplacement(g);
  }
}
function replace(g,i) {
  if(g.phase!=='replace' || !eligibleReplacement(g).includes(i))return false;
  const {player,card}=g.replacement;
  const old=g.board[i].card;
  g.pieces=g.pieces.filter(q=>q.at!==i);
  g.board[i]=freshSite(card,player);
  log(g,coords[i]+' 的'+cards[old].name+'更換為'+cards[card].name,player);
  nextReplacement(g);
  return true;
}
function resetCycle(g) {
  if(g.cycle===3){
    for(const i of activeSites(g))if(!middle.includes(i))g.board[i]=null;
    g.pieces=g.pieces.filter(q=>middle.includes(q.at));
    log(g,'進入決戰，只保留 B1、B2、B3。');
  }
  for(const p of g.players){
    p.deck=shuffle([...p.deck,...p.discards]);
    p.discards=[];
  }
  g.cycle++;
  g.turn=1;
  g.replacement=null;
  draw(g);
}
function afterAction(g) {
  if(g.players.some(p=>p.hand.length)){
    g.active=1-g.active;
    return;
  }
  updateClaims(g,true);
  const a=victory(g,0),b=victory(g,1);
  if(Boolean(a)!==Boolean(b)){
    const winner=a?0:1;
    g.result={winner,sites:a??b};
    g.phase='end';
    log(g,playerName[winner]+'獲勝！',winner);
    return;
  }
  if(a&&b)log(g,'雙方同時達成勝利條件，繼續對戰。');
  for(const s of g.board.filter(Boolean)){s.used=false;s.jam=[false,false];}
  for(const q of g.pieces){q.mod=0;q.used=false;}
  for(const p of g.players)p.cast=false;
  g.opener=1-g.opener;
  if(g.turn<4){g.turn++;draw(g);return;}
  if(g.cycle<=2){nextReplacement(g);return;}
  resetCycle(g);
}
const canEnter = (g,q,i) => g.board[i] && q.at!==i &&
  at(g,i,q.p,cards[q.card].type).length < (cards[q.card].type==='unit'?2:1);
const movement = (g,people,destinations,rule=()=>true) => people.flatMap(q=>
  destinations.filter(i=>canEnter(g,q,i) && rule(q,i)).map(i=>[q,i]));
const shift = (g,q,i) => {g.pieces.find(x=>x.id===q.id).at=i;};
const remove = (g,q) => {g.pieces=g.pieces.filter(x=>x.id!==q.id);};
const boost = (g,q,n) => {g.pieces.find(x=>x.id===q.id).mod+=n;};
const siteOpt = (g,i,act) => ({kind:'site',id:i,label:siteName(g,i),act});
const pieceOpt = (g,q,act) => ({kind:'piece',id:q.id,label:tokenName(g,q),act});
function choice(g,prompt,options,skip) {
  if(!options.length)return skip?skip(g):null;
  if(skip)options=[...options,{kind:'skip',id:'skip',label:'略過此效果',act:skip}];
  return {g,prompt,options};
}
function selectSites(g,prompt,sites,act,skip) {
  return choice(g,prompt,sites.map(i=>siteOpt(g,i,x=>act(x,i))),skip);
}
function selectPieces(g,prompt,people,act,skip) {
  return choice(g,prompt,people.map(q=>pieceOpt(g,q,x=>act(x,q))),skip);
}
function moveOptions(g,prompt,moves,next,skip=null,known=false) {
  if(!moves.length)return skip?skip(g):null;
  const people=[...new Map(moves.map(([q])=>[q.id,q])).values()];
  const chooseDestination=(x,q)=>selectSites(x,'選擇移動目的地',moves.filter(([a])=>a.id===q.id).map(([,i])=>i),
    (y,i)=>{shift(y,q,i);return next(y,q,i);},known?skip:null);
  return known?chooseDestination(g,people[0]):selectPieces(g,prompt,people,chooseDestination,skip);
}
function swapOptions(g,pairs,done) {
  const people=[...new Map(pairs.map(([q])=>[q.id,q])).values()];
  return selectPieces(g,'選擇第一個互換單位',people,(x,q)=>
    selectPieces(x,'選擇第二個互換單位',pairs.filter(([a])=>a.id===q.id).map(([,b])=>b),(y,b)=>{
      shift(y,q,b.at);
      shift(y,b,q.at);
      return done(y);
    }));
}
function orders(g,p) {
  return activeSites(g).flatMap(i=>{
    const site=g.board[i];
    return [
      ...(site.owner===p && !site.used && !site.jam.some(Boolean) && cards[site.card].timing==='佔領者命令'
        ?[{kind:'site',id:i,at:i,card:site.card}]:[]),
      ...at(g,i,p,'construct').filter(q=>!q.used && !site.jam[1-p] && cards[q.card].timing==='命令')
        .map(q=>({kind:'piece',id:q.id,at:i,card:q.card})),
    ];
  });
}
function deployEffect(g,q,ctx,done) {
  const{p,enemy,sites,owners}=ctx;
  const i=q.at;
  const here=at(g,i,enemy,'unit');
  const ours=units(g,p);
  if(g.board[i].card==='L05')boost(g,q,1);
  switch(q.card){
    case 'D03':
      return selectPieces(g,'你可以移除這裡的敵方構造物',at(g,i,enemy,'construct'),(x,e)=>{remove(x,e);return done(x);},done);
    case 'D09':
      return moveOptions(g,'你可以移入一個相鄰的己方構造物',
        movement(g,structures(g,p),[i],a=>adjacent(a.at,i)),done,done);
    case 'D11':
      return moveOptions(g,'你可以移入一個相鄰的己方單位',
        movement(g,ours,[i],a=>adjacent(a.at,i)),done,done);
    case 'D19':
      return moveOptions(g,'你可以移動另一個印刷戰力為 1 的己方單位',
        movement(g,ours.filter(a=>a.id!==q.id && cards[a.card].power===1),sites,(a,b)=>adjacent(a.at,b)),done,done);
    case 'D21':
      return moveOptions(g,'部署後移動',movement(g,[q],sites,(a,b)=>adjacent(a.at,b)),done,done,true);
    case 'D27':
      return moveOptions(g,'你可以推開這裡印刷戰力為 1 的敵方單位',
        movement(g,here.filter(a=>cards[a.card].power===1 && !guarded(g,a,owners)),sites,(a,b)=>adjacent(i,b)),done,done);
    default:return done(g);
  }
}
function afterCast(g,p,done) {
  g.players[p].cast=true;
  function triggers(x,pending){
    const moves=movement(x,units(x,p).filter(q=>pending.includes(q.id)),activeSites(x),(q,i)=>adjacent(q.at,i));
    const people=[...new Map(moves.map(([q])=>[q.id,q])).values()];
    if(!people.length)return done(x);
    const resolve=(y,q)=>{
      const remaining=pending.filter(id=>id!==q.id);
      const next=z=>triggers(z,remaining);
      return moveOptions(y,'你可以移動織法師',moves.filter(([a])=>a.id===q.id),next,next,true);
    };
    return people.length===1?resolve(x,people[0]):selectPieces(x,'選擇下一個要結算的織法師',people,resolve,done);
  }
  return triggers(g,units(g,p).filter(q=>q.card==='D25').map(q=>q.id));
}
function castEffect(g,card,ctx,done) {
  const{p,enemy,sites,owners}=ctx;
  const ours=units(g,p),theirs=units(g,enemy).filter(q=>!guarded(g,q,owners));
  const build=structures(g,p);
  const edge=(q,i)=>adjacent(q.at,i);
  const next=x=>afterCast(x,p,done);
  switch(card){
    case 'D02':
      return moveOptions(g,'選擇在己方構造物地點的敵方單位',movement(g,theirs.filter(q=>build.some(b=>b.at===q.at)),sites,edge),next);
    case 'D05':
      return swapOptions(g,ours.flatMap(q=>ours.filter(a=>aligned(q.at,a.at)).map(a=>[q,a])),next);
    case 'D12':
      return moveOptions(g,'選擇要吊運的己方構造物',movement(g,build,sites),(x,q,i)=>
        moveOptions(x,'你可以帶走原地的一個己方單位',movement(x,at(x,q.at,p,'unit'),[i]),next,next));
    case 'D16':
      return moveOptions(g,'選擇要先移動的己方單位',movement(g,ours,sites,edge),(x,q)=>
        moveOptions(x,'你可以派另一個單位補上空位',movement(x,units(x,p).filter(a=>a.id!==q.id),[q.at],edge),next,next));
    case 'D32':
      return selectPieces(g,'選擇要削弱的敵方單位',theirs,(x,q)=>{boost(x,q,-2);return next(x);});
    case 'D33':
      return moveOptions(g,'選擇要摺躍的己方單位',movement(g,ours,sites.filter(i=>!at(g,i,p,'unit').length)),next);
    case 'D34':
      return selectPieces(g,'選擇第一個獲得戰力的單位',ours,(x,q)=>{
        boost(x,q,1);
        return selectPieces(x,'你可以強化另一處地點的單位',ours.filter(a=>a.at!==q.at),(y,a)=>{boost(y,a,1);return next(y);},next);
      });
    case 'D35':
      return selectSites(g,'選擇要干擾命令的地點',sites,(x,i)=>{x.board[i].jam[p]=true;return next(x);});
    case 'D36':
      return selectPieces(g,'選擇有己方單位駐守處的敵方構造物',structures(g,enemy).filter(q=>ours.some(a=>a.at===q.at)),(x,q)=>{
        remove(x,q);
        return moveOptions(x,'你可以移走這裡的一個己方單位',movement(x,at(x,q.at,p,'unit'),sites,edge),next,next);
      });
    default:return null;
  }
}
function orderEffect(g,source,ctx,done) {
  const{p,enemy,sites,owners}=ctx;
  const i=source.at;
  const ours=units(g,p),here=at(g,i,p,'unit');
  const around=sites.filter(s=>adjacent(s,i));
  const next=x=>{
    if(source.kind==='site')x.board[i].used=true;
    else x.pieces.find(q=>q.id===source.id).used=true;
    return done(x);
  };
  const move=(prompt,people,endings,rule)=>moveOptions(g,prompt,movement(g,people,endings,rule),next);
  switch(source.card){
    case 'M01':
      return move('選擇由子午石出入的己方單位',ours,sites,(q,s)=>(q.at===i && around.includes(s)) || (s===i && around.includes(q.at)));
    case 'L01':
      return move('選擇要移往另一角落的單位',here,sites.filter(s=>corners.includes(s)));
    case 'L02':
      return move('選擇從相鄰地點拉入的敵方單位',units(g,enemy).filter(q=>around.includes(q.at) && !guarded(g,q,owners)),[i]);
    case 'L03':
    case 'D08':
      return move('選擇在命令來源周圍移動的己方單位',ours.filter(q=>around.includes(q.at)),around);
    case 'L07':
      return swapOptions(g,here.flatMap(q=>ours.filter(a=>a.at!==q.at).map(a=>[q,a])),next);
    case 'L08':
      return move('選擇要搬走的己方構造物',at(g,i,p,'construct'),sites.filter(s=>ours.some(q=>q.at===s)));
    case 'L09':
      return selectPieces(g,'選擇要移除的相鄰敵方構造物',structures(g,enemy).filter(q=>around.includes(q.at)),(x,q)=>{remove(x,q);return next(x);});
    case 'L12':
    case 'D31':{
      if(source.card==='L12' && !g.players[p].cast)return null;
      const targets=source.card==='D31'?here:ours.filter(q=>q.at===i || around.includes(q.at));
      return selectPieces(g,'選擇要強化的己方單位',targets,(x,q)=>{boost(x,q,2);return next(x);});
    }
    case 'D01':
      return move('選擇同一行或同一列的己方單位',ours.filter(q=>aligned(q.at,i)),[i]);
    case 'D30':
      return moveOptions(g,'選擇要移走的印刷戰力 1 單位',movement(g,here.filter(q=>cards[q.card].power===1),sites),(x,q)=>
        moveOptions(x,'你可以派相鄰的印刷戰力 1 單位補位',
          movement(x,units(x,p).filter(a=>a.id!==q.id && cards[a.card].power===1 && around.includes(a.at)),[i]),next,next));
    default:return null;
  }
}
function planAction(original,handIndex,mode) {
  if(original.phase!=='battle')return null;
  const p=original.active,enemy=1-p;
  const id=original.players[p].hand[handIndex],card=cards[id];
  if(!card)return null;
  const g=clone(original),sites=activeSites(g),owners=g.board.map(s=>s?.owner);
  const ctx={p,enemy,sites,owners};
  const actionLog=x=>{
    const moves=x.pieces.flatMap(q=>{
      const old=original.pieces.find(a=>a.id===q.id);
      if(!old)return [cards[q.card].name+'於 '+coords[q.at]+' 上場'];
      return old.at===q.at?[]:[cards[q.card].name+' '+coords[old.at]+' → '+coords[q.at]];
    });
    for(const q of original.pieces)if(!x.pieces.some(a=>a.id===q.id))moves.push(cards[q.card].name+'離開 '+coords[q.at]);
    return moves.length?' · '+moves.join('、'):'';
  };
  const complete=(x,name)=>({g:x,done:true,text:name+actionLog(x),commit:()=>{
    const y=clone(x);
    const player=y.players[p];
    player.hand.splice(handIndex,1);
    player.discards.push(id);
    log(y,name+actionLog(y),p);
    afterAction(y);
    return y;
  }});
  const finish=x=>complete(x,actionNames[mode]+'｜'+card.name);
  if(mode==='burn')return finish(g);
  if(mode==='march'){
    const ours=units(g,p).filter(q=>!['D17','D22'].includes(q.card));
    const moves=movement(g,ours,sites,(q,i)=>adjacent(q.at,i) ||
      (q.card==='D10' && diagonal(q.at,i)) ||
      (q.card==='D13' && aligned(q.at,i) && Math.abs(q.at-i)===((row(q.at)===row(i))?2:6)));
    return moveOptions(g,'選擇要行軍的己方單位',moves,(x,q,i)=>{
      if(x.board[i].card==='L10' && cards[q.card].power===1)boost(x,q,1);
      if(q.card==='D15')return moveOptions(x,'你可以搬運行軍起點的己方構造物',
        movement(x,at(x,q.at,p,'construct'),[i]),finish,finish);
      return finish(x);
    });
  }
  if(mode==='order'){
    const options=orders(g,p).flatMap(src=>{
      const done=x=>complete(x,'命令｜'+cards[src.card].name+'（棄 '+card.name+'）');
      if(!orderEffect(g,src,ctx,done))return [];
      return [{kind:src.kind,id:src.id,label:cards[src.card].name+' · '+coords[src.at],act:x=>orderEffect(x,src,ctx,done)}];
    });
    return choice(g,'選擇可使用的命令來源',options);
  }
  if(mode!==card.type)return null;
  if(mode==='spell')return castEffect(g,id,ctx,finish);
  const limit=g.players[p].original.filter(a=>a===id).length;
  if(g.pieces.filter(q=>q.p===p && q.card===id).length>=limit)return null;
  const beacon=sites.some(i=>g.board[i].card==='L04' && owners[i]===p);
  const places=sites.filter(i=>{
    if(mode==='unit')return (i!==4 || beacon) && (id!=='D22'||owners[i]===p) && at(g,i,p,'unit').length<2;
    return !at(g,i,p,'construct').length && (at(g,i,p,'unit').length ||
      sites.some(j=>g.board[j].card==='L06' && owners[j]===p && adjacent(i,j)));
  });
  return selectSites(g,mode==='unit'?'選擇部署地點':'選擇建造地點',places,(x,i)=>{
    const q={id:x.nextId++,card:id,p,at:i,mod:0,used:false};
    x.pieces.push(q);
    return mode==='unit'?deployEffect(x,q,ctx,finish):finish(x);
  });
}
function chooseOption(step,option) {
  return option.act(clone(step.g));
}

export {coords, corners, lines, playerName, actionNames, clone, validDeck, newGame, setupPlace, guarded, unitPower, total, activeSites, units, structures, victory, updateClaims, eligibleReplacement, replace, planAction, chooseOption};
