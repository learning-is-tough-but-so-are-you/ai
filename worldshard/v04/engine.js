import {cards} from './cards.js';

const coords = ['A1','A2','A3','B1','B2','B3','C1','C2','C3'];
const corners = [0,2,6,8];
const middle = [3,4,5];
const lines = [[0,1,2],middle,[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6],corners];
const showdownLines = [[3,4],[4,5],[3,5]];
const playerName = ['琥珀方','碧青方'];
const actionNames = {unit:'部署', construct:'建造', spell:'施法', march:'行軍', order:'使用命令', burn:'棄牌'};
const fieldDefenseBonus = 3;
const row = n => Math.floor(n/3);
const col = n => n%3;
const adjacent = (a,b) => Math.abs(row(a)-row(b))+Math.abs(col(a)-col(b))===1;
const diagonal = (a,b) => Math.abs(row(a)-row(b))===1 && Math.abs(col(a)-col(b))===1;
const aligned = (a,b) => a!==b && (row(a)===row(b) || col(a)===col(b));
const twoSpaces = (a,b) => aligned(a,b) && Math.abs(row(a)-row(b))+Math.abs(col(a)-col(b))===2;
const clone = value => JSON.parse(JSON.stringify(value));
const freshSite = (card,builder=null) => ({card,builder,owner:null,used:false,jam:[false,false]});
const activeSites = g => g.board.flatMap((site,i)=>site?[i]:[]);
const at = (g,i,p,type) => g.pieces.filter(q=>q.at===i && q.p===p && cards[q.card].type===type);
const units = (g,p) => g.pieces.filter(q=>q.p===p && cards[q.card].type==='unit');
const structures = (g,p) => g.pieces.filter(q=>q.p===p && cards[q.card].type==='construct');
const printed = q => cards[q.card].power;
const light = q => printed(q)===2;
const standard = q => printed(q)<=4;
const supportedConstructs = new Set(['D01','D06','D08','D18','D29','D30','D31','D41','D45','D48']);
const removableConstruct = (g,q) => q.card!=='D48' || !at(g,q.at,q.p,'unit').length;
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
function validDraft(draft) {
  return Array.isArray(draft?.deck) && draft.deck.length<=20 &&
    draft.deck.every(id=>/^D\d\d$/.test(id) && cards[id] && draft.deck.filter(x=>x===id).length<=2) &&
    Array.isArray(draft.locations) && draft.locations.length<=6 &&
    new Set(draft.locations).size===draft.locations.length &&
    draft.locations.every(id=>/^L\d\d$/.test(id) && cards[id]);
}
function validDeck(deck) {
  return validDraft(deck) && deck.deck.length===20 && deck.locations.length===6;
}
function deckCode(draft) {
  return 'WS04:'+draft.deck.join(',')+'/'+draft.locations.join(',');
}
function readDeckCode(code) {
  const match=code.toUpperCase().replace(/\s/g,'').match(/^WS04:([^/]*)\/([^/]*)$/);
  if(!match)return null;
  const draft={name:'自訂牌組',deck:match[1]?match[1].split(','):[],locations:match[2]?match[2].split(','):[]};
  return validDraft(draft)?draft:null;
}
function newGame(mode,decks) {
  const builder=Math.random()<0.5?0:1;
  const g={mode,phase:'setup',cycle:1,turn:1,opener:1-builder,active:builder,nextId:1,board:Array(9).fill(null),pieces:[],
    players:decks.map(d=>{
      const sites=shuffle(d.locations);
      return {name:d.name,original:[...d.deck],deck:shuffle(d.deck),hand:[],discards:[],locations:sites.slice(0,4),
        reserve:sites.slice(4),cast:false};
    }),log:[],result:null,replacement:null,fieldDefense:null};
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
  if(cards[q.card].type!=='unit' || q.exposed)return false;
  const allies=at(g,q.at,q.p,'unit');
  return q.guard ||
    (g.board[q.at].card==='L11' && owners[q.at]===q.p && allies.length===1 && standard(q)) ||
    (standard(q) && q.card!=='D24' && allies.some(other=>other.card==='D24')) ||
    (allies.length===1 && at(g,q.at,q.p,'construct').some(x=>x.card==='D29'));
}
function unitPower(g,q) {
  const s=q.at,p=q.p;
  const allies=at(g,s,p,'unit');
  const building=at(g,s,p,'construct')[0]?.card;
  const neighbor=g.pieces.some(x=>x.p===p && cards[x.card].type==='unit' && adjacent(s,x.at));
  let amt=printed(q)+q.mod+2*allies.filter(x=>x.id!==q.id && x.card==='D14').length;
  if(q.card==='D04' && corners.includes(s))amt++;
  if(q.card==='D07' && building)amt+=2;
  if(q.card==='D20' && neighbor)amt+=2;
  if(q.card==='D13' && allies.length===1)amt+=2;
  if(q.card==='D21' && s===4)amt+=2;
  if(q.card==='D23' && allies.some(x=>printed(x)<=3))amt+=2;
  if(q.card==='D26' && g.players[p].cast)amt+=(building || at(g,s,1-p,'unit').length)?4:2;
  if(light(q)){
    if(g.board[s].card==='L10')amt+=2;
    if(allies.length===1 && structures(g,p).some(x=>x.card==='D41' && adjacent(s,x.at)))amt+=2;
  }
  return Math.max(0,amt);
}
function constructPower(g,i,p) {
  const building=at(g,i,p,'construct')[0]?.card;
  const here=at(g,i,p,'unit');
  if(building==='D38')return 2;
  if(building==='D28')return Math.min(4,2*structures(g,p).filter(q=>adjacent(i,q.at)).length);
  if(!supportedConstructs.has(building) || !here.length)return 0;
  if(building==='D45' || building==='D48')return 1;
  if(building==='D06' && here.length===1)return 3;
  if(building==='D18' && units(g,p).some(q=>diagonal(i,q.at)))return 3;
  return 2;
}
function total(g,i,p) {
  const site=g.board[i];
  const here=at(g,i,p,'unit');
  const building=at(g,i,p,'construct')[0];
  let power=here.reduce((sum,q)=>sum+unitPower(g,q),constructPower(g,i,p));
  if(site.owner===p && site.card==='L08' && building){
    power+=structures(g,p).some(q=>adjacent(i,q.at))?2:1;
  }
  if(site.owner===p && site.card==='L12' && g.players[p].cast && here.length)power+=2;
  if(g.fieldDefense===i && p===g.opener && here.length)power+=fieldDefenseBonus;
  if(site.jam[1-p] && building)power-=2;
  return Math.max(0,power);
}
const powerLeader = (a,b) => a===b ? null : a>b ? 0 : 1;
const objectives = g => g.cycle>3?showdownLines:lines;
function claimResult(g,i,a=total(g,i,0),b=total(g,i,1)) {
  return powerLeader(a,b) ?? g.board[i].owner;
}
function updateClaims(g) {
  for(const i of activeSites(g)){
    const a=total(g,i,0),b=total(g,i,1);
    const owner=claimResult(g,i,a,b);
    if(g.board[i].owner!==owner)log(g,'佔領 '+siteName(g,i)+'（'+a+' : '+b+'）',owner);
    g.board[i].owner=owner;
  }
}
function victory(g,p) {
  return objectives(g).find(line=>line.every(i=>g.board[i]?.owner===p)) ?? null;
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
  const remaining=g.players.reduce((sum,p)=>sum+p.hand.length,0);
  if(remaining){
    g.active=1-g.active;
    return;
  }
  updateClaims(g);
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
  for(const q of g.pieces){q.mod=0;q.guard=false;q.exposed=false;q.pinned=false;q.used=false;}
  for(const p of g.players)p.cast=false;
  g.fieldDefense=null;
  g.opener=1-g.opener;
  if(g.turn<4){g.turn++;draw(g);return;}
  if(g.cycle<=2){nextReplacement(g);return;}
  resetCycle(g);
}
const canBeReplaced = (g,unit) => unit.p===g.active || !guarded(g,unit);
function canEnter(g,q,i,replaceAtCapacity=false) {
  if(!g.board[i] || q.at===i)return false;
  const type=cards[q.card].type;
  const occupants=at(g,i,q.p,type);
  if(type==='construct')return occupants.length===0;
  return occupants.length<2 || (replaceAtCapacity && occupants.some(unit=>canBeReplaced(g,unit)));
}
const movement = (g,people,destinations,rule=()=>true,replaceAtCapacity=false) => people.flatMap(q=>
  destinations.filter(i=>rule(q,i) && canEnter(g,q,i,replaceAtCapacity)).map(i=>[q,i]));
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
function replaceOccupant(g,i,owner,enter) {
  const occupants=at(g,i,owner,'unit');
  if(occupants.length<2)return enter(g);
  const side=owner===g.active?'己方':'敵方';
  return selectPieces(g,'目的地已有兩個'+side+'單位。選一個換下',
    occupants.filter(unit=>canBeReplaced(g,unit)),(x,unit)=>{
      remove(x,unit);
      return enter(x);
    });
}
function moveOptions(g,prompt,moves,next,skip=null,known=false) {
  if(!moves.length)return skip?skip(g):null;
  const people=[...new Map(moves.map(([q])=>[q.id,q])).values()];
  const arrive=(x,q,i)=>{
    const enter=y=>{shift(y,q,i);return next(y,q,i);};
    return cards[q.card].type==='unit'?replaceOccupant(x,i,q.p,enter):enter(x);
  };
  const chooseDestination=(x,q)=>selectSites(x,'選擇移動目的地',moves.filter(([a])=>a.id===q.id).map(([,i])=>i),
    (y,i)=>arrive(y,q,i),known?skip:null);
  return known?chooseDestination(g,people[0]):selectPieces(g,prompt,people,chooseDestination,skip);
}
const effectMovement = (g,people,destinations,rule) => movement(g,people,destinations,rule,true);
function swapOptions(g,pairs,done) {
  const people=[...new Map(pairs.map(([q])=>[q.id,q])).values()];
  return selectPieces(g,'選擇第一個互換單位',people,(x,q)=>
    selectPieces(x,'選擇第二個互換單位',pairs.filter(([a])=>a.id===q.id).map(([,b])=>b),(y,b)=>{
      shift(y,q,b.at);
      shift(y,b,q.at);
      return done(y,q,b);
    }));
}
function orders(g,p) {
  return activeSites(g).flatMap(i=>{
    const site=g.board[i];
    if(site.jam[1-p])return [];
    return [
      ...(site.owner===p && !site.used && cards[site.card].timing==='佔領者命令'
        ?[{kind:'site',id:i,at:i,card:site.card}]:[]),
      ...at(g,i,p,'construct').filter(q=>!q.used && cards[q.card].timing.startsWith('命令'))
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
      return selectPieces(g,'你可以移除這裡的敵方構造物',at(g,i,enemy,'construct').filter(a=>removableConstruct(g,a)),(x,e)=>{
        remove(x,e);boost(x,q,1);return done(x);
      },done);
    case 'D09':
      return moveOptions(g,'你可以移入一個相鄰的己方構造物',
        movement(g,structures(g,p),[i],a=>adjacent(a.at,i)),(x)=>{boost(x,q,2);return done(x);},done);
    case 'D11':
      return moveOptions(g,'你可以移入一個相鄰的己方單位',
        movement(g,ours,[i],a=>standard(a) && adjacent(a.at,i)),done,done);
    case 'D19':
      return moveOptions(g,'你可以移動另一個印刷戰力為 2 的己方單位',
        movement(g,ours.filter(a=>a.id!==q.id && light(a)),sites,(a,b)=>adjacent(a.at,b)),
        (x,a)=>{boost(x,a,2);return done(x);},done);
    case 'D21':
      return moveOptions(g,'部署後移動',movement(g,[q],sites,(a,b)=>adjacent(a.at,b)),done,done,true);
    case 'D27':
      return moveOptions(g,'你可以推開這裡印刷戰力為 4 或以下的敵方單位',
        movement(g,here.filter(a=>standard(a) && !guarded(g,a,owners)),sites,(a,b)=>adjacent(i,b)),done,done);
    case 'D39':
      return moveOptions(g,'你可以調走這裡另一個己方單位',
        movement(g,ours.filter(a=>a.id!==q.id && a.at===i),sites,(a,b)=>adjacent(i,b)),done,done);
    case 'D40':
      return selectSites(g,'你可以干擾此處或相鄰地點',sites.filter(s=>s===i || adjacent(s,i)),(x,s)=>{
        x.board[s].jam[p]=true;return done(x);
      },done);
    case 'D46':
      return selectPieces(g,'你可以削弱這裡一個重型敵方單位',here.filter(a=>printed(a)>=5 && !guarded(g,a,owners)),(x,a)=>{
        boost(x,a,-2);return done(x);
      },done);
    default:return done(g);
  }
}
function afterCast(g,p,done) {
  if(g.players[p].cast)return done(g);
  g.players[p].cast=true;
  return moveOptions(g,'你可以移動一個織法師',
    effectMovement(g,units(g,p).filter(q=>q.card==='D25'),activeSites(g),(q,i)=>adjacent(q.at,i)),done,done);
}
function castEffect(g,card,ctx,done) {
  const{p,enemy,sites,owners}=ctx;
  const ours=units(g,p),theirs=units(g,enemy).filter(q=>!guarded(g,q,owners));
  const build=structures(g,p);
  const edge=(q,i)=>adjacent(q.at,i);
  const next=x=>afterCast(x,p,done);
  switch(card){
    case 'D02':
      return moveOptions(g,'選擇要推開的敵方單位',effectMovement(g,theirs.filter(q=>
        build.some(b=>b.at===q.at) || (standard(q) && ours.some(a=>a.at===q.at))),sites,edge),next);
    case 'D05':
      return swapOptions(g,ours.flatMap(q=>ours.filter(a=>aligned(q.at,a.at)).map(a=>[q,a])),
        (x,q)=>{boost(x,q,2);return next(x);});
    case 'D12':
      return moveOptions(g,'選擇要吊運的己方構造物',effectMovement(g,build,sites),(x,q,i)=>
        moveOptions(x,'你可以帶走原地的一個己方單位',effectMovement(x,at(x,q.at,p,'unit'),[i]),next,next));
    case 'D16':
      return moveOptions(g,'選擇要先移動的己方單位',effectMovement(g,ours,sites,edge),(x,q)=>
        moveOptions(x,'你可以派另一個單位補上空位',effectMovement(x,units(x,p).filter(a=>a.id!==q.id),[q.at],edge),next,next));
    case 'D32':
      return selectPieces(g,'選擇要削弱的敵方單位',theirs,(x,q)=>{
        boost(x,q,ours.some(a=>a.at===q.at)?-4:-2);return next(x);
      });
    case 'D33':
      return moveOptions(g,'選擇要摺躍的己方單位',
        effectMovement(g,ours,sites.filter(i=>!at(g,i,p,'unit').length),(q,i)=>standard(q) || edge(q,i)),next);
    case 'D34':
      return selectPieces(g,'選擇第一個獲得戰力的單位',ours,(x,q)=>
        choice(x,'將 +3 戰力集中於此單位，或與另一處的單位各分 +2',[
          {kind:'choice',id:'single',label:'此單位 +3',act:y=>{boost(y,q,3);return next(y);}},
          ...ours.filter(a=>a.at!==q.at).map(a=>pieceOpt(x,a,y=>{
            boost(y,q,2);boost(y,a,2);return next(y);
          })),
        ]));
    case 'D35':
      return selectSites(g,'選擇要干擾命令的地點',sites,(x,i)=>{x.board[i].jam[p]=true;return next(x);});
    case 'D36':
      return selectPieces(g,'選擇有己方單位駐守處的敵方構造物',structures(g,enemy).filter(q=>removableConstruct(g,q) && ours.some(a=>a.at===q.at)),(x,q)=>{
        remove(x,q);
        return moveOptions(x,'你可以移走這裡的一個己方單位',effectMovement(x,at(x,q.at,p,'unit'),sites,edge),next,next);
      });
    case 'D42':
      return moveOptions(g,'選擇要增援的己方單位',
        effectMovement(g,ours,sites.filter(i=>theirs.some(q=>q.at===i)),edge),(x,q,i)=>
        selectPieces(x,'選擇此處要削弱的敵方單位',theirs.filter(a=>a.at===i),(y,a)=>{
          boost(y,a,-2);return next(y);
        }));
    case 'D43':
      return selectPieces(g,'選擇獲得戰力及守護的己方單位',ours,(x,q)=>{
        boost(x,q,2);
        x.pieces.find(a=>a.id===q.id).guard=true;
        return next(x);
      });
    case 'D44':
      return selectPieces(g,'選擇包夾後要移除的小型敵方單位',
        theirs.filter(q=>standard(q) && at(g,q.at,p,'unit').length===2),(x,q)=>{remove(x,q);return next(x);});
    case 'D47':
      return selectPieces(g,'選擇要拆除的無人構造物',structures(g,enemy).filter(q=>
        !at(g,q.at,enemy,'unit').length && ours.some(a=>a.at===q.at || adjacent(a.at,q.at))),(x,q)=>{
        remove(x,q);return next(x);
      });
    case 'D49':
      return moveOptions(g,'選擇要撤離的己方單位',effectMovement(g,ours.filter(q=>at(g,q.at,enemy,'unit').length),sites,edge),(x,q)=>{
        x.pieces.find(a=>a.id===q.id).guard=true;return next(x);
      });
    case 'D50':
      return selectPieces(g,'選擇要牽制的敵方單位',
        theirs.filter(q=>ours.some(a=>a.at===q.at || adjacent(a.at,q.at))),(x,q)=>{
        x.pieces.find(a=>a.id===q.id).pinned=true;return next(x);
      });
    case 'D52':
      return selectPieces(g,'選擇與己方單位共處的敵方單位',units(g,enemy).filter(q=>ours.some(a=>a.at===q.at)),(x,q)=>{
        x.pieces.find(a=>a.id===q.id).exposed=true;
        boost(x,q,-1);
        return next(x);
      });
    default:return null;
  }
}
function orderEffect(g,source,ctx,done) {
  const{p,enemy,sites,owners}=ctx;
  const i=source.at;
  const ours=units(g,p),here=at(g,i,p,'unit');
  const around=sites.filter(s=>adjacent(s,i));
  const move=(prompt,people,endings,rule)=>moveOptions(g,prompt,effectMovement(g,people,endings,rule),done);
  switch(source.card){
    case 'L01':
      return moveOptions(g,'選擇要移往另一角落的單位',effectMovement(g,here,sites.filter(s=>corners.includes(s))),(x,q)=>{
        if(standard(q))boost(x,q,2);
        return done(x);
      });
    case 'L02':
      return move('選擇從相鄰地點拉入的敵方單位',
        units(g,enemy).filter(q=>around.includes(q.at) && standard(q) && !guarded(g,q,owners)),[i]);
    case 'D08':
      return move('選擇在命令來源周圍移動的己方單位',ours.filter(q=>around.includes(q.at)),around);
    case 'L07':
      return swapOptions(g,here.flatMap(q=>ours.filter(a=>a.at!==q.at).map(a=>[q,a])),done);
    case 'L09':
      if(!here.length)return null;
      return selectPieces(g,'選擇要移除的相鄰敵方構造物',
        structures(g,enemy).filter(q=>around.includes(q.at) && removableConstruct(g,q)),(x,q)=>{remove(x,q);return done(x);});
    case 'D31':
      return selectPieces(g,'選擇要強化的己方單位',here,(x,q)=>{boost(x,q,2);return done(x);});
    case 'D45':
      if(!here.length)return null;
      return selectPieces(g,'選擇要移除的敵方單位',units(g,enemy).filter(q=>
        around.includes(q.at) && printed(q)<=3 && !guarded(g,q,owners) && at(g,q.at,p,'unit').length),(x,q)=>{
        remove(x,q);return done(x);
      });
    case 'D01':
      return move('選擇同一行或同一列的己方單位',ours.filter(q=>aligned(q.at,i)),[i]);
    case 'D30':
      return moveOptions(g,'選擇要移走的印刷戰力 2 單位',effectMovement(g,here.filter(q=>light(q)),sites),(x,q)=>
        moveOptions(x,'你可以派相鄰的印刷戰力 2 單位補位',
          effectMovement(x,units(x,p).filter(a=>a.id!==q.id && light(a) && around.includes(a.at)),[i]),done,done));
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
    for(const q of x.pieces){
      const old=original.pieces.find(a=>a.id===q.id);
      const delta=q.mod-(old?.mod??0);
      if(delta)moves.push(cards[q.card].name+' 戰力 '+(delta>0?'+':'')+delta);
      if(q.guard && !old?.guard)moves.push(cards[q.card].name+' 獲得守護');
    }
    for(const q of x.pieces){
      const old=original.pieces.find(a=>a.id===q.id);
      if(q.pinned && !old?.pinned)moves.push(cards[q.card].name+' 受牽制');
      if(q.exposed && !old?.exposed)moves.push(cards[q.card].name+' 守護封鎖');
    }
    for(const i of sites)if(x.board[i].jam[p] && !original.board[i].jam[p])moves.push(coords[i]+' 敵方受干擾');
    return moves.length?' · '+moves.join('、'):'';
  };
  const commitAction=(x,name)=>({g:x,done:true,text:name+actionLog(x),commit:()=>{
    const y=clone(x);
    const player=y.players[p];
    log(y,name+actionLog(y),p);
    player.hand.splice(handIndex,1);
    player.discards.push(id);
    afterAction(y);
    return y;
  }});
  const seventh=p===original.opener && original.players[p].hand.length===1 && original.players[enemy].hand.length===1;
  const complete=(x,name)=>{
    if(!seventh)return commitAction(x,name);
    const defendedSites=[...new Set(units(x,p).map(q=>q.at))];
    const next=selectSites(x,'公開指定一處有己方單位的地點佈防',defendedSites,(y,i)=>{
      y.fieldDefense=i;
      return commitAction(y,name+' · 佈防 '+coords[i]);
    },y=>commitAction(y,name));
    if(!next.done)next.defense=true;
    return next;
  };
  const finish=x=>complete(x,actionNames[mode]+'｜'+card.name);
  if(mode==='burn')return finish(g);
  if(mode==='march'){
    const ours=units(g,p).filter(q=>!q.pinned && !['D17','D22'].includes(q.card));
    const cargo=structures(g,p);
    const carry=(q,i)=>cargo.some(c=>c.at===q.at && canEnter(g,c,i));
    const ferries=sites.filter(i=>g.board[i].card==='L03' && owners[i]===p);
    const ferryRoute=(q,i)=>i!==q.at && standard(q) && ferries.some(ferry=>adjacent(q.at,ferry) && adjacent(i,ferry));
    const marchLegal=(q,i)=>adjacent(q.at,i) || ferryRoute(q,i) ||
      (q.card==='D10' && diagonal(q.at,i)) ||
      (twoSpaces(q.at,i) && (q.card==='D13' || (q.card==='D15' && carry(q,i))));
    const moves=movement(g,ours,sites,marchLegal,true);
    return moveOptions(g,'選擇要行軍的己方單位',moves,(x,q,i)=>{
      if(i===4)boost(x,q,1);
      if(q.card==='D51' && at(x,i,p,'unit').length===2){
        return selectPieces(x,'你可以拆除目的地的敵方構造物',
          at(x,i,enemy,'construct').filter(b=>removableConstruct(x,b)),(y,b)=>{
          remove(y,b);return finish(y);
        },finish);
      }
      if(q.card==='D15' && carry(q,i)){
        const building=cargo.find(c=>c.at===q.at);
        if(twoSpaces(q.at,i) && !ferryRoute(q,i)){shift(x,building,i);return finish(x);}
        return selectPieces(x,'你可以搬運行軍起點的己方構造物',[building],(y,b)=>{
          shift(y,b,i);return finish(y);
        },finish);
      }
      return finish(x);
    });
  }
  if(mode==='order'){
    const options=orders(g,p).flatMap(src=>{
      const done=x=>{
        if(src.kind==='site')x.board[src.at].used=true;
        else x.pieces.find(q=>q.id===src.id).used=true;
        return complete(x,'命令｜'+cards[src.card].name+'（棄 '+card.name+'）');
      };
      if(!orderEffect(g,src,ctx,done))return [];
      return [{kind:src.kind,id:src.id,label:cards[src.card].name+' · '+coords[src.at],act:x=>orderEffect(x,src,ctx,done)}];
    });
    return choice(g,'選擇可使用的命令來源',options);
  }
  if(mode!==card.type)return null;
  if(mode==='spell')return castEffect(g,id,ctx,finish);
  const limit=g.players[p].original.filter(a=>a===id).length;
  if(g.pieces.filter(q=>q.p===p && q.card===id).length>=limit)return null;
  const beacon=card.power<=4 && sites.some(i=>g.board[i].card==='L04' && owners[i]===p);
  const outpost=id==='D37' && units(g,p).some(q=>adjacent(q.at,4));
  const places=sites.filter(i=>{
    const friendly=at(g,i,p,'unit').length;
    if(mode==='unit')return (i!==4 || beacon || outpost) &&
      (id!=='D22' || (owners[i]===p && friendly));
    return !at(g,i,p,'construct').length && (friendly || (id==='D38' && owners[i]===p) ||
      (id==='D28' && structures(g,p).some(q=>adjacent(i,q.at))) ||
      sites.some(j=>g.board[j].card==='L06' && owners[j]===p && (i===j || adjacent(i,j))));
  });
  return selectSites(g,mode==='unit'?'選擇部署地點':'選擇建造地點',places,(x,i)=>{
    const place=y=>{
      const q={id:y.nextId++,card:id,p,at:i,mod:0,guard:false,exposed:false,pinned:false,used:false};
      y.pieces.push(q);
      return mode==='unit'?deployEffect(y,q,ctx,finish):finish(y);
    };
    return mode==='unit'?replaceOccupant(x,i,p,place):place(x);
  });
}
function chooseOption(step,option) {
  return option.act(clone(step.g));
}

export {coords, corners, objectives, playerName, actionNames, fieldDefenseBonus, clone, validDeck, deckCode, readDeckCode, newGame, setupPlace, guarded, unitPower, constructPower, total, claimResult, activeSites, units, structures, victory, eligibleReplacement, replace, planAction, chooseOption};
