import {cards, label, starters} from './cards.js';
import {coords, playerName, actionNames, fieldDefenseBonus, validDeck, deckCode, readDeckCode, newGame, setupPlace, guarded, unitPower, constructPower, total, eligibleReplacement, replace, planAction, chooseOption} from './engine.js';
import {mapPlacement, botAction} from './ai.js';

const app = document.getElementById('app');
const dialog = document.getElementById('dialog');
const tutorialVideo = new URL('./worldshard-tutorial-zh-hk.mp4', import.meta.url).href;
const tutorialPoster = new URL('./worldshard-tutorial-poster.jpg', import.meta.url).href;
dialog.addEventListener('close',()=>dialog.querySelector('video')?.pause());
const live = document.getElementById('announcement');
const saveKey = 'worldshard-04-game';
const configKey = 'worldshard-03-decks';
const getStored = (key,fallback) => {
  try{return JSON.parse(localStorage.getItem(key)) ?? fallback;}catch{return fallback;}
};
const save = (key,value) => {try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
const esc = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const sitesInLibrary = Object.keys(cards).filter(id=>id.startsWith('L'));
const commandsInLibrary = Object.keys(cards).filter(id=>id.startsWith('D'));
const previews = ['L01','L03','L04','L06','M01','L07','L10','L11','L12'];
const theme = id => id==='M01'?'meridian':('terrain-'+id.slice(1));
const artPath = id => {
  const file=id[0]==='D'?'cards/'+id:id==='M01'?'meridian':id.slice(1);
  return new URL('art/'+file+'.webp',import.meta.url).href;
};
const playerClass = p => p===0?'amber':p===1?'jade':'neutral';
const labelForOwner = p => p===null?'未佔領':playerName[p]+'佔領';
const turnTitle = game => game.cycle>3?'決戰':'第 '+game.cycle+' 輪';
let game = getStored(saveKey,null);
if(game && !['setup','battle','replace','end'].includes(game.phase))game=null;
let config = getStored(configKey,[{preset:'rush'},{preset:'power'}]);
let screen = 'home';
let aiTimer = null;
let clearedGate = false;
let handChoice = null;
let step = null;
let activeMode = null;
let boardInspection = {kind:'site',id:4};
let inspected = boardInspection;
let lobbyMode = null;
let draftPlayer = 0;
let filter = 'all';
let draft = null;
let clearedDraft = null;
let catalogFocus = 'D01';
let catalogScroll = 0;
let showLog = false;
const deckFor = p => config[p].preset==='custom'?config[p].custom:starters[config[p].preset];
const needsGate = () => game && game.mode==='local' && game.phase!=='end' && !clearedGate;
const thinking = () => game && game.mode==='bot' && game.active===1 && game.phase!=='end';
const playedRows = [
  ['雙方輪流鋪設地圖','從各自的六張地點牌抽四張，輪流選擇外圍空格。子午石位於中央。'],
  ['每人四張牌，輪流行動','每次打出或棄掉一張牌。打出牌可部署、建造或施法，棄牌可供行軍、使用命令或放棄行動。'],
  ['第七動後公開佈防','先手完成自己第 4 個行動後，可公開指定一處有己方單位的地點，無須額外耗牌。第八動後結算時，若該處仍有先手的單位，先手在該處的總戰力加 '+fieldDefenseBonus+'。加成只適用於該次結算。'],
  ['戰力、構造物與地點','單位的印刷戰力最高為 8。部分構造物會按卡面提供戰力，另有地點提供免費的佔領者加成或地形效果。地點與構造物命令仍要棄一張牌，每個命令來源每大回合限用一次。'],
  ['大回合末更新佔領','雙方各完成四次行動後，以當時的總戰力結算全圖。戰力較高的一方佔領地點，平手或空地保留原佔領狀態。大回合內沿用已確認的佔領狀態，包括佔領者命令及加成。'],
  ['更新佔領後判勝','佔領一行、一列、一條對角線或全部四角即可獲勝。雙方同時達標則繼續。若對局繼續，清除暫時效果，佔領狀態保留到下一次結算。'],
  ['變動地圖與決戰','每輪四個大回合。首兩輪結束時，雙方各抽一張後備地點，替換一處由自己設置的未佔領地點。第三輪仍未分勝負時，只保留中間一行，佔領其中任意兩地即可取勝。'],
  ['滿位換人','部署、行軍及法術或命令造成的移動，都可以在滿位時換人。行動玩家選擇一個與進場單位同方的原有單位退回備用區，再放入進場單位並結算其餘效果。卡牌指定的目的地限制仍適用。'],
  ['容量與守護','每方在每格最多放兩個單位及一個構造物。部署須有可用棋子，同名棋子的上限等於牌組中該卡的張數。守護防止敵方效果移動、移除、換下或削弱該單位，卡牌明示的例外照常。'],
];
function persist(){save(saveKey,game);}
function resetSelection(){
  handChoice=null;
  step=null;
  activeMode=null;
  clearedGate=false;
  inspected=boardInspection;
}
function inspectTarget(kind,id,view=step?.g ?? game){
  if(kind==='card'){inspected={kind,id};return;}
  if(kind==='site')boardInspection={kind,id};
  if(kind==='piece'){
    const piece=view.pieces.find(q=>q.id===id);
    if(!piece)return;
    boardInspection={kind,id,card:piece.card,site:piece.at,owner:piece.p};
  }
  inspected=boardInspection;
}
function recordTransition(message){
  resetSelection();
  persist();
  render();
  if(message)live.textContent=message;
}
function launch(mode){
  if(![0,1].every(p=>validDeck(deckFor(p))))return;
  game=newGame(mode,[deckFor(0),deckFor(1)]);
  screen='game';
  boardInspection={kind:'site',id:4};
  showLog=false;
  recordTransition('開始設置地圖');
}
function finish(){if(step?.done){const msg=step.text;game=step.commit();recordTransition(msg);}}
function requestNew(mode=null){
  lobbyMode=mode ?? game?.mode ?? 'bot';
  openDialog('decks');
}
function openStart(){
  screen='home';
  resetSelection();
  render();
}
function resume(){
  if(!game)return;
  screen='game';
  resetSelection();
  render();
}
function controlFor(card){return card.type==='location'?'地點':label[card.type];}
function visualCard(id,index,selected=false){
  const c=cards[id];
  return '<button class="hand-card type-'+c.type+(selected?' selected':'')+'" data-hand="'+index+'" aria-pressed="'+selected+'">'+
    '<span class="card-visual"><img src="'+artPath(id)+'" alt="" draggable="false"><span class="card-type">'+label[c.type]+'</span></span>'+
    '<span class="card-caption"><span class="card-name">'+esc(c.name)+'</span>'+
    (c.power!==undefined?'<strong class="card-power" aria-label="印刷戰力 '+c.power+'">'+c.power+'</strong>':'')+'</span></button>';
}
function home(){
  const preview=previews.map((id,i)=>'<div class="preview-tile '+theme(id)+' '+(i===4?'preview-core':'')+'">'+
    '<span class="preview-coord">'+coords[i]+'</span><span class="preview-label">'+cards[id].name+'</span></div>').join('');
  return '<section class="home-layout"><div class="intro">'+
    '<div class="edition"><span></span> 平衡試玩版 0.4 · 佈防更新</div>'+
    '<h1>Worldshard</h1><p class="intro-subtitle">一張牌，一步棋。</p>'+
    '<p class="intro-copy">和對手共同鋪設九宮格地圖。部署、行軍、搶佔地點，並在大回合結束前守住一條連線或四個角落。</p>'+
    '<div class="home-actions">'+(game?'<button class="primary" data-resume>繼續對局</button>':'')+
    '<button class="'+(game?'secondary':'primary')+'" data-start="bot"><span aria-hidden="true">✦</span> 單人對戰</button>'+
    '<button class="secondary" data-start="local"><span aria-hidden="true">◇</span> 同機雙人</button></div>'+
    '<div class="brief"><span><b>3 × 3</b> 共同地圖</span><span><b>4</b> 每人每大回合行動</span><span><b>7</b> 起始牌組</span></div></div>'+
    '<div class="preview-wrap" aria-label="Worldshard 九宮格地圖示例"><div class="preview-header"><span>對戰地圖</span><span>地點示例</span></div>'+
    '<div class="preview-grid">'+preview+'</div><div class="preview-foot"><span>◇</span> 子午石位於中央 <span>◇</span></div></div></section>';
}
function pieceButton(g,q,options){
  const c=cards[q.card];
  const target=options.some(o=>o.kind==='piece'&&o.id===q.id);
  const unit=c.type==='unit';
  const guard=unit && guarded(g,q);
  const support=unit?0:constructPower(g,q.at,q.p);
  const power=unit?unitPower(g,q):support?'+'+support:'▦';
  const title=c.name+' · '+(unit?'戰力 '+power+(guard?' · 守護':''):'構造物'+(support?' · '+support+' 戰力':'')+(q.card==='D48' && support?' · 受保護':''))+(q.pinned?' · 受牽制':'')+(q.exposed?' · 守護封鎖':'')+(q.used?' · 命令已用':'');
  const selected=inspected.kind==='piece' && inspected.id===q.id;
  return '<button title="'+esc(title)+'" aria-label="'+esc(title+' · '+coords[q.at])+'" class="piece '+playerClass(q.p)+(target?' target':'')+
    (q.used?' used':'')+(selected?' inspected':'')+'" data-piece="'+q.id+'">'+
    '<img src="'+artPath(q.card)+'" alt="" draggable="false"><b>'+power+'</b><span>'+esc(c.name)+'</span>'+
    (guard?'<i title="守護">◈</i>':'')+(q.pinned?'<i title="牽制">⊘</i>':'')+(q.exposed?'<i title="守護封鎖">◇</i>':'')+'</button>';
}
function defenseLabel(g,i){
  if(g.fieldDefense!==i)return '';
  const occupied=g.pieces.some(q=>q.at===i && q.p===g.opener && cards[q.card].type==='unit');
  return playerName[g.opener]+(occupied?'佈防 +'+fieldDefenseBonus:'佈防失效');
}
function boardTile(g,i,options){
  const site=g.board[i];
  const target=options.some(o=>o.kind==='site'&&o.id===i);
  if(!site && g.phase!=='setup')return '';
  const c=site?cards[site.card]:null;
  const win=g.result?.sites.includes(i);
  const defense=defenseLabel(g,i);
  const info=c?coords[i]+' '+c.name+'，'+labelForOwner(site.owner)+(defense?'，'+defense:''):coords[i]+' 空地';
  return '<article class="tile '+(site?theme(site.card)+' '+playerClass(site.owner):'vacant')+(target?' target':'')+(inspected.kind==='site' && inspected.id===i?' focused':'')+(win?' winning':'')+'">'+
    '<button class="tile-hit" data-site="'+i+'" aria-label="'+esc(info)+'"></button>'+
    '<div class="tile-top"><span class="coord">'+coords[i]+'</span>'+(site&&g.phase!=='setup'?
      '<span class="power-pair" aria-label="琥珀戰力 '+total(g,i,0)+'，碧青戰力 '+total(g,i,1)+'"><b class="amber">'+total(g,i,0)+'</b><span>:</span><b class="jade">'+total(g,i,1)+'</b></span>':
      (site?.builder!==null&&site?.builder!==undefined?'<span class="builder '+playerClass(site.builder)+'">'+playerName[site.builder]+'</span>':''))+'</div>'+
    '<div class="tile-title"><h3>'+esc(c?.name ?? '空地')+'</h3>'+
    (site && g.phase!=='setup'?'<span class="tile-owner">'+labelForOwner(site.owner)+'</span>':'')+
    (defense?'<span class="tile-defense '+playerClass(g.opener)+'">'+defense+'</span>':'')+'</div>'+
    (site && g.phase!=='setup'?'<div class="pieces">'+g.pieces.filter(q=>q.at===i).sort((a,b)=>a.p-b.p).map(q=>pieceButton(g,q,options)).join('')+'</div>':'')+
    '</article>';
}
function score(p){
  const player=game.players[p];
  const count=game.board.filter(site=>site?.owner===p).length;
  const active=game.active===p && game.phase!=='end';
  return '<section class="score '+playerClass(p)+(active?' current':'')+'"><span class="score-mark" aria-hidden="true">'+(p===0?'◆':'◇')+
    '</span><div><strong>'+playerName[p]+'</strong><small>'+esc(player.name)+(game.mode==='bot'?' · '+(p===0?'你':'電腦'):'')+'</small></div>'+
    '<div class="score-stat"><b>'+count+'</b><small>佔領</small></div>'+
    (game.phase==='battle'?'<div class="score-stat"><b>'+player.hand.length+'</b><small>手牌</small></div>':'')+'</section>';
}
function miniGrid(showdown=false){
  const examples=showdown?[[0,2]]:[[0,4,8],[0,2,6,8]];
  return '<div class="win-examples">'+examples.map((points,k)=>'<div><div aria-hidden="true" class="micro-grid">'+
    Array.from({length:showdown?3:9},(_,i)=>'<i class="'+(points.includes(i)?'on':'')+'"></i>').join('')+'</div><span>'+
    (showdown?'中間一行任意兩地':k?'四個角落':'一行、一列或對角線')+'</span></div>').join('')+'</div>';
}
function cardDetails(id,caption,stats=[],footer=''){
  const c=cards[id];
  return '<div class="detail-body card-details type-'+c.type+'"><span class="micro-label">'+esc(caption)+'</span><h3>'+esc(c.name)+'</h3>'+
    '<img class="inspect-art" src="'+artPath(id)+'" alt="" draggable="false">'+
    (stats.length?'<ul class="object-stats">'+stats.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':'')+
    '<b class="rule-type">'+esc(c.timing)+'</b><p>'+esc(c.text)+'</p>'+footer+'</div>';
}
function inspect(view){
  if(inspected.kind==='card'){
    const c=cards[inspected.id];
    return cardDetails(inspected.id,'手牌 · '+label[c.type],c.power===undefined?[]:['印刷戰力 '+c.power]);
  }
  if(inspected.kind==='piece'){
    const piece=view.pieces.find(q=>q.id===inspected.id);
    const c=cards[inspected.card];
    const caption=label[c.type]+' · '+playerName[inspected.owner]+' · '+coords[piece?.at ?? inspected.site];
    if(!piece)return cardDetails(inspected.card,caption,['已離場']);
    const stats=c.type==='unit'?['戰力 '+unitPower(view,piece),'印刷戰力 '+c.power]:['提供戰力 +'+constructPower(view,piece.at,piece.p)];
    if(guarded(view,piece))stats.push('守護');
    if(piece.card==='D48' && constructPower(view,piece.at,piece.p))stats.push('受保護');
    if(piece.pinned)stats.push('受牽制');
    if(piece.exposed)stats.push('守護封鎖');
    if(piece.used)stats.push('命令已用');
    return cardDetails(piece.card,caption,stats);
  }
  const i=inspected.id,site=view.board[i];
  if(!site)return '<div class="detail-body"><span class="micro-label">地點 · '+coords[i]+'</span><h3>'+
    (view.cycle>3?'已移除':'空地')+'</h3>'+(view.phase==='setup'?'<p>可在這裡鋪設地點。</p>':'')+'</div>';
  const stats=[labelForOwner(site.owner)];
  if(site.builder!==null)stats.push(playerName[site.builder]+'設置');
  if(view.phase!=='setup')stats.push('戰力 '+total(view,i,0)+' : '+total(view,i,1));
  if(site.used)stats.push('命令已用');
  if(site.jam[0])stats.push('碧青方受干擾');
  if(site.jam[1])stats.push('琥珀方受干擾');
  const defense=defenseLabel(view,i);
  if(defense)stats.push(defense);
  const pieces=view.pieces.filter(q=>q.at===i);
  const occupants=pieces.length?'<div class="piece-details">'+pieces.map(q=>pieceButton(view,q,[])).join('')+'</div>':'';
  return cardDetails(site.card,'地點 · '+coords[i],stats,occupants);
}
function actionPanel(options){
  if(step?.done)return '<div class="detail-body task-detail"><span class="micro-label">結算行動</span><h3>確認行動</h3><p>'+esc(step.text)+'</p>'+
    '<div class="task-actions"><button class="primary" data-commit>確認</button><button class="secondary" data-cancel>取消</button></div></div>';
  if(step)return '<div class="detail-body task-detail"><span class="micro-label">'+(step.defense?'第七動 · 佈防':actionNames[activeMode])+'</span><h3>'+esc(step.prompt)+'</h3>'+
    (step.defense?'<p>第八動後若仍有己方駐軍，該地結算戰力 +'+fieldDefenseBonus+'。</p>':'')+
    '<div class="target-list">'+options.map((o,i)=>'<button class="secondary '+(o.kind==='skip'?'skip':'')+'" data-option="'+i+'">'+esc(step.defense && o.kind==='skip'?'略過佈防':o.label)+'</button>').join('')+
    '</div><button class="text-button" data-cancel>取消行動</button></div>';
  if(game.phase==='battle' && handChoice!==null && !thinking() && !needsGate()){
    const id=game.players[game.active].hand[handChoice],c=cards[id];
    const modes=[c.type,'march','order','burn'];
    return '<div class="detail-body task-detail"><span class="micro-label">使用手牌</span><h3>'+c.name+'</h3>'+
      '<div class="target-list">'+modes.map((mode,i)=>{
        const can=planAction(game,handChoice,mode);
        return '<button class="'+(i===0?'primary':'secondary')+'" data-mode="'+mode+'" '+(can?'':'disabled')+'>'+actionNames[mode]+'</button>';
      }).join('')+'</div></div>';
  }
  return '';
}
function handPanel(hint){
  const p=game.active,player=game.players[p];
  const isSetup=game.phase==='setup',isReplace=game.phase==='replace';
  let cardsHtml='';
  if(isSetup || isReplace){
    const hand=isSetup?player.locations:[game.replacement.card];
    cardsHtml=hand.map((id,i)=>visualCard(id,i,handChoice===i)).join('');
  }else{
    cardsHtml=player.hand.map((id,i)=>visualCard(id,i,handChoice===i)).join('');
    cardsHtml+=Array.from({length:4-player.hand.length},()=>'<div class="spent-card" aria-hidden="true">◇</div>').join('');
  }
  if(needsGate())return '<section class="hand-panel cover"><span class="cover-mark '+playerClass(p)+'">◇</span><div><h2>請交給'+playerName[p]+'</h2><p>確認上一位玩家已交出裝置，然後查看你的手牌。</p></div><button class="primary" data-reveal>查看手牌</button></section>';
  if(game.phase==='end')return '<section class="hand-panel cover win-cover"><span class="cover-mark '+playerClass(game.result.winner)+'">✦</span>'+
    '<div><h2>'+playerName[game.result.winner]+'獲勝</h2><p>勝利地點 · '+game.result.sites.map(i=>coords[i]).join('、')+'</p></div><button class="primary" data-start="'+game.mode+'">再玩一局</button></section>';
  if(thinking())return '<section class="hand-panel cover"><span class="cover-mark jade">◇</span><div><h2>碧青方思考中</h2><p>'+hint+'</p></div></section>';
  const heading=isSetup?'地點手牌':isReplace?'後備地點':'指令手牌';
  const count=isSetup?player.locations.length:isReplace?1:player.hand.length;
  return '<section class="hand-panel"><div class="hand-heading"><div><h2>'+heading+' <span>'+count+'</span></h2><p>'+hint+'</p></div>'+
    (isSetup&&game.mode==='bot'?'<button class="secondary small" data-auto-map>自動鋪設</button>':'')+'</div>'+
    '<div class="hand-grid">'+cardsHtml+'</div></section>';
}
function battle(){
  const view=step?.g ?? game;
  const foundEnemy=thinking();
  const gated=needsGate();
  const locked=gated||foundEnemy||game.phase==='end';
  let options=step?.options ?? [];
  if(!locked && game.phase==='setup' && handChoice!==null)options=coords.flatMap((_,i)=>game.board[i]?[]:[{kind:'site',id:i}]);
  if(!locked && game.phase==='replace')options=eligibleReplacement(game).map(i=>({kind:'site',id:i}));
  const handHint=game.phase==='setup'?(handChoice===null?'先選一張地點卡，再選一格外圍空位。':'選擇一格已亮起的外圍空位。'):
    game.phase==='replace'?'選取一處由你設置、尚未被佔領的外圍地點。':
    game.phase==='end'?'':foundEnemy?'輪到電腦行動。':step?(step.done?'確認後才會消耗手牌。':'選擇棋盤上亮起的目標，或使用行動面板。'):'選一張手牌，然後決定如何使用。';
  const boardTitle=game.phase==='setup'?'鋪設地圖':game.phase==='replace'?'更換地點':game.cycle>3?'決戰地圖':'對戰地圖';
  const sub=game.phase==='setup'?(game.board.filter(Boolean).length-1)+' / 8 個地點已設置':
    game.phase==='replace'?'後備地點':game.phase==='end'?'對局結束':turnTitle(game)+' · 大回合 '+game.turn+' / 4';
  const action=actionPanel(options);
  const history=game.log.slice().reverse().map(l=>'<li class="'+playerClass(l.p)+'">'+esc(l.text)+'</li>').join('');
  return '<div class="match"><div class="scorebar">'+score(0)+
    '<div class="round-chip"><span>'+esc(sub)+'</span>'+
    (game.phase==='battle'?'<div class="action-ticks" aria-label="已完成 '+(8-game.players.reduce((n,p)=>n+p.hand.length,0))+' / 8 次行動">'+
      Array.from({length:8},(_,i)=>'<i class="'+(i<8-game.players.reduce((n,p)=>n+p.hand.length,0)?'filled':'')+'"></i>').join('')+'</div>':'')+
    '</div>'+score(1)+'</div>'+
    '<div class="match-layout"><section class="map-area"><div class="area-heading"><h1>'+boardTitle+'</h1>'+
    '<span class="turn-status '+playerClass(game.phase==='end'?game.result.winner:game.active)+'"><i></i>'+
      (game.phase==='end'?playerName[game.result.winner]+'獲勝':'輪到'+playerName[game.active])+'</span></div>'+
      '<div class="map-grid '+(game.cycle>3?'showdown':'')+'">'+coords.map((_,i)=>boardTile(view,i,options)).join('')+'</div>'+
      handPanel(handHint)+'</section>'+
    '<aside class="rail">'+
    '<section id="inspector" class="detail inspector" aria-label="物件詳情">'+inspect(view)+'</section>'+
    (action?'<section id="action" class="detail action-panel" aria-label="行動面板">'+action+'</section>':'')+
    '<section class="objective"><span class="micro-label">勝利條件</span>'+miniGrid(game.cycle>3)+
      '<p>雙方各用完四張手牌後，更新佔領並判定勝負。</p></section>'+
    '<details class="history" '+(showLog?'open':'')+'><summary>對戰紀錄 <span>'+game.log.length+'</span></summary>'+
      '<ul>'+ (history||'<li>對戰尚未開始。</li>')+'</ul></details></aside>'+
    '</div></div>';
}
function render(){
  document.getElementById('newgame').hidden=screen==='home';
  const y=window.scrollY;
  app.innerHTML=screen==='home'?home():battle();
  if(y>0 && screen==='game')window.scrollTo(0,y);
  app.querySelector('.history')?.addEventListener('toggle',e=>{showLog=e.target.open;});
  runAI();
}
function runAI(){
  if(screen!=='game' || !thinking()){
    clearTimeout(aiTimer);
    aiTimer=null;
    return;
  }
  if(aiTimer!==null)return;
  aiTimer=setTimeout(()=>{
    aiTimer=null;
    if(screen!=='game'||!thinking())return;
    if(game.phase==='setup'){
      const target=mapPlacement(game,1);
      setupPlace(game,target.id,target.i);
    }else if(game.phase==='replace'){
      const sites=eligibleReplacement(game);
      const i=sites[Math.floor(Math.random()*sites.length)];
      replace(game,i);
    }else game=botAction(game);
    recordTransition(game.log.at(-1)?.text);
  },450);
}
function onSite(i){
  const option=step?.options?.find(x=>x.kind==='site' && x.id===i);
  if(option){changeStep(option);return;}
  inspectTarget('site',i);
  if(!needsGate() && !thinking()){
    if(game.phase==='setup' && handChoice!==null){
      const id=game.players[game.active].locations[handChoice];
      if(setupPlace(game,id,i)){recordTransition(game.log.at(-1)?.text);return;}
    }
    if(game.phase==='replace' && replace(game,i)){
      recordTransition(game.log.at(-1)?.text);
      return;
    }
  }
  render();
  scrollPanelOnMobile('inspector');
}
function onPiece(id){
  const option=step?.options?.find(x=>x.kind==='piece' && x.id===id);
  if(option){changeStep(option);return;}
  inspectTarget('piece',id);
  render();
  scrollPanelOnMobile('inspector');
}
function changeStep(option){
  if(!step||!option)return;
  if(option.kind==='site' || option.kind==='piece')inspectTarget(option.kind,option.id);
  step=chooseOption(step,option);
  if(step?.prompt)live.textContent=step.prompt;
  render();
  scrollPanelOnMobile('action');
}
function scrollPanelOnMobile(id){
  if(window.innerWidth<=760)document.getElementById(id)?.scrollIntoView({block:'nearest'});
}
function templateDecks(){
  const modes=lobbyMode?'<div class="match-modes" aria-label="對戰模式">'+[['bot','單人對戰'],['local','同機雙人']].map(([mode,name])=>
    '<button class="secondary '+(lobbyMode===mode?'on':'')+'" data-match-mode="'+mode+'" aria-pressed="'+(lobbyMode===mode)+'">'+name+'</button>').join('')+'</div>':'';
  const loadouts=[0,1].map(p=>{
    const current=deckFor(p);
    const options=Object.entries(starters).map(([id,d])=>'<option value="'+id+'" '+(config[p].preset===id?'selected':'')+'>'+d.name+'</option>').join('')+
      (config[p].custom?'<option value="custom" '+(config[p].preset==='custom'?'selected':'')+'>自訂牌組</option>':'');
    const seat=playerName[p]+(lobbyMode==='bot'?' · '+(p===0?'你':'電腦'):'');
    const summary=['unit','construct','spell'].map(type=>current.deck.filter(id=>cards[id].type===type).length+' '+label[type]).join('　');
    return '<section class="loadout '+playerClass(p)+'"><strong>'+seat+'</strong><label>牌組 <select aria-label="'+seat+'牌組" data-preset="'+p+'">'+options+'</select></label>'+
      '<p>'+esc(current.description ?? '已儲存的自訂牌組。')+'</p><small class="loadout-summary">'+summary+'</small>'+
      '<button class="secondary" data-edit="'+p+'">自訂牌組</button></section>';
  }).join('');
  const footer=lobbyMode?'<div class="lobby-footer">'+
    (game && game.phase!=='end'?'<span>開始後會取代目前的對局進度。</span>':'')+
    '<button class="primary" data-launch>開始對局</button></div>':'<p class="dialog-note">設定會用於下一場對局。</p>';
  return '<div class="dialog-heading">'+(lobbyMode?'<span class="micro-label">新對局</span>':'')+
    '<h2>選擇牌組</h2><p>為雙方各選一套起始牌組，或編輯自訂牌組。</p></div>'+
    modes+'<div class="deck-loadouts">'+loadouts+'</div>'+footer;
}
function catalogIds(){
  if(filter==='location')return sitesInLibrary;
  return commandsInLibrary.filter(id=>filter==='all'||cards[id].type===filter);
}
function templateBuilder(){
  const totals=draft.deck.length+' / 20 指令卡　·　'+draft.locations.length+' / 6 地點卡';
  const list=catalogIds();
  return '<div class="dialog-heading"><button class="text-button" data-back-decks>返回牌組</button><span class="micro-label">'+playerName[draftPlayer]+'</span>'+
    '<h2>自訂牌組</h2><p>指令卡每款最多兩張。地點卡須為六款不同名稱。</p></div>'+
    '<div class="deck-tools"><strong aria-live="polite">'+totals+'</strong><button class="primary" data-save-deck '+(validDeck(draft)?'':'disabled')+'>套用牌組</button></div>'+
    '<div class="transfer-tools"><button class="secondary small" data-import>匯入</button><button class="secondary small" data-export>匯出</button>'+
    '<button class="secondary small" data-clear-deck '+(draft.deck.length||draft.locations.length?'':'disabled')+'>清空全部</button>'+
    (clearedDraft?'<button class="text-button small" data-undo-clear>復原清空</button>':'')+'</div>'+
    '<div class="filters" aria-label="篩選卡牌">'+[['all','所有指令'],['unit','單位'],['construct','構造物'],['spell','法術'],['location','地點']].map(([id,name])=>
      '<button class="secondary small '+(filter===id?'on':'')+'" data-filter="'+id+'" aria-pressed="'+(filter===id)+'">'+name+'</button>').join('')+'</div>'+
    '<div class="builder-layout"><div class="deck-list">'+list.map(id=>{
      const c=cards[id],isSite=c.type==='location';
      const pool=isSite?draft.locations:draft.deck;
      const count=pool.filter(x=>x===id).length;
      return '<article class="catalog-card type-'+c.type+(catalogFocus===id?' inspected':'')+'"><button class="catalog-preview" data-catalog="'+id+'" aria-pressed="'+(catalogFocus===id)+'">'+
        '<img src="'+artPath(id)+'" alt="" loading="lazy" draggable="false"><span><small>'+label[c.type]+
        (c.power!==undefined?' · 戰力 '+c.power:'')+'</small><b>'+c.name+'</b></span></button><div class="qty">'+
        '<button class="secondary" data-minus="'+id+'" aria-label="移除 '+c.name+'" '+(count?'':'disabled')+'>−</button>'+
        '<b>'+count+'</b><button class="secondary" data-plus="'+id+'" aria-label="加入 '+c.name+'" '+
        (count>=(isSite?1:2)||pool.length>=(isSite?6:20)?'disabled':'')+'>+</button></div></article>';
    }).join('')+'</div><aside class="detail builder-inspector" aria-label="卡牌詳情">'+cardDetails(catalogFocus,label[cards[catalogFocus].type],
      cards[catalogFocus].power===undefined?[]:['印刷戰力 '+cards[catalogFocus].power])+'</aside></div>';
}
function templateTransfer(isExport){
  const code=isExport?deckCode(draft):'';
  return '<div class="dialog-heading"><button class="text-button" data-back-builder>返回自訂牌組</button><h2>'+(isExport?'匯出牌組':'匯入牌組')+'</h2>'+
    '<p>'+(isExport?'複製或下載牌組碼，方便備份或分享。':'貼上 Worldshard 0.4 牌組碼，或選取匯出的文字檔。匯入後可繼續編輯。')+'</p></div>'+
    '<label class="deck-code-label" for="deck-code">牌組碼</label>'+
    '<textarea id="deck-code" rows="5" spellcheck="false" autocapitalize="off" '+(isExport?'readonly':'placeholder="WS04:…"')+'>'+esc(code)+'</textarea>'+
    '<p id="transfer-message" class="transfer-message" role="status"></p>'+
    '<div class="transfer-tools">'+(isExport?
      '<button class="primary" data-copy-code>複製牌組碼</button><a class="secondary download" download="Worldshard_Deck.txt" href="data:text/plain;charset=utf-8,'+encodeURIComponent(code)+'">下載文字檔</a>':
      '<button class="primary" data-apply-import>匯入牌組</button><label class="deck-file">選取文字檔 <input type="file" id="deck-file" accept=".txt,text/plain"></label>')+'</div>';
}
function openDialog(name){
  dialog.dataset.view=name;
  let body='';
  if(name==='decks')body=templateDecks();
  if(name==='builder')body=templateBuilder();
  if(name==='import' || name==='export')body=templateTransfer(name==='export');
  if(name==='rules')body='<div class="dialog-heading"><span class="micro-label">平衡試玩版 0.4 · 佈防更新</span><h2>遊戲規則</h2></div>'+
    '<section class="rules-tutorial"><h3>遊戲教學影片</h3>'+
    '<video controls playsinline preload="none" aria-label="Worldshard 0.4 中文遊戲教學" poster="'+tutorialPoster+'" src="'+tutorialVideo+'">'+
    '你的瀏覽器未能播放影片。<a href="'+tutorialVideo+'">開啟教學影片</a></video></section>'+
    '<div class="rule-list">'+playedRows.map(([name,content])=>'<section><h3>'+name+'</h3><p>'+content+'</p></section>').join('')+'</div>';
  dialog.innerHTML='<button class="close ghost" data-close aria-label="關閉">×</button>'+body;
  dialog.querySelector('.dialog-heading h2').id='dialog-title';
  if(!dialog.open)dialog.showModal();
  if(name==='builder')dialog.querySelector('.deck-list').scrollTop=catalogScroll;
  dialog.scrollTop=0;
}
function retainCatalogScroll(){
  catalogScroll=dialog.querySelector('.deck-list').scrollTop;
}
async function copyDeckCode(){
  const input=dialog.querySelector('#deck-code');
  const message=dialog.querySelector('#transfer-message');
  try{
    await navigator.clipboard.writeText(input.value);
    message.textContent='已複製牌組碼。';
  }catch{
    input.focus();input.select();
    message.textContent='已選取牌組碼，可直接複製。';
  }
}
app.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled)return;
  const d=b.dataset;
  if('start' in d){requestNew(d.start);return;}
  if('resume' in d){resume();return;}
  if('reveal' in d){clearedGate=true;render();return;}
  if('autoMap' in d){
    while(game.phase==='setup'){
      const {id,i}=mapPlacement(game,game.active);
      setupPlace(game,id,i);
    }
    recordTransition('地圖設置完成');
    return;
  }
  if('commit' in d){finish();return;}
  if('cancel' in d){step=null;activeMode=null;render();return;}
  if('site' in d){onSite(Number(d.site));return;}
  if('piece' in d){onPiece(Number(d.piece));return;}
  if('hand' in d){
    handChoice=Number(d.hand);
    const player=game.players[game.active];
    const hand=game.phase==='setup'?player.locations:game.phase==='replace'?[game.replacement.card]:player.hand;
    inspectTarget('card',hand[handChoice]);
    step=null;
    activeMode=null;
    render();
    scrollPanelOnMobile('inspector');
    return;
  }
  if('mode' in d){
    activeMode=d.mode;
    step=planAction(game,handChoice,activeMode);
    if(step?.prompt)live.textContent=step.prompt;
    render();
    scrollPanelOnMobile('action');
    return;
  }
  if('option' in d)changeStep(step?.options?.[Number(d.option)]);
});
dialog.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled)return;
  const d=b.dataset;
  if('close' in d){dialog.close();return;}
  if('matchMode' in d){lobbyMode=d.matchMode;openDialog('decks');return;}
  if('launch' in d){dialog.close();launch(lobbyMode);return;}
  if('edit' in d){
    draftPlayer=Number(d.edit);
    const source=deckFor(draftPlayer);
    draft={name:'自訂牌組',deck:[...source.deck],locations:[...source.locations]};
    clearedDraft=null;
    filter='all';
    catalogFocus=draft.deck[0];
    catalogScroll=0;
    openDialog('builder');
    return;
  }
  if('backDecks' in d){openDialog('decks');return;}
  if('backBuilder' in d){openDialog('builder');return;}
  if('import' in d || 'export' in d){
    retainCatalogScroll();
    openDialog('import' in d?'import':'export');
    dialog.querySelector('#deck-code').focus();
    return;
  }
  if('copyCode' in d){copyDeckCode();return;}
  if('applyImport' in d){
    const result=readDeckCode(dialog.querySelector('#deck-code').value);
    if(!result){
      dialog.querySelector('#transfer-message').textContent='牌組碼無效。請核對卡牌名稱代碼、張數和 0.4 版本。';
      return;
    }
    draft=result;
    clearedDraft=null;
    openDialog('builder');
    return;
  }
  if('clearDeck' in d || 'undoClear' in d){
    retainCatalogScroll();
    if('clearDeck' in d){clearedDraft=draft;draft={name:draft.name,deck:[],locations:[]};}
    else{draft=clearedDraft;clearedDraft=null;}
    openDialog('builder');
    return;
  }
  if('filter' in d){
    filter=d.filter;
    const choices=catalogIds();
    if(!choices.includes(catalogFocus))catalogFocus=choices[0];
    catalogScroll=0;
    openDialog('builder');
    return;
  }
  if('saveDeck' in d && validDeck(draft)){
    config[draftPlayer]={preset:'custom',custom:draft};
    save(configKey,config);
    openDialog('decks');
    return;
  }
  const id=d.catalog ?? d.plus ?? d.minus;
  if(id){
    retainCatalogScroll();
    catalogFocus=id;
    if(d.plus || d.minus){
      const pool=cards[id].type==='location'?draft.locations:draft.deck;
      if(d.plus)pool.push(id);else pool.splice(pool.indexOf(id),1);
      clearedDraft=null;
    }
    openDialog('builder');
    dialog.querySelector('[data-'+(d.plus?'plus':d.minus?'minus':'catalog')+'="'+id+'"]:not(:disabled)')?.focus({preventScroll:true});
  }
});
dialog.addEventListener('change',async e=>{
  const d=e.target.dataset;
  if('preset' in d){
    config[Number(d.preset)].preset=e.target.value;
    save(configKey,config);
    openDialog('decks');
    dialog.querySelector('[data-preset="'+d.preset+'"]')?.focus();
  }
  if(e.target.id==='deck-file' && e.target.files.length){
    const input=dialog.querySelector('#deck-code');
    const message=dialog.querySelector('#transfer-message');
    try{input.value=await e.target.files[0].text();message.textContent='文字檔已讀取。';}
    catch{message.textContent='未能讀取此文字檔。';}
  }
});
document.querySelectorAll('[data-dialog]').forEach(b=>b.addEventListener('click',()=>{
  lobbyMode=null;
  openDialog(b.dataset.dialog);
}));
document.getElementById('brand').addEventListener('click',openStart);
document.getElementById('newgame').addEventListener('click',()=>requestNew());
render();
