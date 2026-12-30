(()=>{
'use strict';

const PIZZA_URL='./data/pizza-plays.json';
const CRYPTO_URL='./data/crypto-specials.json';
const PIZZA_ID='runnerPizzaF6';
const CRYPTO_ID='runnerCryptoF7';
const MEAT_ID='runnerSeasonPreviewF6';
const PREF_ID='runnerPreferencesF6';
const PIZZA_PANEL='runnerPizzaWorkspace';
const CRYPTO_PANEL='runnerCryptoWorkspace';
const STYLE_ID='runnerSpecialDesksStyle';
// Compatibility paths, IDs and saved review depth follow the daily web workflow.
// Its public destination is Meat Desk; Crypto Specials now opens the PDF library.
const CRYPTO_ANALYSIS_MODE_KEY='bettingEdge.preferences.cryptoSpecialsAnalysisMode';
let pizza=null,crypto=null,lastDoc=null,observer=null;

function appDoc(){
  try{
    const core=document.getElementById('core');
    const app=core?.contentDocument?.getElementById('app');
    return app?.contentDocument||null;
  }catch{return null}
}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function safeUrl(v){
  try{const u=new URL(String(v||''),location.href);return /^https?:$/.test(u.protocol)?u.href:''}catch{return ''}
}
function cryptoAnalysisModeLabel(){
  let value='basic_readthrough';
  try{value=localStorage.getItem(CRYPTO_ANALYSIS_MODE_KEY)||'basic_readthrough'}catch{}
  return ({basic_readthrough:'BASIC READ-THROUGH',in_depth_report:'IN-DEPTH REPORT',god_mode:'GOD MODE'})[value]||'BASIC READ-THROUGH';
}
function publishedModeLabel(){
  const value=String(crypto?.board?.analysisMode||crypto?.dailyPolicy?.analysisMode||'').toLowerCase();
  return ({basic_readthrough:'BASIC READ-THROUGH',in_depth_report:'IN-DEPTH REPORT',god_mode:'GOD MODE'})[value]||cryptoAnalysisModeLabel();
}
function meatCurrent(data,now=Date.now()){
  const b=data?.board;
  if(b?.status!=='PUBLISHED'||!Array.isArray(b.cards))return false;
  const issued=Date.parse(b.publishedAt||b.analyzedAt);
  if(!Number.isFinite(issued)||issued>now)return false;
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'});
  return date.format(now)===b.analysisDate&&date.format(issued)===b.analysisDate;
}
function cryptoButtonMessage(){
  if(!meatCurrent(crypto))return 'NO CURRENT EDITION // PRESS [F7] TO OPEN';
  const sourceCount=crypto?.source?.url?1:(Array.isArray(crypto?.items)?crypto.items.length:0);
  const cardCount=Array.isArray(crypto?.board?.cards)?crypto.board.cards.filter(x=>String(x?.status||'').toUpperCase()!=='PASS').length:0;
  const cardText=cardCount?` // ${cardCount} LIVE CARD${cardCount===1?'':'S'}`:'';
  return `${sourceCount} WEB SOURCE${sourceCount===1?'':'S'} // ${publishedModeLabel()}${cardText}&nbsp;&nbsp; // &nbsp;&nbsp;PRESS [F7] TO OPEN`;
}
function pizzaFreshness(data,now=Date.now()){
  const issued=Date.parse(data?.source?.reportTs||'');
  const status=String(data?.status||'').toUpperCase();
  if(!Number.isFinite(issued)||issued>now||!['PLAY','NO_PLAY'].includes(status))return 'UNVERIFIED';
  const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
  if(day(issued)!==day(now))return 'STALE';
  if(status==='PLAY'){
    const start=Date.parse(data?.play?.feed?.eventDate||'');
    if(!Number.isFinite(start)||start<=issued)return 'UNVERIFIED';
    if(start<=now)return 'CLOSED';
  }
  return 'CURRENT';
}
function pizzaButtonMessage(){
  if(pizzaFreshness(pizza)!=='CURRENT')return 'LOU TWO SLICE // NO CURRENT PLAY&nbsp;&nbsp; // &nbsp;&nbsp;PRESS [F5] TO OPEN';
  if(String(pizza?.status||'').toUpperCase()==='PLAY'&&pizza?.play)return `LOU TWO SLICE // 1 COMPELLED VIGSCOPE CARD&nbsp;&nbsp; // &nbsp;&nbsp;PRESS [F5] TO OPEN`;
  return `LOU TWO SLICE // OVEN CLOSED&nbsp;&nbsp; // &nbsp;&nbsp;PRESS [F5] TO OPEN`;
}
function closeSpecial(d){
  d.body.classList.remove('runnerPizzaLoaded','runnerCryptoLoaded');
  d.getElementById(PIZZA_ID)?.classList.remove('active');
  d.getElementById(CRYPTO_ID)?.classList.remove('active');
}
function closeAllDesks(d){
  closeSpecial(d);
  d.body.classList.remove('runnerSeasonPreviewsLoaded','runnerSyndicateLoaded','runnerPreferencesLoaded');
  d.getElementById(MEAT_ID)?.classList.remove('active');
  d.getElementById(PREF_ID)?.classList.remove('active');
}
function ensureStyle(d){
  if(d.getElementById(STYLE_ID))return;
  const s=d.createElement('style');s.id=STYLE_ID;s.textContent=`
    #${PIZZA_ID},#${CRYPTO_ID},#${MEAT_ID}{grid-column:1/-1!important;display:grid!important;place-items:center!important;gap:7px!important;padding:10px 8px!important}
    #runnerSyndicateF5{box-shadow:inset 0 0 0 1px rgba(255,232,145,.10),0 0 12px rgba(216,173,56,.18),0 0 26px rgba(216,173,56,.08)!important;text-shadow:0 0 7px rgba(255,216,106,.34),0 0 14px rgba(255,216,106,.14)!important}
    #runnerSyndicateF5:hover,#runnerSyndicateF5.loaded{box-shadow:inset 0 0 0 1px rgba(255,240,170,.16),0 0 16px rgba(255,210,80,.26),0 0 30px rgba(255,210,80,.12)!important;text-shadow:0 0 8px rgba(255,225,125,.42),0 0 16px rgba(255,216,106,.18)!important}
    #${PIZZA_ID}{border-color:#c97035!important;color:#ffd7a3!important;background:#100704!important;box-shadow:inset 0 0 0 1px rgba(255,166,80,.05),0 0 10px rgba(220,105,35,.08)!important}
    #${PIZZA_ID}:hover,#${PIZZA_ID}.active{border-color:#ff9a49!important;color:#fff0c9!important;background:#1a0a04!important}
    #${CRYPTO_ID}{border-color:#9b5b50!important;color:#ffd0bb!important;background:#0a0505!important;box-shadow:inset 0 0 0 1px rgba(255,157,130,.05),0 0 10px rgba(180,94,70,.08)!important}
    #${CRYPTO_ID}:hover,#${CRYPTO_ID}.active{border-color:#ed9179!important;color:#ffe2d8!important;background:#140706!important;box-shadow:inset 0 0 0 1px rgba(255,184,165,.08),0 0 15px rgba(255,129,94,.16)!important}
    .specialMain{display:block;font-size:inherit}.specialMessage{display:block;font-size:8px;font-weight:900;letter-spacing:.11em;line-height:1.35}.pizzaMessage{color:#c98a59}.cryptoMessage{color:#c88f80}
    #${PIZZA_PANEL},#${CRYPTO_PANEL}{display:none;margin:0 10px 16px;padding:14px;min-height:65vh;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
    #${PIZZA_PANEL}{--deskAccent:#ff9a49;--deskAccentSoft:#c98a59;--deskLine:#75421f;border:1px solid #75421f;background:radial-gradient(circle at 50% -18%,rgba(183,76,24,.22),transparent 46%),linear-gradient(180deg,#100703,#030303);color:#ecd8c4;box-shadow:inset 0 0 30px rgba(255,137,55,.025),0 0 18px rgba(172,73,24,.08)}
    #${CRYPTO_PANEL}{--deskAccent:#ed9179;--deskAccentSoft:#c88f80;--deskLine:#70473c;border:1px solid #70473c;background:radial-gradient(circle at 50% -18%,rgba(184,89,63,.16),transparent 44%),linear-gradient(180deg,#0d0705,#060302 58%,#040201);color:#f6ded8;box-shadow:inset 0 0 30px rgba(222,119,91,.03),0 0 18px rgba(164,81,58,.08);font-size:18px}
    body.runnerPizzaLoaded .top,body.runnerCryptoLoaded .top{display:none!important}
    body.runnerPizzaLoaded .runnerNavPad,body.runnerCryptoLoaded .runnerNavPad{padding-top:8px!important;padding-bottom:0!important;margin-top:0!important}
    body.runnerPizzaLoaded .runnerNavPad .tabs>.btn:not(#${PIZZA_ID}){display:none!important}
    body.runnerCryptoLoaded .runnerNavPad .tabs>.btn:not(#${CRYPTO_ID}){display:none!important}
    body.runnerPizzaLoaded #${PIZZA_PANEL},body.runnerCryptoLoaded #${CRYPTO_PANEL}{display:block!important;margin-top:0!important}
    body.runnerPizzaLoaded #${PIZZA_PANEL}~*,body.runnerCryptoLoaded #${CRYPTO_PANEL}~*{display:none!important}
    .specialHead{display:flex;align-items:center;min-height:44px;margin:0 0 13px;padding:9px 11px;border:1px solid var(--deskLine);background:linear-gradient(180deg,color-mix(in srgb,var(--deskAccent) 8%,#070707),#030305);box-shadow:inset 3px 0 0 color-mix(in srgb,var(--deskAccent) 70%,transparent),0 0 14px color-mix(in srgb,var(--deskAccent) 7%,transparent)}.specialBadge{border:0!important;background:transparent!important;padding:0!important;color:var(--deskAccent)!important;font-size:11px!important;font-weight:950;letter-spacing:.10em;line-height:1.45}.pizzaBadge,.cryptoBadge{color:var(--deskAccent)!important}
    .specialShelf{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-top:12px}.specialCard{min-height:150px;border:1px solid rgba(255,255,255,.13);background:rgba(0,0,0,.20);padding:14px;display:grid;align-content:center;gap:8px}.specialIcon{font-size:36px}.specialCard b{font-size:13px;letter-spacing:.06em}.specialCard span{font-size:9px;line-height:1.5;color:#9e9691}.specialEmpty{margin-top:16px;border:1px dashed rgba(255,255,255,.25);padding:26px 16px;text-align:center}.specialEmpty strong{display:block;font-size:14px;letter-spacing:.08em}.specialEmpty span{display:block;margin-top:8px;color:#938b87;font-size:9px;line-height:1.55}
    .pizzaBoard{display:grid;grid-template-columns:1fr;gap:12px;margin-top:12px}.pizzaPick{position:relative;border:2px solid #a95625;border-left:5px solid #ff8c3a;background:linear-gradient(180deg,#130904,#080402);padding:16px;box-shadow:inset 0 0 0 1px rgba(255,166,80,.04),0 0 18px rgba(178,72,18,.10);font-size:17px}.pizzaPickHead{display:flex;justify-content:space-between;gap:18px;align-items:flex-start}.pizzaIdentity{min-width:0}.pizzaLouTag{display:inline-block;border:2px solid #ff9346;color:#ffd09a;background:#1b0a03;padding:6px 10px;font-size:14px;font-weight:950;letter-spacing:.10em;box-shadow:0 0 11px rgba(255,140,58,.14)}.pizzaPick h3{margin:10px 0 0;color:#fff0dc;font-size:24px;line-height:1.2;letter-spacing:.04em;text-transform:uppercase}.pizzaSourceState{text-align:right;min-width:190px}.pizzaSourceState small{display:block;color:#9d6f52;font-size:11px;font-weight:950;letter-spacing:.11em;margin-bottom:5px}.pizzaSourceState strong{display:block;color:#ffb36f;font-size:20px;font-weight:950;letter-spacing:.08em}.pizzaSourceState span{display:block;margin-top:5px;color:#a47d65;font-size:10px;font-weight:900;letter-spacing:.06em}.pizzaMarketStrip{margin-top:14px;background:#090402;border:1px solid #7e3f1e;padding:13px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.pizzaMarketCell{min-width:0}.pizzaMarketCell small{display:block;color:#9a6c4f;font-size:11px;font-weight:950;letter-spacing:.10em;margin-bottom:6px}.pizzaMarketCell strong{display:block;color:#ffe5c7;font-size:20px;font-weight:950;line-height:1.35;overflow-wrap:anywhere}.pizzaMarketCell.target strong{color:#ffc17f}.pizzaMarketCell.edge strong{color:#ffad62}.pizzaEventMeta{display:flex;flex-wrap:wrap;gap:8px 18px;margin-top:10px;padding:10px 12px;border:1px solid #4c2817;background:#080403;color:#c9a991;font-size:13px;font-weight:800;line-height:1.5;letter-spacing:.025em}.pizzaEventMeta b{color:#ffb16a;font-size:10px;letter-spacing:.09em}.pizzaExplainGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:11px}.pizzaExplain{border:1px solid #55301d;background:#0b0503;padding:12px;min-height:118px}.pizzaExplain small{display:block;color:#ff9d54;font-size:11px;font-weight:950;letter-spacing:.11em;margin-bottom:8px}.pizzaExplain strong{display:block;color:#dcc1ac;font-size:15px;font-weight:800;line-height:1.5}.pizzaExplain.lou{border-color:#8f4721;background:#100603}.pizzaExplain.lou strong{color:#ffe0bd}.pizzaExplain.watch{border-color:#6d3624}.pizzaExplain.watch small{color:#e58a5c}.pizzaSourceNote{margin-top:10px;color:#906e59;font-size:11px;line-height:1.5;letter-spacing:.025em}.pizzaSourceNote b{color:#c98b61}.pizzaTimestamp{margin-top:10px;text-align:right;color:#765442;font-size:10px;font-weight:900;letter-spacing:.08em}
    .cryptoSourceBar{display:grid;grid-template-columns:minmax(0,1.35fr) repeat(3,minmax(110px,.65fr));gap:0;margin-top:11px;border:1px solid #5d3b31;background:linear-gradient(180deg,#140b08,#0b0605)}.cryptoSourceCell{border:0;border-left:1px solid #442d27;background:transparent;padding:8px 10px;min-width:0}.cryptoSourceCell:first-child{border-left:0}.cryptoSourceCell small{display:block;color:#91736b;font-size:8px;font-weight:950;letter-spacing:.12em;margin-bottom:3px}.cryptoSourceCell strong,.cryptoSourceCell a{display:block;color:#e5c8c0;font-size:11px;font-weight:950;line-height:1.3;letter-spacing:.04em;text-decoration:none;overflow-wrap:anywhere}.cryptoSourceCell a:hover{color:#fff}.cryptoSourceCell.cryptoNoVig strong{color:#ab8e86}
    .cryptoSummary{margin-top:9px;border-left:3px solid #bd725d;background:#100907;padding:9px 11px;color:#b79e97;font-size:11px;line-height:1.5;letter-spacing:.02em}.cryptoSummary b{color:#e8d5d0;letter-spacing:.08em}
    .cryptoBoard{display:grid;grid-template-columns:1fr;gap:11px;margin-top:12px}
    .cryptoPick{--status:#ed9179;position:relative;width:100%;border:1px solid #634841;border-left:4px solid var(--status);background:linear-gradient(180deg,#140a07,#0c0604);padding:13px 14px;box-shadow:inset 0 0 0 1px rgba(255,193,176,.018),0 0 10px rgba(0,0,0,.22);font-size:16px}
    .cryptoPick[data-status="PLAY"]{--status:#58ff88}.cryptoPick[data-status="WAIT"]{--status:#5edcff}.cryptoPick[data-status="WATCH"]{--status:#ffd36b}.cryptoPick[data-status="PASS"]{--status:#ff738a}
    .cryptoTopLine{display:flex;justify-content:space-between;align-items:center;gap:12px}.cryptoStatusTag{display:inline-block;border:1px solid var(--status);color:var(--status);background:color-mix(in srgb,var(--status) 6%,#0b0503);padding:5px 10px;font-size:14px;font-weight:950;letter-spacing:.11em;box-shadow:0 0 9px color-mix(in srgb,var(--status) 14%,transparent)}.cryptoGrade{color:#b39c96;font-size:10px;font-weight:950;letter-spacing:.12em;white-space:nowrap}.cryptoGrade b{color:#e9d6d1;font-size:13px;margin-left:4px}.cryptoPick h3{margin:9px 0 0;color:#f8f1ef;font-size:22px;line-height:1.18;letter-spacing:.045em;text-transform:uppercase}.cryptoMarket{margin-top:5px;color:#a48c85;font-size:12px;font-weight:900;letter-spacing:.075em}
    .cryptoValueStrip{margin-top:12px;background:#100704;border:1px solid #724c41;padding:10px 11px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.cryptoValueCell{min-width:0}.cryptoValueCell small{display:block;color:#8b746e;font-size:9px;font-weight:950;letter-spacing:.11em;margin-bottom:5px}.cryptoValueCell strong{display:block;color:#f5eae7;font-size:21px;font-weight:950;line-height:1.2;overflow-wrap:anywhere}.cryptoValueCell.fair strong{color:#dfc8c1}.cryptoValueCell.target strong{color:var(--status)}
    .cryptoActionLine{margin-top:8px;display:flex;align-items:center;gap:9px;border-left:3px solid var(--status);background:color-mix(in srgb,var(--status) 4%,#110907);padding:8px 10px;color:#d5c3be;font-size:12px;font-weight:900;letter-spacing:.055em}.cryptoActionLine b{color:var(--status);font-size:13px;letter-spacing:.08em}.cryptoActionLine span{color:#a7908a}
    .cryptoEventMeta{display:flex;flex-wrap:wrap;gap:5px 14px;margin-top:8px;padding:7px 1px 0;border:0;border-top:1px solid #372722;background:transparent;color:#9f8e89;font-size:11px;font-weight:800;line-height:1.4;letter-spacing:.025em}.cryptoEventMeta span{white-space:normal}.cryptoEventMeta b{color:#bfa8a1;font-size:9px;letter-spacing:.08em}.cryptoEventMeta .eventStart{color:#d5c5c0}.cryptoEventMeta .eventStart b{color:var(--status)}
    .cryptoWhy{margin-top:9px;padding:0 1px;color:#c2b3af;font-size:14px;line-height:1.5}.cryptoWhy b{display:block;margin-bottom:3px;color:var(--status);font-size:10px;letter-spacing:.10em}.cryptoSourceNote{margin-top:8px;color:#7d6e6a;font-size:10px;line-height:1.4;letter-spacing:.025em}.cryptoSourceNote b{color:#9f8f8b}.cryptoAnalysisBtn{width:100%;margin-top:9px;font:inherit;font-size:11px;font-weight:950;padding:8px 10px;background:#140b08;color:#e6b9ac;border:1px solid #865345;cursor:pointer;letter-spacing:.075em}.cryptoAnalysisBtn:hover{border-color:#d58a75;color:#ffe2d8}
    .cryptoDetail{margin-top:8px;border:1px dotted #64463e;background:#0a0503;padding:10px;display:none;color:#ad9a95;font-size:13px;line-height:1.5}.cryptoDetail.open{display:block}.cryptoDetailFull{padding:1px 2px 10px;border-bottom:1px solid #372722;margin-bottom:9px}.cryptoDetailFull small{display:block;color:#937f79;font-size:9px;font-weight:950;letter-spacing:.11em;margin-bottom:5px}.cryptoDetailFull p{margin:0;color:#c4b4b0;font-size:13px;line-height:1.55}.cryptoDetailGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.cryptoDetailCell{border:1px solid #372723;background:#100806;padding:8px}.cryptoDetailCell small{display:block;color:#7f6e69;font-size:9px;font-weight:950;letter-spacing:.10em;margin-bottom:4px}.cryptoDetailCell strong{display:block;color:#d2c0bb;font-size:12px;line-height:1.4}
    .cryptoPasses{margin-top:12px;border:1px solid rgba(143,91,76,.30);background:rgba(18,9,6,.60)}.cryptoPasses summary{cursor:pointer;list-style:none;padding:9px 11px;color:#b39890;font-size:11px;font-weight:950;letter-spacing:.11em}.cryptoPasses summary::-webkit-details-marker{display:none}.cryptoPasses[open] summary{border-bottom:1px solid rgba(143,91,76,.24)}.cryptoPassList{display:grid;gap:7px;padding:9px}.cryptoPass{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;border-left:3px solid #ff738a;background:#0d0807;padding:9px}.cryptoPass strong{color:#c7b8b4;font-size:13px;letter-spacing:.05em}.cryptoPass span{display:block;margin-top:3px;color:#8d7e7a;font-size:11px;line-height:1.4}.cryptoPass b{color:#ff8295;font-size:11px;letter-spacing:.08em}.cryptoTimestamp{margin-top:10px;text-align:right;color:#7e6b66;font-size:10px;font-weight:900;letter-spacing:.08em}
    @media(max-width:900px){.pizzaMarketStrip{grid-template-columns:repeat(2,minmax(0,1fr))}.pizzaExplainGrid{grid-template-columns:1fr}.cryptoDetailGrid{grid-template-columns:1fr}}
    @media(max-width:720px){#${PIZZA_PANEL},#${CRYPTO_PANEL}{margin-left:7px;margin-right:7px;padding:10px}.specialShelf{grid-template-columns:1fr}.cryptoSourceBar{grid-template-columns:1fr 1fr}.cryptoSourceCell:nth-child(3){border-left:0;border-top:1px solid #442d27}.cryptoSourceCell:nth-child(4){border-top:1px solid #442d27}}
    @media(max-width:560px){.pizzaPickHead{display:block}.pizzaSourceState{text-align:left;min-width:0;margin-top:11px}.pizzaMarketStrip{grid-template-columns:1fr}.pizzaPick h3{font-size:21px}.pizzaMarketCell strong{font-size:18px}.pizzaExplain strong{font-size:14px}.cryptoPick{padding:12px 11px}.cryptoPick h3{font-size:20px}.cryptoStatusTag{font-size:13px}.cryptoGrade{font-size:9px}.cryptoGrade b{font-size:12px}.cryptoValueStrip{padding:8px;gap:4px}.cryptoValueCell small{font-size:8px}.cryptoValueCell strong{font-size:17px}.cryptoActionLine{display:block;font-size:11px}.cryptoActionLine span{display:block;margin-top:3px}.cryptoEventMeta{font-size:10px}.cryptoWhy{font-size:13px}.cryptoSourceBar{grid-template-columns:1fr}.cryptoSourceCell,.cryptoSourceCell:nth-child(3),.cryptoSourceCell:nth-child(4){border-left:0;border-top:1px solid #442d27}.cryptoSourceCell:first-child{border-top:0}}

    .deskSectionBar{display:flex;align-items:center;gap:10px;margin:14px 0 9px;color:var(--deskAccent);font-size:10px;font-weight:950;letter-spacing:.12em;line-height:1.35;text-transform:uppercase}.deskSectionBar b{white-space:nowrap}.deskSectionBar span{margin-left:auto;color:var(--deskAccentSoft);font-size:8px;letter-spacing:.08em;text-align:right;order:2}.deskSectionBar:after{content:"";height:1px;flex:1 1 70px;order:1;background:linear-gradient(90deg,color-mix(in srgb,var(--deskAccent) 55%,transparent),transparent)}
    .pizzaPick{border-color:#a85d2b!important;border-left-color:var(--deskAccent)!important;box-shadow:inset 0 0 0 1px rgba(255,174,98,.045),inset 0 -28px 45px rgba(0,0,0,.14),0 0 25px rgba(203,88,28,.12)!important}.pizzaMarketStrip,.pizzaExplain,.pizzaEventMeta{box-shadow:inset 0 0 15px rgba(255,132,49,.018)}.pizzaLouTag{box-shadow:0 0 15px rgba(255,140,58,.18)!important}.pizzaPick h3{font-size:clamp(24px,3vw,31px)!important}
    .cryptoSourceBar{margin-top:0!important}.cryptoBoard{margin-top:0!important}.cryptoPick{box-shadow:inset 0 0 0 1px rgba(255,193,176,.02),inset 0 -22px 38px rgba(0,0,0,.10),0 0 15px rgba(166,92,72,.07)!important}
    .cryptoPick{box-sizing:border-box;min-width:0}.cryptoTopLine{flex-wrap:wrap}.cryptoPick h3,.cryptoMarket{overflow-wrap:anywhere}
    .cryptoValueStrip{align-items:start;gap:12px}.cryptoValueCell strong{font-variant-numeric:tabular-nums;line-height:1.3}.cryptoValueCell .cryptoPriceLabel{display:block;margin-top:5px;color:#bfa8a1;font-size:12px;font-weight:700;line-height:1.45;overflow-wrap:anywhere}.cryptoValueCell strong.cryptoPriceText{font-size:14px;font-weight:700;line-height:1.5}
    .cryptoPriceReferences{margin-top:8px;padding:0 1px;color:#bfa8a1;font-size:13px;line-height:1.5;overflow-wrap:anywhere}.cryptoPriceReferences b{color:#d2bab3;font-size:12px;letter-spacing:.04em}
    .cryptoActionLine{flex-wrap:wrap;align-items:baseline;gap:5px 12px;line-height:1.5;overflow-wrap:anywhere}.cryptoEventMeta{gap:8px 16px;line-height:1.5}.cryptoEventMeta span{min-width:0;max-width:100%;overflow-wrap:anywhere}.cryptoEventMeta .eventStart{flex-basis:100%}
    .cryptoAnalysisBtn{min-height:44px}.cryptoDetail{padding:12px;overflow-wrap:anywhere}.cryptoDetailCell{min-width:0}.cryptoSourceNote{overflow-wrap:anywhere}
    @media(max-width:560px){.cryptoValueStrip{gap:8px}.cryptoValueCell small{font-size:10px}.cryptoValueCell .cryptoPriceLabel{font-size:12px}.cryptoActionLine span{margin-top:0}}
    @media(max-width:720px){#${PIZZA_PANEL},#${CRYPTO_PANEL}{margin-left:7px;margin-right:7px;padding:11px}.specialHead{min-height:42px;padding:8px 9px;margin-bottom:11px}.deskSectionBar{margin-top:12px}.deskSectionBar span{display:none}.pizzaPick h3{font-size:24px!important}}

    #${PIZZA_PANEL}{min-height:0}
    .pizzaCompact{margin-top:0;gap:0}.pizzaCompact .pizzaPick{box-sizing:border-box;min-width:0;padding:16px;font-size:16px}
    .pizzaCompact .pizzaPickHead{display:flex;gap:14px;align-items:flex-start}.pizzaCompact .pizzaIdentity{flex:1;min-width:0}
    .pizzaCompact .pizzaLouTag{border:0;background:transparent;padding:0;font-size:11px;letter-spacing:.08em;box-shadow:none!important;color:#d59665}
    .pizzaCompact .pizzaPick h3{margin:7px 0 0;font-size:24px!important;line-height:1.25;overflow-wrap:anywhere}
    .pizzaMarketLabel{margin-top:5px;color:#c5a38b;font-size:13px;text-transform:capitalize;line-height:1.4}
    .pizzaCompact .pizzaSourceState{min-width:0;margin:0;text-align:right}.pizzaCompact .pizzaSourceState strong{border:1px solid #ad6631;padding:5px 8px;font-size:13px;letter-spacing:.06em}.pizzaCompact .pizzaSourceState span{font-size:9px;white-space:nowrap}
    .pizzaCompact .pizzaEventMeta{margin-top:12px;padding:0 0 10px;border:0;border-bottom:1px solid #4c2817;background:transparent;font-size:12px;font-weight:600;gap:5px 14px;box-shadow:none;overflow-wrap:anywhere}.pizzaStart{color:#f0cba8}
    .pizzaCompact .pizzaMarketStrip{display:flex;flex-wrap:wrap;gap:10px 30px;padding:0;margin-top:12px;border:0;background:transparent;box-shadow:none}
    .pizzaCompact .pizzaMarketCell small{font-size:10px;margin-bottom:4px}.pizzaCompact .pizzaMarketCell strong{font-size:24px;line-height:1.25}
    .pizzaBrief{margin-top:14px}.pizzaBrief small{display:block;margin-bottom:4px;color:#f1a366;font-size:10px;font-weight:900;letter-spacing:.08em}.pizzaBrief p{margin:0;color:#ecd3bd;font-size:15px;line-height:1.5;overflow-wrap:anywhere}
    .pizzaCaution{padding-top:11px;border-top:1px solid #442617}.pizzaCaution p{color:#c4a58f;font-size:13px}
    .pizzaDetails{margin-top:14px;border-top:1px solid #5c341d}.pizzaDetails summary{display:flex;align-items:center;gap:8px;min-height:44px;cursor:pointer;list-style:none;color:#dfa779;font-size:11px;font-weight:900;letter-spacing:.07em}.pizzaDetails summary::-webkit-details-marker{display:none}.pizzaDetails summary:before{content:'+';font-size:16px}.pizzaDetails[open] summary:before{content:'−'}.pizzaDetails summary:focus-visible{outline:2px solid #ffb36f;outline-offset:2px}
    .pizzaDetailBody{padding:2px 0 10px}.pizzaDetailRow{margin-bottom:14px;overflow-wrap:anywhere}.pizzaDetailRow:last-child{margin-bottom:0}.pizzaDetailRow small{display:block;color:#cf9263;font-size:10px;font-weight:900;letter-spacing:.06em;text-transform:uppercase}.pizzaDetailRow p{margin:4px 0 0;color:#bfa08a;font-size:13px;line-height:1.55}
    .pizzaCompact .pizzaTimestamp{margin-top:1px;text-align:left;color:#ad8b72;font-size:9px;line-height:1.5}
    @media(max-width:560px){.pizzaCompact .pizzaPick{padding:12px}.pizzaCompact .pizzaPick h3{font-size:21px!important}.pizzaCompact .pizzaMarketCell strong{font-size:22px}.pizzaBrief p{font-size:14px}.pizzaCaution p{font-size:12px}.pizzaCompact .pizzaEventMeta{display:grid;font-size:11px}.pizzaCompact .pizzaSourceState span{font-size:8px}.pizzaCompact .pizzaMarketStrip{gap:10px 22px}}
    `;d.head.appendChild(s)
}
function itemCard(item,kind){
  const icon=kind==='pizza'?'🍕':'🔒';
  const title=esc(item?.title||item?.name||'UNTITLED');
  const meta=esc(item?.summary||item?.description||item?.type||'');
  const url=safeUrl(item?.url);
  const review=kind==='crypto'?`<span>REVIEW: ${esc(item?.status||'PENDING ANALYSIS')} // NEXT: ${esc(cryptoAnalysisModeLabel())}</span>`:'';
  return `<article class="specialCard"><div class="specialIcon">${icon}</div><b>${title}</b>${meta?`<span>${meta}</span>`:''}${review}${url?`<a href="${esc(url)}" target="_blank" rel="noopener" style="color:#8edfff;font-size:9px;font-weight:900;text-decoration:none">OPEN SOURCE PAGE</a>`:''}</article>`;
}
function displayDate(value){
  const text=String(value||'').trim();if(!text)return 'TODAY';
  const m=text.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return text.toUpperCase();
  const d=new Date(`${text}T12:00:00`);return d.toLocaleDateString('en-CA',{month:'short',day:'numeric',timeZone:'America/Vancouver'}).toUpperCase();
}
function ptDateTime(value){
  const d=new Date(String(value||''));if(!Number.isFinite(d.getTime()))return '';
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(d).toUpperCase();
}
function priceText(v){return globalThis.VigScopeOddsFormat?.text(String(v??'').trim())||String(v??'').trim()||'—'}
function pizzaHasValue(value){
  return !!String(value??'').trim()&&!/^(?:—|-|none|n\/a|no bet|no published fair-value note\.?|no additional caution was published on the source card\.?|the card remains live on the current (?:VigScope )?report\.?)$/i.test(String(value).trim());
}
function pizzaSentences(value){
  return String(value||'').trim().split(/(?<=[.!?])\s+(?=[A-Z])/).filter(s=>s&&!/\b[A-Z]+(?:_[A-Z]+)+\b/.test(s));
}
function pizzaExcerpt(value,limit=240){
  const sentence=pizzaSentences(value)[0]||'';
  if(sentence.length<=limit)return sentence;
  return sentence.slice(0,limit-1).replace(/\s+\S*$/,'').replace(/[,;:]$/,'')+'…';
}
function pizzaRead(play){
  const value=String(play?.whyThisOne||play?.lousRead||'')
    .replace(/^Highest-ranked live VigScope card after Lou's status-and-edge sort\.\s*/i,'')
    .replace(/^Lou[^.]*\.\s*/i,'');
  return pizzaExcerpt(value);
}
function pizzaCaution(play){
  const notes=[play?.watchOut,play?.vigScopeNote].filter(Boolean).join(' ');
  const sentences=pizzaSentences(notes);
  const recheck=sentences.find(s=>/^(?:confirm|recheck|wait for|verify)\b/i.test(s));
  const conflict=/Pinnacle[^.]*\bdisagree|unfavorable[^.]*Pinnacle/i.test(notes)?'Pinnacle disagrees with this selection.':'';
  const caution=[conflict,recheck?pizzaExcerpt(recheck,180):''].filter(Boolean).join(' ');
  return caution||pizzaExcerpt(play?.watchOut||play?.vigScopeNote,220);
}
function pizzaMarketLabel(play){
  const feed=play?.feed||{};
  const market=String(feed.market||({ml:'Moneyline',spread:'Spread',total:'Total',rl:'Run line',pl:'Puck line'})[feed.marketKey]||'').replace(/_/g,' ');
  const line=feed.line===null||feed.line===undefined?'':String(feed.line);
  return [market,line].filter(Boolean).join(' · ');
}
function pizzaDetailsHtml(play,data){
  const notes=play?.watchOut||play?.vigScopeNote;
  const rows=[
    ['Full read',play?.lousRead||play?.whyThisOne],
    [/market reference/i.test(play?.fair||'')?'Market reference':'Fair value',play?.fair],
    ['Published edge',play?.edge],
    ['Target price',play?.targetPrice],
    ['Movement',play?.movement],
    ['Full report notes',notes],
    ['Sources',play?.sourceNote]
  ].filter(([,value])=>pizzaHasValue(value));
  if(play?.vigScopeNote&&notes&&!String(notes).includes(play.vigScopeNote))rows.push(['VigScope note',play.vigScopeNote]);
  return `<details class="pizzaDetails"><summary>VIEW DETAILS</summary><div class="pizzaDetailBody">${rows.map(([label,value])=>`<div class="pizzaDetailRow"><small>${esc(label)}</small><p>${esc(priceText(value))}</p></div>`).join('')}<div class="pizzaDetailRow"><small>SOURCE CARD</small><p>${esc(data?.source?.reportLabel||'')} · Card ${Number(play?.sourceOrdinal)||1}</p></div></div></details>`;
}
function pizzaPanelHtml(data){
  const freshness=pizzaFreshness(data);
  if(freshness!=='CURRENT'){
    const issued=ptDateTime(data?.source?.reportTs);
    const reason=freshness==='STALE'?'The last Pizza issue belongs to an earlier betting day.':
      freshness==='CLOSED'?'The last Pizza game has started.':'A valid current Pizza issue could not be verified.';
    return `<div class="specialEmpty"><strong>NO CURRENT PIZZA PLAY</strong><span>${esc(reason)}${issued?` Last issued ${esc(issued)} PT.`:''} Waiting for a current published source card.</span></div>`;
  }
  const play=globalThis.VigScopeOddsFormat?globalThis.VigScopeOddsFormat.record(data?.play):data?.play;const source=data?.source||{};const live=String(data?.status||'').toUpperCase()==='PLAY'&&play;
  const reportLabel=esc(source.reportLabel||source.slot||'CURRENT REPORT');
  const badge=live?`ONE SLICE // ${reportLabel}`:`OVEN CLOSED // ${reportLabel}`;
  const head=`<div class="specialHead deskStatusRail pizzaHead"><div class="specialBadge pizzaBadge">${badge}</div></div>`;
  if(!live){return `${head}<div class="specialEmpty"><strong>LOU KEEPS THE DOUGH IN THE DRAWER</strong><span>${esc(data?.reason||'Every current VigScope card is PASS. No Pizza Play is forced.')}</span></div>`}
  const eventStart=ptDateTime(play?.feed?.eventDate);
  const event=String(play?.meta||'').split(/\s*\|\s*/).filter(part=>!/^\d{4}-\d{2}-\d{2}T/.test(part)).join(' · ');
  const market=pizzaMarketLabel(play),read=pizzaRead(play),caution=pizzaCaution(play);
  const target=priceText(play?.targetPrice),edge=priceText(play?.edge);
  const hasTarget=/[+\-−]\d{3,}/.test(target)&&pizzaHasValue(target);
  const numericEdge=edge.match(/^([+\-−]?\d+(?:\.\d+)?%\s*(?:point\s*)?EV)\b/i);
  const status=String(play?.vigScopeStatus||'').toUpperCase();
  return `<div class="pizzaBoard pizzaCompact"><article class="pizzaPick">
    <div class="pizzaPickHead"><div class="pizzaIdentity"><span class="pizzaLouTag">LOU TWO SLICE</span><h3>${esc(play?.title||'UNTITLED VIGSCOPE CARD')}</h3>${market?`<div class="pizzaMarketLabel">${esc(market)}</div>`:''}</div><div class="pizzaSourceState"><strong>${esc(status)}</strong>${status==='LEAN'||status==='WAIT'?'<span>OPINION ONLY</span>':''}</div></div>
    ${event||eventStart?`<div class="pizzaEventMeta">${event?`<span>${esc(event)}</span>`:''}${eventStart?`<span class="pizzaStart">${esc(eventStart)} PT</span>`:''}</div>`:''}
    <div class="pizzaMarketStrip"><div class="pizzaMarketCell"><small>${esc(play?.book||'BOOK PRICE')}</small><strong>${esc(priceText(play?.price))}</strong></div>${hasTarget?`<div class="pizzaMarketCell target"><small>PLAY TO</small><strong>${esc(target)}</strong></div>`:''}${numericEdge?`<div class="pizzaMarketCell edge"><small>PUBLISHED EDGE</small><strong>${esc(numericEdge[1])}</strong></div>`:''}</div>
    ${pizzaHasValue(read)?`<div class="pizzaBrief"><small>LOU'S READ</small><p>${esc(read)}</p></div>`:''}
    ${pizzaHasValue(caution)?`<div class="pizzaBrief pizzaCaution"><small>WATCH OUT</small><p>${esc(caution)}</p></div>`:''}
    ${pizzaDetailsHtml(play,data)}
    <div class="pizzaTimestamp">${reportLabel}${source.reportTs||data?.generatedAt?` · ISSUED ${esc(ptDateTime(source.reportTs||data.generatedAt))} PT`:''}</div>
  </article></div>`;
}
function fallbackEvent(card){
  const key=[card?.selection,card?.market].filter(Boolean).join(' ').toUpperCase();
  if(key.includes('CAMERON'))return {event:'MVPW-06 · UK VS USA',eventDate:'AUG 29, 2026',eventStartPt:'11:00 AM PT',venue:'BP PULSE LIVE · BIRMINGHAM'};
  if(key.includes('HRGOVIC')||key.includes('BERINCHYK')||key.includes('NOAKES'))return {event:'ITAUMA vs HRGOVIC',eventDate:'AUG 29, 2026',eventStartPt:'11:00 AM PT',venue:'THE O2 · LONDON'};
  if(key.includes('MARTINEZ')||key.includes('PLANTIC'))return {event:'PROBOXTV · MARTINEZ vs PLANTIC',eventDate:'AUG 29, 2026',eventStartPt:'2:30 PM PT',venue:'GALEN CENTER · LOS ANGELES'};
  return {};
}
function eventMetaHtml(card){
  const fallback=fallbackEvent(card);
  const event=card?.event||fallback.event||'';
  const date=card?.eventDate||fallback.eventDate||'';
  const start=card?.eventStartPt||fallback.eventStartPt||'';
  const venue=card?.venue||fallback.venue||'';
  const cells=[];
  if(event)cells.push(`<span><b>EVENT //</b> ${esc(event)}</span>`);
  if(date)cells.push(`<span><b>DATE //</b> ${esc(date)}</span>`);
  if(start)cells.push(`<span class="eventStart"><b>START //</b> ${esc(start)}</span>`);
  if(venue)cells.push(`<span><b>VENUE //</b> ${esc(venue)}</span>`);
  return cells.length?`<div class="cryptoEventMeta">${cells.join('')}</div>`:'';
}
function fairPriceText(card){
  const direct=String(card?.fairPrice||card?.fair||'').trim();if(direct)return direct;
  const text=[card?.priceNote,card?.movement].filter(Boolean).join(' · ');
  const m=text.match(/(?:NO-VIG|FAIR)\s*(~?\s*[+-]\d+(?:\.\d+)?)/i);
  return m?m[1].replace(/\s+/g,''):'—';
}
function observedPriceParts(value){
  const [primary,...references]=priceText(value).split(/\s+·\s+/);
  // Separate only an explicit leading quote; keep unfamiliar formats intact.
  const quote=primary.match(/^(.*?)\s*(~?[+\-−]\d{3,}(?:\.\d+)?)(?=\s|$)(.*)$/);
  if(!quote)return {price:primary,label:'',references:references.join(' · ')};
  return {price:quote[2],label:quote[1].trim(),references:[quote[3].trim(),...references].filter(Boolean).join(' · ')};
}
function targetPriceParts(value){
  const text=priceText(value),match=text.match(/^(~?[+\-−]\d{3,}(?:\.\d+)?)\s+(OR BETTER)$/i);
  return match?{price:match[1],label:match[2]}:{price:text,label:''};
}
function actionLineText(card,status){
  const action=String(card?.actionLabel||status).trim()||status;
  const target=priceText(card?.targetPrice);
  const parts=targetPriceParts(target);
  if(parts.label&&action.toUpperCase().endsWith(` ${parts.price.toUpperCase()}`))return `${action} ${parts.label}`;
  if(target!=='—'&&!action.toUpperCase().includes(target.toUpperCase()))return `${action} // ${target}`;
  return action;
}
function actionDecisionText(card,status,action){
  const decision=String(card?.decision||status).trim();
  const key=text=>text.toUpperCase().replace(/−/g,'-').replace(/\b(?:FOR|REQUIRE)\b/g,'').replace(/[·/]/g,' ').replace(/\s+/g,' ').trim();
  return decision.toUpperCase()===status||key(decision)===key(action)?'':decision;
}
function cryptoCardHtml(card,index){
  if(globalThis.VigScopeOddsFormat)card=globalThis.VigScopeOddsFormat.record(card);
  const status=String(card?.status||'WATCH').toUpperCase();
  const rank=String(card?.rank||'').toUpperCase();
  const detailId=`cryptoDetail${String(card?.id||index).replace(/[^a-zA-Z0-9_-]/g,'')}`;
  const gradeHtml=rank?`<span class="cryptoGrade">GRADE <b>${esc(rank)}</b></span>`:'';
  const observed=observedPriceParts(card?.observedPrice),target=targetPriceParts(card?.targetPrice);
  const action=actionLineText(card,status),decision=actionDecisionText(card,status,action);
  const reason=String(card?.statusReason||'').trim();
  return `<article class="cryptoPick" data-status="${esc(status)}">
    <div class="cryptoTopLine"><span class="cryptoStatusTag">${esc(status)}</span>${gradeHtml}</div>
    <h3>${esc(card?.selection||card?.title||'UNTITLED')}</h3>
    <div class="cryptoMarket">${esc(card?.market||'MARKET')}</div>
    <div class="cryptoValueStrip">
      <div class="cryptoValueCell"><small>CURRENT</small><strong${observed.price.length>24?' class="cryptoPriceText"':''}>${esc(observed.price)}</strong>${observed.label?`<span class="cryptoPriceLabel">${esc(observed.label)}</span>`:''}</div>
      <div class="cryptoValueCell fair"><small>FAIR</small><strong>${esc(fairPriceText(card))}</strong></div>
      <div class="cryptoValueCell target"><small>TARGET</small><strong${target.price.length>24?' class="cryptoPriceText"':''}>${esc(target.price)}</strong>${target.label?`<span class="cryptoPriceLabel">${esc(target.label)}</span>`:''}</div>
    </div>
    ${observed.references?`<div class="cryptoPriceReferences"><b>MARKET REFERENCES //</b> ${esc(observed.references)}</div>`:''}
    <div class="cryptoActionLine"><b>${esc(action)}</b>${decision?`<span>${esc(decision)}</span>`:''}</div>
    ${eventMetaHtml(card)}
    ${reason?`<div class="cryptoWhy"><b>WHY ${esc(status)}?</b>${esc(reason)}</div>`:''}
    <div class="cryptoSourceNote"><b>SOURCE //</b> ${esc(card?.sourceLabel||crypto?.source?.name||'WEB SOURCE')}</div>
    <button class="cryptoAnalysisBtn" type="button" data-crypto-detail="${esc(detailId)}">▶ VIEW ANALYSIS</button>
    <div id="${esc(detailId)}" class="cryptoDetail">
      <div class="cryptoDetailFull"><small>FULL RATIONALE</small><p>${esc(card?.rationale||'No published rationale.')}</p></div>
      <div class="cryptoDetailGrid">
        <div class="cryptoDetailCell"><small>MARKET MOVEMENT</small><strong>${esc(card?.movement||card?.marketStatus||'NO MOVEMENT NOTE')}</strong></div>
        <div class="cryptoDetailCell"><small>PRICE DISCIPLINE</small><strong>${esc(card?.priceNote||'NONE')}</strong></div>
        <div class="cryptoDetailCell"><small>FINAL CALL</small><strong>${esc(card?.decision||status)}</strong></div>
      </div>
    </div>
  </article>`;
}
function cryptoPanelHtml(data){
  if(!meatCurrent(data))return '<div class="specialEmpty"><strong>NO CURRENT EDITION</strong><span>Today’s Meat Desk review has not published yet. Previous cards have expired.</span></div>';
  const board=data?.board||{};const cards=Array.isArray(board.cards)?board.cards:[];
  const active=cards.filter(x=>String(x?.status||'').toUpperCase()!=='PASS');const passes=cards.filter(x=>String(x?.status||'').toUpperCase()==='PASS');
  const sourceUrl=safeUrl(data?.source?.url);const sourceName=esc(data?.source?.name||'WEB SOURCE');
  const date=displayDate(board.analysisDate);const mode=esc(({god_mode:'GOD MODE',in_depth_report:'IN-DEPTH REPORT',basic_readthrough:'BASIC READ-THROUGH'})[String(board.analysisMode||data?.dailyPolicy?.analysisMode||'').toLowerCase()]||publishedModeLabel());
  const badge=`${date} // ${active.length} CARD${active.length===1?'':'S'}`;
  const sourceHtml=sourceUrl?`<a href="${esc(sourceUrl)}" target="_blank" rel="noopener">${sourceName}</a>`:`<strong>${sourceName}</strong>`;
  const summary=esc(board.summary||'Daily source intelligence converted into ranked, price-aware specials.');
  const generated=esc(board.analyzedAt||board.publishedAt||'');
  const activeHtml=active.length?`<div class="cryptoBoard">${active.map(cryptoCardHtml).join('')}</div>`:`<div class="specialEmpty"><strong>NO LIVE SPECIALS</strong><span>The daily analysis completed without an actionable PLAY, WAIT or WATCH card.</span></div>`;
  const passHtml=passes.length?`<details class="cryptoPasses"><summary>PASS DESK // ${passes.length} INVESTIGATED + REJECTED</summary><div class="cryptoPassList">${passes.map(card=>`<div class="cryptoPass"><div><strong>${esc(card?.selection||card?.title||'PASS')}</strong><span>${esc(card?.rationale||card?.movement||'Rejected by the daily analysis.')}</span></div><b>PASS</b></div>`).join('')}</div></details>`:'';
  return `<div class="specialHead deskStatusRail cryptoHead"><div class="specialBadge cryptoBadge">${badge}</div></div>
    <div class="deskSectionBar"><b>INTELLIGENCE</b><span>SOURCE + MARKET PASS</span></div>
    <div class="cryptoSourceBar">
      <div class="cryptoSourceCell"><small>SOURCE 01 // ENTRY POINT</small>${sourceHtml}</div>
      <div class="cryptoSourceCell"><small>ANALYSIS</small><strong>LEVEL 3 · ${mode}</strong></div>
      <div class="cryptoSourceCell"><small>MARKET PASS</small><strong>BETTING EDGE</strong></div>
      <div class="cryptoSourceCell cryptoNoVig"><small>VIGSCOPE</small><strong>NOT INVOLVED</strong></div>
    </div>
    <div class="cryptoSummary"><b>DAILY READ //</b> ${summary}</div>
    <div class="deskSectionBar"><b>LIVE BOARD</b><span>${active.length} ACTIVE // ${passes.length} PASS</span></div>
    ${activeHtml}${passHtml}${generated?`<div class="cryptoTimestamp">ANALYZED ${generated} // AMERICA/VANCOUVER</div>`:''}`;
}
function panelHtml(kind,data){
  if(kind==='pizza')return pizzaPanelHtml(data||{});
  if(kind==='crypto'&&data?.board)return cryptoPanelHtml(data);
  const items=Array.isArray(data?.items)?data.items:[];
  const title='MEAT DESK';
  const desc='DAILY WEB INTELLIGENCE // SOURCE + MARKET ANALYSIS';
  const badge=`${items.length} WEB SOURCE${items.length===1?'':'S'} // ${cryptoAnalysisModeLabel()}`;
  const emptyTitle='NO WEB ANALYSIS PUBLISHED';
  const emptyText='Add one curated web-page URL here. New sources remain pending until an analysis is published.';
  return `<div class="specialHead deskStatusRail cryptoHead"><div class="specialBadge cryptoBadge">${badge}</div></div><div class="deskSectionBar"><b>SOURCE COLLECTION</b><span>CURATED WEB INTELLIGENCE</span></div>${items.length?`<div class="specialShelf">${items.map(x=>itemCard(x,kind)).join('')}</div>`:`<div class="specialEmpty"><strong>${emptyTitle}</strong><span>${emptyText}</span></div>`}`;
}
function bindCryptoDetails(d){
  const panel=d.getElementById(CRYPTO_PANEL);if(!panel||panel.dataset.detailBound==='1')return;panel.dataset.detailBound='1';
  panel.addEventListener('click',e=>{const b=e.target.closest?.('[data-crypto-detail]');if(!b)return;const id=b.dataset.cryptoDetail;const detail=id?d.getElementById(id):null;if(!detail)return;const open=detail.classList.toggle('open');b.textContent=open?'▼ HIDE ANALYSIS':'▶ VIEW ANALYSIS'});
}
function ensurePanel(d,id,kind,data){
  const tabs=d.querySelector('.runnerNavPad .tabs')||d.querySelector('.tabs');const nav=tabs?.parentElement;if(!nav)return null;
  let p=d.getElementById(id);if(!p){p=d.createElement('section');p.id=id;p.setAttribute('aria-label',kind==='pizza'?'Pizza Plays':'Meat Desk');nav.insertAdjacentElement('afterend',p)}
  const key=JSON.stringify([data||{},kind==='crypto'?[cryptoAnalysisModeLabel(),meatCurrent(data)]:pizzaFreshness(data)]);if(p.dataset.key!==key){p.dataset.key=key;p.innerHTML=panelHtml(kind,data);if(kind==='crypto')p.dataset.detailBound=''}if(kind==='crypto')bindCryptoDetails(d);return p;
}
function buttonHtml(key,title,msg,kind){return `<span class="specialMain"><b>[${key}]</b>&nbsp; ${title}</span><span class="specialMessage ${kind}Message">${msg}</span>`}
function ensureButtons(d){
  const tabs=d.querySelector('.runnerNavPad .tabs')||d.querySelector('.tabs');if(!tabs)return false;
  const meat=d.getElementById(MEAT_ID),pref=d.getElementById(PREF_ID),f5=d.getElementById('runnerSyndicateF5');if(!meat||!pref||!f5)return false;
  const board=d.getElementById('runnerBoardF1')||tabs.querySelector('.btn[data-view="board"]'),market=d.getElementById('runnerMarketF2')||tabs.querySelector('.btn[data-view="market"]'),history=d.getElementById('runnerHistoryF3')||tabs.querySelector('.btn[data-view="history"]'),engine=d.getElementById('runnerEngineF8')||tabs.querySelector('.btn[data-view="engine"]');
  ensureStyle(d);
  let p=d.getElementById(PIZZA_ID);if(!p){p=d.createElement('button');p.type='button';p.id=PIZZA_ID;p.className='btn'}
  if(p.dataset.specialDeskOpenBound!=='1'){p.dataset.specialDeskOpenBound='1';p.addEventListener('click',()=>{const open=!d.body.classList.contains('runnerPizzaLoaded');closeAllDesks(d);if(open){d.body.classList.add('runnerPizzaLoaded');p.classList.add('active');ensurePanel(d,PIZZA_PANEL,'pizza',pizza)}})}
  const pizzaHtml=buttonHtml('F5','🍕 PIZZA PLAYS 🍕',pizzaButtonMessage(),'pizza');if(p.innerHTML!==pizzaHtml)p.innerHTML=pizzaHtml;
  let c=d.getElementById(CRYPTO_ID);if(!c){c=d.createElement('button');c.type='button';c.id=CRYPTO_ID;c.className='btn'}
  if(c.dataset.specialDeskOpenBound!=='1'){c.dataset.specialDeskOpenBound='1';c.addEventListener('click',()=>{const open=!d.body.classList.contains('runnerCryptoLoaded');closeAllDesks(d);if(open){d.body.classList.add('runnerCryptoLoaded');c.classList.add('active');ensurePanel(d,CRYPTO_PANEL,'crypto',crypto)}})}
  const cryptoHtml=buttonHtml('F7','🥩 MEAT DESK 🥩',cryptoButtonMessage(),'crypto');if(c.innerHTML!==cryptoHtml)c.innerHTML=cryptoHtml;
  c.setAttribute('aria-label','Meat Desk');
  meat.setAttribute('aria-label','Crypto Specials');
  const ordered=[board,market,history,f5,p,meat,c,engine,pref].filter(Boolean),current=[...tabs.children].filter(node=>ordered.includes(node));
  if(current.length!==ordered.length||ordered.some((node,index)=>current[index]!==node))ordered.forEach(node=>tabs.appendChild(node));
  if(meat.dataset.specialDeskBound!=='1'){meat.dataset.specialDeskBound='1';meat.addEventListener('click',()=>closeSpecial(d))}
  if(pref.dataset.specialDeskBound!=='1'){pref.dataset.specialDeskBound='1';pref.addEventListener('click',()=>closeSpecial(d))}
  if(tabs.dataset.specialDeskCloseBound!=='1'){tabs.dataset.specialDeskCloseBound='1';tabs.addEventListener('click',e=>{const b=e.target.closest?.('.btn');if(b&&!['runnerPizzaF6','runnerCryptoF7','runnerSeasonPreviewF6'].includes(b.id))closeSpecial(d)})}
  ensurePanel(d,PIZZA_PANEL,'pizza',pizza);ensurePanel(d,CRYPTO_PANEL,'crypto',crypto);
  return true;
}
function bindKeys(d){
  const w=d.defaultView;if(!w||w.__specialDeskKeysBound)return;w.__specialDeskKeysBound=true;
  w.addEventListener('keydown',e=>{
    if(!['F5','F7'].includes(e.key))return;
    const target=e.target;if(target?.closest?.('input,select,textarea,[contenteditable="true"]'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='F5')d.getElementById(PIZZA_ID)?.click();
    if(e.key==='F7')d.getElementById(CRYPTO_ID)?.click();
  },true);
}
function attach(){
  const d=appDoc();if(!d?.body)return false;
  const nav=d.querySelector('.runnerNavPad');if(!nav)return false;
  if(d!==lastDoc){lastDoc=d;if(observer)observer.disconnect();bindKeys(d);observer=new MutationObserver(()=>requestAnimationFrame(()=>ensureButtons(d)));observer.observe(nav,{subtree:true,childList:true})}
  bindKeys(d);return ensureButtons(d);
}
let refreshing=false;
async function refreshDesks(){
 if(refreshing)return;
 refreshing=true;
 try{
 const [p,c]=await Promise.all([
  fetch(`${PIZZA_URL}?v=${Date.now()}`,{cache:'no-store',signal:AbortSignal.timeout(15000)}).then(r=>r.ok?r.json():null).catch(()=>null),
  fetch(`${CRYPTO_URL}?v=${Date.now()}`,{cache:'no-store',signal:AbortSignal.timeout(15000)}).then(r=>r.ok?r.json():null).catch(()=>null)
]);
 if(p)pizza=p;
 if(c)crypto=c;
 const d=appDoc();if(d)ensureButtons(d);
 }finally{refreshing=false}
}
refreshDesks();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDesks()});
setInterval(()=>{if(!document.hidden)refreshDesks()},120000);
let tries=0;const timer=setInterval(()=>{tries++;if(attach()||tries>250)clearInterval(timer)},40);
window.addEventListener('pageshow',()=>{const d=appDoc();if(d){bindKeys(d);ensureButtons(d)}});
})();

