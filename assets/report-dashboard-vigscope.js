(()=>{
  'use strict';

  const UI_CACHE_BUST=Date.now();

  // Apply the saved meter-presentation preference before the known-good
  // VigScope renderer boots so its existing query-parameter switch remains
  // the single rendering path.
  try{
    const saved=localStorage.getItem('bettingEdge.preferences.meterPresentation');
    const meter=saved==='rails'?'rails':saved==='blocks'?'blocks':null;
    if(meter){
      const url=new URL(location.href);
      if(url.searchParams.get('meters')!==meter){
        url.searchParams.set('meters',meter);
        history.replaceState(null,'',url.pathname+url.search+url.hash);
      }
    }
  }catch(e){}

  // New Meat Desk and Crypto Specials sources start with a lightweight review
  // unless the user has explicitly selected a deeper mode in Preferences.
  try{
    const defaults=[
      'bettingEdge.preferences.meatDeskAnalysisMode',
      'bettingEdge.preferences.cryptoSpecialsAnalysisMode'
    ];
    defaults.forEach(key=>{
      if(localStorage.getItem(key)===null)localStorage.setItem(key,'basic_readthrough');
    });
  }catch(e){}

  // Keep the full known-good VigScope implementation in the adjacent rollback
  // file, then apply these small presentation/intelligence overlays on top.
  const legacy=document.createElement('script');
  legacy.src=`./assets/report-dashboard-vigscope.js.old?b=${UI_CACHE_BUST}`;
  legacy.async=false;
  document.head.appendChild(legacy);

  // The framework owns the permanent Preferences shell, module registry and
  // safe local UI controls.
  const preferences=document.createElement('script');
  preferences.id='preferencesFrameworkLoader';
  preferences.src=`./assets/preferences-framework.js?v=7&b=${UI_CACHE_BUST}`;
  preferences.async=false;
  document.head.appendChild(preferences);

  // Card appearance is a separate terminal-only presentation preference.
  // Each card view is loaded from its own isolated stylesheet.
  const cardView=document.createElement('script');
  cardView.id='cardViewPreferenceLoader';
  cardView.src=`./assets/card-view-preference.js?v=3&b=${UI_CACHE_BUST}`;
  cardView.async=false;
  document.head.appendChild(cardView);

  // One local authority owns the visible main-menu order and function-key map.
  // It keeps F1 VigScope and TAB Preferences fixed while allowing the middle
  // items to be press-held and reordered without mutating the canonical DOM.
  const menuOrder=document.createElement('script');
  menuOrder.id='menuOrderControllerLoader';
  menuOrder.src=`./assets/menu-order-controller.js?v=1&b=${UI_CACHE_BUST}`;
  menuOrder.async=false;
  document.head.appendChild(menuOrder);

  // VigScope, Market, Bet History and Results share the menu-first/full-page
  // navigation shell. Results reuses the internal engine route at F8 so the
  // public navigation contract does not need a disruptive route migration.
  const primaryNav=document.createElement('script');
  primaryNav.id='primaryNavShellLoader';
  primaryNav.src=`./assets/primary-nav-shell.js?v=10&b=${UI_CACHE_BUST}`;
  primaryNav.async=false;
  document.head.appendChild(primaryNav);

  // runner.html starts the menu presentation in the head, before legacy content
  // can paint. Keep this compatibility loader for older cached shells only.
  if(!document.getElementById('menuHomeStyleLoader')){
    const menuHome=document.createElement('script');
    menuHome.id='menuHomeStyleLoader';
    menuHome.src=`./assets/menu-home-style.js?v=20261012-menu-7&b=${UI_CACHE_BUST}`;
    menuHome.async=false;
    document.head.appendChild(menuHome);
  }

  // One Value renderer owns the summaries, filters and complete archive.
  const valueAnalytics=document.createElement('script');
  valueAnalytics.id='valueAnalyticsLoader';
  valueAnalytics.src=`./assets/value-analytics.js?v=1&b=${UI_CACHE_BUST}`;
  valueAnalytics.async=false;
  document.head.appendChild(valueAnalytics);

  const guyValue=document.createElement('script');
  const guyValueStyle=document.createElement('link');
  guyValueStyle.rel='stylesheet';guyValueStyle.href=`./assets/guy-value.css?v=1&b=${UI_CACHE_BUST}`;
  document.head.appendChild(guyValueStyle);
  guyValue.id='guyValueLoader';
  guyValue.src=`./assets/guy-value.js?v=2&b=${UI_CACHE_BUST}`;
  guyValue.async=false;
  document.head.appendChild(guyValue);

  const guyDailyCall=document.createElement('script');
  const guyDailyCallStyle=document.createElement('link');
  guyDailyCallStyle.rel='stylesheet';guyDailyCallStyle.href=`./assets/guy-daily-call.css?v=1&b=${UI_CACHE_BUST}`;
  document.head.appendChild(guyDailyCallStyle);
  guyDailyCall.id='guyDailyCallLoader';
  guyDailyCall.src=`./assets/guy-daily-call.js?v=1&b=${UI_CACHE_BUST}`;
  guyDailyCall.async=false;
  document.head.appendChild(guyDailyCall);

  const resultsDesk=document.createElement('script');
  resultsDesk.id='resultsDeskUiLoader';
  resultsDesk.src=`./assets/results-value-desk-v2.js?v=3&b=${UI_CACHE_BUST}`;
  resultsDesk.async=false;
  document.head.appendChild(resultsDesk);

  // Preserve Bet History profit and the shared header bankroll updates.
  for(const src of ['./assets/f3-overall-profit.js','./assets/terminal-header-bankroll-sync.js']){
    const script=document.createElement('script');
    script.src=`${src}?b=${UI_CACHE_BUST}`;
    script.async=false;
    document.head.appendChild(script);
  }

  // Install Pizza and the Meat Desk daily web board before Crypto binds F6. The final
  // menu order is F4 Syndicate, F5 Pizza, F6 Crypto, F7 Meat, F8 Results.
  const specialDesks=document.createElement('script');
  specialDesks.id='specialDesksUiLoader';
  specialDesks.src=`./assets/special-desks-ui.js?v=4&b=${UI_CACHE_BUST}`;
  specialDesks.async=false;
  document.head.appendChild(specialDesks);

  // Crypto Specials source library. Preferences remains re-keyed to TAB and stays
  // the permanent lowest navigation selection.
  const seasonPreviews=document.createElement('script');
  seasonPreviews.id='seasonPreviewsUiLoader';
  seasonPreviews.src=`./assets/season-previews-ui.js?v=6&b=${UI_CACHE_BUST}`;
  seasonPreviews.async=false;
  document.head.appendChild(seasonPreviews);

  const STYLE_ID='vigScopeCompactPresentationFix';
  const INTEL_SCRIPT_ID='vigScopeGameWindowIntelligenceLoader';

  function pinInnerTop(d){
    try{
      if(d.documentElement)d.documentElement.scrollTop=0;
      if(d.body)d.body.scrollTop=0;
      if(d.scrollingElement)d.scrollingElement.scrollTop=0;
      d.defaultView?.scrollTo({top:0,left:0,behavior:'auto'});
    }catch(e){}
  }

  function bindPreferencesPage(d){
    if(d.documentElement.dataset.vigScopePreferencesPageBound==='1')return;
    d.documentElement.dataset.vigScopePreferencesPageBound='1';
    d.addEventListener('click',event=>{
      const button=event.target.closest?.('#runnerPreferencesF6');
      if(!button)return;
      requestAnimationFrame(()=>pinInnerTop(d));
      setTimeout(()=>pinInnerTop(d),80);
      setTimeout(()=>pinInnerTop(d),220);
    });
  }

  function bindCryptoAnalysisButtons(d){
    if(!d?.body)return;
    d.querySelectorAll('#runnerCryptoWorkspace [data-crypto-detail]').forEach(button=>{
      if(button.dataset.cryptoDirectBound==='1')return;
      button.dataset.cryptoDirectBound='1';
      button.onclick=event=>{
        event.preventDefault();
        event.stopPropagation();
        const id=button.dataset.cryptoDetail;
        const detail=id?d.getElementById(id):null;
        if(!detail)return;
        const open=!detail.classList.contains('open');
        detail.classList.toggle('open',open);
        button.textContent=open?'▼ HIDE ANALYSIS':'▶ VIEW ANALYSIS';
      };
    });
    if(d.documentElement.dataset.cryptoAnalysisObserverBound==='1')return;
    d.documentElement.dataset.cryptoAnalysisObserverBound='1';
    const observer=new MutationObserver(()=>requestAnimationFrame(()=>bindCryptoAnalysisButtons(d)));
    observer.observe(d.body,{subtree:true,childList:true});
  }

  function applyFix(){
    let d=null;
    try{
      const core=document.getElementById('core');
      const app=core?.contentDocument?.getElementById('app');
      d=app?.contentDocument||null;
    }catch(e){return false}
    if(!d?.head)return false;
    bindPreferencesPage(d);
    bindCryptoAnalysisButtons(d);
    if(d.getElementById(STYLE_ID))return true;
    const style=d.createElement('style');
    style.id=STYLE_ID;
    style.textContent=`
      /* Presentation-only: remove decorative status bullet. */
      #runnerVigPicks .runnerCount .callName:before{content:none!important;display:none!important}

      /* Presentation-only: reduce the navigation-to-report gap. */
      .runnerNavPad{padding-bottom:4px!important}
      .runnerNavPad+.runnerLive,#runnerLive{margin-top:0!important}
      @media(max-width:1100px){.runnerNavPad{padding-bottom:3px!important}}
      @media(max-width:720px){.runnerNavPad{padding-bottom:2px!important}}

      /* Preferences uses the same isolated full-page shell as Load Syndicate. */
      body.runnerPreferencesLoaded .top{display:none!important}
      body.runnerPreferencesLoaded .runnerNavPad{padding-top:8px!important;padding-bottom:0!important;margin-top:0!important}
      body.runnerPreferencesLoaded .runnerNavPad .tabs>.btn:not(#runnerPreferencesF6){display:none!important}
      body.runnerPreferencesLoaded #runnerPreferencesF6{grid-column:1/-1!important;display:grid!important;place-items:center!important}
      body.runnerPreferencesLoaded #runnerPreferencesPanel{display:block!important;margin-top:0!important}
      body.runnerPreferencesLoaded #runnerPreferencesPanel~*{display:none!important}

      /* Pizza Plays is a ticket view, not a second analysis dashboard. */
      body.runnerPizzaLoaded #runnerPizzaWorkspace .deskSectionBar{display:none!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaBoard{margin-top:10px!important;gap:0!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaPick{
        border:1px solid #a85d2b!important;
        border-left:4px solid #ff9a49!important;
        background:linear-gradient(180deg,#100703,#060301)!important;
        padding:13px 14px!important;
        box-shadow:inset 0 0 0 1px rgba(255,174,98,.025),0 0 14px rgba(203,88,28,.08)!important;
        font-size:15px!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaPickHead{align-items:center!important;gap:12px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaLouTag{
        border:1px solid #ff9346!important;
        padding:5px 9px!important;
        font-size:11px!important;
        box-shadow:none!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaPick h3{
        margin-top:8px!important;
        font-size:clamp(22px,3vw,28px)!important;
        line-height:1.12!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceState{min-width:150px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceState small{font-size:9px!important;margin-bottom:3px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceState strong{font-size:16px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceState span{font-size:8px!important;margin-top:3px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketStrip{
        margin-top:11px!important;
        border:1px dashed #84451f!important;
        border-left:0!important;
        border-right:0!important;
        background:#080402!important;
        padding:10px 3px!important;
        grid-template-columns:repeat(4,minmax(0,1fr))!important;
        gap:8px!important;
        box-shadow:none!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketCell{padding:0 8px!important;border-left:1px solid #4a2817!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketCell:first-child{border-left:0!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketCell small{font-size:9px!important;margin-bottom:4px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketCell strong{font-size:16px!important;line-height:1.28!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaEventMeta{
        margin-top:7px!important;
        padding:7px 1px 0!important;
        border:0!important;
        border-top:1px solid #442414!important;
        background:transparent!important;
        font-size:11px!important;
        gap:4px 12px!important;
        box-shadow:none!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaEventMeta b{font-size:8px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplainGrid{
        display:grid!important;
        grid-template-columns:1fr 1fr!important;
        gap:7px!important;
        margin-top:9px!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplainGrid .pizzaExplain:nth-child(1),
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplainGrid .pizzaExplain:nth-child(2){display:none!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplain{
        min-height:0!important;
        padding:9px 10px!important;
        background:#090402!important;
        border:1px solid #4f2a18!important;
        box-shadow:none!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplain small{font-size:9px!important;margin-bottom:5px!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplain strong{font-size:12px!important;line-height:1.42!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplain.lou{border-left:3px solid #ff9a49!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplain.watch{border-left:3px solid #c86a3b!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceNote{
        margin-top:8px!important;
        padding-top:7px!important;
        border-top:1px dashed #4a2817!important;
        color:#80604e!important;
        font-size:9px!important;
        line-height:1.45!important;
      }
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceNote b{color:#a97859!important}
      body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaTimestamp{margin-top:7px!important;font-size:8px!important}
      @media(max-width:720px){
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaPick{padding:11px!important}
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketStrip{grid-template-columns:repeat(2,minmax(0,1fr))!important;row-gap:10px!important}
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketCell:nth-child(3){border-left:0!important}
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaExplainGrid{grid-template-columns:1fr!important}
      }
      @media(max-width:560px){
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaPickHead{display:block!important}
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaSourceState{text-align:left!important;min-width:0!important;margin-top:8px!important}
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketStrip{grid-template-columns:1fr 1fr!important}
        body.runnerPizzaLoaded #runnerPizzaWorkspace .pizzaMarketCell strong{font-size:15px!important}
      }
    `;
    d.head.appendChild(style);
    return true;
  }

  function injectGameWindowIntelligence(){
    try{
      const core=document.getElementById('core');
      const d=core?.contentDocument||null;
      if(!d?.head||d.readyState!=='complete')return false;
      if(d.getElementById(INTEL_SCRIPT_ID))return true;
      const script=d.createElement('script');
      script.id=INTEL_SCRIPT_ID;
      script.src=`./assets/game-window-intelligence.js?v=5&b=${UI_CACHE_BUST}`;
      script.async=false;
      d.head.appendChild(script);
      return true
    }catch(e){return false}
  }

  let tries=0;
  const timer=setInterval(()=>{
    tries++;
    const fixed=applyFix();
    const intel=injectGameWindowIntelligence();
    if((fixed&&intel)||tries>150)clearInterval(timer);
  },80);
  legacy.addEventListener('load',()=>{
    applyFix();
    injectGameWindowIntelligence();
    setTimeout(()=>{applyFix();injectGameWindowIntelligence()},100);
    setTimeout(()=>{applyFix();injectGameWindowIntelligence()},350)
  });
})();



// Current schedule and observed prices stay outside issued history and pick filters.
(()=>{
  const board=document.getElementById('board');
  if(!board||document.getElementById('vigCurrentSlate'))return;
  const css=document.createElement('style');
  css.textContent=`
    .vigArchiveClosed > :is(#runnerLive,#runnerPrior,#runnerMarket){display:none!important}
    .vigToday{margin:8px 0 14px;font-size:13px;line-height:1.5}
    .vigToday summary,.vigToday button{cursor:pointer;font-weight:800;color:var(--cyan,#6de6dc)}
    .vigToday button,.vigToday article{border:1px solid var(--line,#345);border-radius:8px;padding:12px;background:rgba(12,36,48,.45)}
    .vigToday button{margin-top:12px;font-family:inherit}
    .vigTodayGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:10px;margin-top:12px}
    .vigToday article{min-width:0}
    .vigBrief{border-top:1px solid var(--line,#345);margin-top:10px;padding-top:8px;overflow-wrap:anywhere}
    .vigBrief div{margin:4px 0}
    .vigBrief a{display:inline-block;color:var(--cyan,#6de6dc);font-size:11px;margin-right:10px}
    .vigToday .vigPrices{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,auto);gap:6px 9px;align-items:center;margin-top:8px;font:600 clamp(11px,3vw,13px)/1.35 ui-monospace,monospace;font-variant-numeric:tabular-nums}
    .vigPrices>span{text-align:right;white-space:nowrap}
    .vigPrices>b{overflow-wrap:anywhere;font-weight:600}
    .vigPrices>.vigHead{color:var(--cyan,#6de6dc);font-size:11px}
    .vigPrices .vigML{color:var(--green,#55ff88)}
    .vigToday small{color:var(--cyan,#6de6dc)}
  `;
  document.head.append(css);
  const views=[board,document.getElementById('market')].filter(Boolean).map(root=>{
    const section=document.createElement('section'),panel=document.createElement('details');
    section.className='vigToday';
    panel.id=root===board?'vigCurrentSlate':'vigCurrentMarket';
    section.append(panel);
    const toggle=add(section,'button','');
    toggle.type='button';
    toggle.hidden=true;
    toggle.onclick=()=>{
      root.classList.toggle('vigArchiveClosed');
      panel.open=root.classList.contains('vigArchiveClosed');
      updateToggle();
    };
    function updateToggle(){
      const closed=root.classList.contains('vigArchiveClosed');
      toggle.setAttribute('aria-expanded',String(!closed));
      toggle.textContent=(closed?'Show archived report · ':'Hide archived report · ')+section.dataset.archive;
    }
    function position(){
      if(root.firstElementChild!==section)root.prepend(section);
      if(section.style.display==='none')section.style.removeProperty('display');
      const stamp=Date.parse(board.querySelector('.runnerIssuedTime')?.dateTime);
      const archive=Number.isFinite(stamp)&&day(stamp)!==day(Date.now())?day(stamp):'';
      if(section.dataset.archive!==archive){
        section.dataset.archive=archive;
        root.classList.toggle('vigArchiveClosed',!!archive);
        toggle.hidden=!archive;
        panel.open=!!archive||!Number.isFinite(stamp);
        updateToggle();
        const label=root.querySelector('#runnerMarket .sectiontitle');
        if(label&&archive)label.textContent='ARCHIVE // MARKET SNAPSHOT';
      }
    }
    if(root!==board)new MutationObserver(position).observe(root,{childList:true});
    return {panel,position};
  });
  const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
  const clock=t=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Vancouver',hour:'numeric',minute:'2-digit'}).format(t);
  const price=n=>n>=2?'+'+Math.round((n-1)*100):String(-Math.round(100/(n-1)));
  let feed,latest,research,capture,loading=false;
  function showForecast(row,e,now,ml,spread){
    const sport=e.league.slug.slice(4).toUpperCase();
    const source=({NFL:'nfelo',NBA:'espn',NHL:'moneypuck'})[sport];
    const isSpread=sport==='NFL',q=isSpread?spread:ml;
    if(!source||!q||capture?.schema!==1||capture.feedGeneratedAt!==feed.generatedAt||!Array.isArray(capture.records))return;
    if(isSpread&&(!Number.isFinite(q.hdp)||Math.abs(q.hdp%1)!==0.5))return;
    const rows=capture.records.filter(r=>r?.sport===sport&&r.sourceId===source&&r.eventId===e.id&&
      r.home===e.home&&r.away===e.away&&Date.parse(r.startTime)===Date.parse(e.date)&&
      r.period==='FULL_GAME'&&r.state==='PRE_GAME'&&r.kind==='OUTCOME_PROBABILITY'&&
      r.marketDetail===(isSpread?'full_game_primary_spread':'full_game_moneyline')&&
      r.settlement?.includesOvertime===true&&r.settlement.pushRule==='NO_PUSH'&&
      r.probabilityBasis==='UNCONDITIONAL'&&Number.isFinite(r.probability)&&r.probability>0&&r.probability<1&&
      Date.parse(r.observedAt)>=Date.parse(feed.generatedAt)&&Date.parse(r.observedAt)<=now&&now-Date.parse(r.observedAt)<=4500000);
    const pair=['away','home'].map(side=>rows.find(r=>r.side===side));
    if(rows.length!==2||!pair.every(r=>r&&(isSpread?r.line===(r.side==='home'?q.hdp:-q.hdp):r.line==null)&&
      Number.isFinite(+q[r.side])&&+q[r.side]>1)||Math.abs(pair[0].probability+pair[1].probability-1)>0.0001)return;
    const box=add(row,'div','');box.className='vigBrief';
    add(box,'small',({NFL:'nfelo · SPREAD',NBA:'ESPN · MONEYLINE',NHL:'MoneyPuck.com · MONEYLINE'})[sport]+' · UNISSUED');
    for(const r of pair){
      const line=isSpread?' '+(r.line>0?'+':'')+r.line:'';
      add(box,'div',e[r.side]+line+' · '+(100*r.probability).toFixed(1)+'% model vs '+(100/+q[r.side]).toFixed(1)+'% break-even');
    }
    add(box,'small',isSpread?'Includes market data. Availability review required. Forecast only.':
      'Check '+(sport==='NHL'?'starting goalies':'lineups')+' before relying on the forecast. Forecast only.');
  }

  function showResearch(row,e,now){
    if(research?.schema!==1||research.feedGeneratedAt!==feed.generatedAt||!Array.isArray(research.games))return;
    const game=research.games.find(g=>g?.eventId===e.id&&g.home===e.home&&g.away===e.away&&g.start===e.date);
    if(!Array.isArray(game?.notes))return;
    const notes=game.notes.filter(n=>typeof n?.text==='string'&&Array.isArray(n.sources)&&n.sources.length&&
      n.sources.every(s=>Date.parse(s?.checkedAt)<=now&&now-Date.parse(s.checkedAt)<=4500000));
    if(!notes.length)return;
    const box=add(row,'div','');box.className='vigBrief';
    add(box,'small','PREGAME RESEARCH · UNISSUED');
    const sources=new Map();
    for(const note of notes){
      add(box,'div',note.text);
      for(const {url,checkedAt} of note.sources){
        try{if(new URL(url).protocol==='https:')sources.set(url,checkedAt)}catch{}
      }
    }
    for(const [url,at] of sources){
      const link=add(box,'a',new URL(url).hostname.replace(/^www[.]/,'')+' · '+clock(Date.parse(at))+' PT');
      link.href=url;link.target='_blank';link.rel='noopener noreferrer';
    }
  }
  function add(parent,tag,copy){
    const node=document.createElement(tag);node.textContent=copy;parent.append(node);return node;
  }
  new MutationObserver(()=>views.forEach(v=>v.position())).observe(board,{childList:true});
  views.forEach(v=>v.position());
  function paint(){
    const now=Date.now(), stamp=Date.parse(feed?.generatedAt);
    const valid=Number.isFinite(stamp)&&stamp<=now&&now-stamp<86400000&&feed.source==='OddsPapi v4'&&
      feed.bookmakers?.length===1&&feed.bookmakers[0]==='Pinnacle';
    const fresh=valid&&day(stamp)===day(now)&&now-stamp<=4500000;
    const current=Number.isFinite(Date.parse(latest?.ts))&&day(Date.parse(latest.ts))===day(now);
    const upcoming=valid?feed.events.filter(e=>e.status==='pending'&&Date.parse(e.date)>now&&day(Date.parse(e.date))===day(now)&&
      /^usa-(nba|nhl|nfl|mlb|wnba|ncaa|ncaaf|ncaab)$/.test(e.league?.slug)&&
      (!e.league.slug.includes('ncaa')||Object.keys(e.bookmakers||{}).length>0)&&
      ['basketball','american-football','ice-hockey','baseball'].includes(e.sport?.slug))
      .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)):[];
    for(const {panel,position} of views){
      position();
      if(fresh&&upcoming.length&&(!current||stamp>Date.parse(latest.ts))&&panel.dataset.unissued!==feed.generatedAt){
        panel.open=true;
        panel.dataset.unissued=feed.generatedAt;
      }
      panel.replaceChildren();
      const title=upcoming.length?(fresh?'LIVE MARKET BOARD':'UPCOMING GAMES')+' · '+upcoming.length+(upcoming.length===1?' game':' games'):
        valid?'No more games in this snapshot':loading?'Checking schedule…':'Awaiting schedule update';
      add(panel,'summary',day(now)+' · '+title);
      add(panel,'div',current?'Latest report issued at '+clock(Date.parse(latest.ts))+' PT.':
        latest?'No official picks published today.':'Official report status unavailable.');
      if(current&&board.classList.contains('vigArchiveClosed')){
        const reload=add(panel,'button','Load today’s report');
        reload.onclick=()=>window.top.location.reload();
      }
      if(upcoming.length)add(panel,'small',fresh?'Pinnacle · '+clock(stamp)+' PT snapshot · No official picks or stakes on this board':
        'Schedule only · Prices expired');
      const grid=add(panel,'div','');
      grid.className='vigTodayGrid';
      for(const e of upcoming){
        const row=add(grid,'article','');
        add(row,'small',e.league.slug.slice(4).toUpperCase()+' · '+clock(Date.parse(e.date))+' PT');
        if(!fresh){add(row,'div',e.away+' at '+e.home);continue}
        const quotes=market=>{
          const pairs=(Array.isArray(e.bookmakers?.Pinnacle)?e.bookmakers.Pinnacle:[])
            .filter(m=>m.marketKey===market&&Array.isArray(m.odds))
            .flatMap(m=>m.odds.filter(q=>q.mainLine===true).map(q=>({q,t:Date.parse(m.observedAt)})));
          if(pairs.length!==1)return null;
          const {q,t}=pairs[0],line=market==='ml'?'':q.hdp;
          if(!(t<=stamp&&stamp-t<=1800000&&now-t<=4500000)||q.draw||
             (market!=='ml'&&!Number.isFinite(line)))return null;
          const sides=market==='totals'?['over','under']:['away','home'];
          return sides.every(k=>Number.isFinite(+q[k])&&+q[k]>1&&
            q.selectionKeys?.[k]===e.id+'|'+market+'|'+k+'||'+line)?q:null;
        };
        const ml=quotes('ml'),spread=quotes('spread'),total=quotes('totals');
        const table=add(row,'div','');table.className='vigPrices';
        for(const h of ['TEAM','ML',e.league.name==='NHL'?'PUCK LINE':e.league.name==='MLB'?'RUN LINE':'SPREAD','TOTAL'])
          add(table,h==='TEAM'?'b':'span',h).className='vigHead';
        for(const side of ['away','home']){
          const n=spread?(side==='away'?-spread.hdp:spread.hdp):0,k=side==='away'?'over':'under';
          add(table,'b',e[side]);
          add(table,'span',ml?price(+ml[side]):'—').className='vigML';
          add(table,'span',spread?(n>0?'+':'')+n+' '+price(+spread[side]):'—');
          add(table,'span',total?(k==='over'?'O ':'U ')+total.hdp+' '+price(+total[k]):'—');
        }
        if(!current||stamp>Date.parse(latest.ts))showForecast(row,e,now,ml,spread);
        showResearch(row,e,now);
      }
      if(!fresh||!upcoming.length){
        const retry=add(panel,'button','Refresh schedule');
        retry.type='button';retry.onclick=refresh;
      }
    }
  }
  async function refresh(){
    if(loading||document.hidden)return;
    loading=true;
    const get=async url=>{
      const res=await fetch(url+'?slate='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!res.ok)throw Error('Unavailable');
      return res.json();
    };
    try{
      const [snapshot,index,cache,intel]=await Promise.all([get('./data/live-odds.json').catch(()=>null),get('./run-history.json').catch(()=>null),get('./data/v2/research.json').catch(()=>null),get('./data/game-intelligence/current.json').catch(()=>null)]);
      capture=intel;
      research=cache?.brief;
      if(Array.isArray(snapshot?.events))feed=snapshot;
      latest=index?.runs?.at(-1)??latest;
      if(index&&typeof globalThis.BettingEdgeFollowLatest==='function'){
        try{await globalThis.BettingEdgeFollowLatest(index)}
        catch(e){console.warn('New issued report unavailable. Retaining current cards until retry.',e)}
      }
    }finally{loading=false;paint()}
  }
  paint();
  refresh();
  setInterval(()=>{if(!document.hidden)paint()},30000);
  setInterval(refresh,300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){paint();refresh()}});
})();
