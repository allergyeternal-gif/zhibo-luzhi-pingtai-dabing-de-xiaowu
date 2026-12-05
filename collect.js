(() => {
  if (globalThis.__liveStudioInstalled) return;
  globalThis.__liveStudioInstalled = true;
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== 'live-studio') return;
    const autoRows = '[data-e2e="chat-message"],[data-e2e="live-chat-message"],.webcast-chatroom___item,.chat-item,.comment-item,.chat-message,.live-comment-item,.comment-cell';
    const labels = {online:'在线人数|人在线|在线', likes:'本场点赞|点赞数|点赞|获赞', views:'累计观看|累计观看人数|人次观看|人看过|观看人次'};
    const units = '[0-9][0-9,.]*(?:\\s*[万亿wWkK])?\\+?';
    const picked = {};
    const seen = new WeakMap();
    let rows = autoRows, choosing = '', banner, tip, timer, disconnected = false;
    const send = data => { if (!disconnected) port.postMessage({...data, at:Date.now()}); };
    const textOf = node => (node?.innerText || '').trim().replace(/\s+/g,' ');
    function selector(node) {
      if (node.getAttribute('data-e2e')) return '[data-e2e="'+CSS.escape(node.getAttribute('data-e2e'))+'"]';
      if (node.classList.length) return node.localName + [...node.classList].map(c => '.'+CSS.escape(c)).join('');
      return '';
    }
    function readRow(node, baseline=false) {
      if (!node || node.closest('[data-live-studio]')) return;
      const copy = node.cloneNode(true);
      for (const img of copy.querySelectorAll('img')) img.replaceWith(img.alt || img.title || '');
      const raw = (copy.textContent || textOf(node)).trim().replace(/\s+/g,' ');
      if (!raw || raw.length > 1500 || seen.get(node) === raw) return;
      seen.set(node,raw);
      if (baseline) return;
      const match = raw.match(/^(.{1,80}?)[：:]\s*(.+)$/u);
      send({type:'chat', text:match ? match[2] : raw, author:match?.[1] || '', raw});
    }
    function baseline(){document.querySelectorAll(rows).forEach(node=>readRow(node,true));}
    baseline();
    const observer = new MutationObserver(records => {
      const changed = new Set();
      for (const record of records) {
        const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (parent?.closest('[data-live-studio]')) continue;
        const row = parent?.closest(rows);
        if (row) changed.add(row);
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1 || node.hasAttribute('data-live-studio')) continue;
          if (node.matches(rows)) changed.add(node);
          node.querySelectorAll(rows).forEach(child=>changed.add(child));
        }
      }
      changed.forEach(node=>readRow(node));
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    function metrics() {
      const result = {};
      const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      let node;
      while ((node=walker.nextNode())) {
        const parent=node.parentElement;
        if (!parent || parent.closest('script,style,[hidden],[data-live-studio],'+rows) || !/在线|点赞|获赞|观看|看过/.test(node.data)) continue;
        let value=textOf(parent);
        if (!/[0-9]/.test(value)) value=textOf(parent.parentElement);
        const groups=Object.entries(labels).filter(([,label])=>new RegExp(label).test(value));
        if(groups.length!==1) continue;
        if (value.length>100 || !parent.getClientRects().length) continue;
        for (const [key, label] of groups) {
          const pattern=new RegExp('(?:'+label+')\\s*[:：]?\\s*('+units+')|('+units+')\\s*(?:'+label+')');
          const match=value.match(pattern);
          if(match && !result[key]) result[key]=match[1] || match[2];
        }
      }
      for(const key of Object.keys(labels)){
        const known = {online:'[data-e2e="live-room-user-count"]', likes: location.hostname.endsWith('kuaishou.com') ? '.like-count' : ''};
        const explicit = picked[key] || known[key];
        if(explicit){
          const el=document.querySelector(explicit);
          const value=el?.getClientRects().length && textOf(el).match(new RegExp(units));
          if(value) result[key]=value[0];
          else if(picked[key]) delete result[key];
        }
        result[key] ??= null;
      }
      send({type:'metrics',...result});
    }
    function overlay(text, top) {
      const el=document.createElement('div');
      el.dataset.liveStudio='';
      Object.assign(el.style,{position:'fixed',zIndex:'2147483647',left:'50%',transform:'translateX(-50%)',maxWidth:'80vw',padding:'13px 24px',borderRadius:'12px',background:'#191b1bf5',border:'2px solid #ffce52',color:'#fff',font:'bold 22px/1.5 sans-serif',pointerEvents:'none',overflowWrap:'anywhere',...(top?{top:'12px'}:{bottom:'12%'})});
      el.textContent=text;
      (document.fullscreenElement || document.body).append(el);
      return el;
    }
    function cancelPick(){choosing=''; tip?.remove();}
    function select(event){
      if(!choosing) return;
      event.preventDefault(); event.stopImmediatePropagation();
      let node=event.target;
      if(choosing==='chat'){
        while(node.parentElement && node!==document.body){
          const s=selector(node);
          if((s || node.matches('li,[role=listitem]')) && [...node.parentElement.children].filter(child=>child.matches(s || node.localName)).length>1) break;
          node=node.parentElement;
        }
        if(node===document.body){send({type:'info',message:'请在出现多条弹幕后重新指定，点选弹幕列表中的一行。'});cancelPick();return;}
        const path=absolutePath(node.parentElement);
        rows=path+' > '+(selector(node) || node.localName); baseline();
      }else picked[choosing]=absolutePath(node);
      cancelPick(); metrics(); send({type:'info',message:'已指定采集位置。'});
    }
    function absolutePath(node){
      const parts=[];
      while(node && node!==document.documentElement){
        if(node.id){parts.unshift('#'+CSS.escape(node.id));break;}
        parts.unshift(node.localName+':nth-child('+([...node.parentElement.children].indexOf(node)+1)+')');
        node=node.parentElement;
      }
      return parts.join(' > ');
    }
    function escape(event){if(event.key==='Escape')cancelPick();}
    window.addEventListener('click',select,true);
    window.addEventListener('keydown',escape,true);
    port.onMessage.addListener(msg=>{
      if(msg.type==='pick'){cancelPick();choosing=msg.key;tip=overlay('点选采集位置 · Esc 取消',true);}
      if(msg.type==='highlight'){
        banner?.remove(); clearTimeout(timer); banner=overlay(msg.text,false);
        send({type:'highlight',chatId:msg.chatId,text:msg.text,duration_ms:6000});
        timer=setTimeout(()=>banner.remove(),6000);
      }
    });
    metrics(); const interval=setInterval(metrics,5000);
    port.onDisconnect.addListener(()=>{
      disconnected=true;observer.disconnect();clearInterval(interval);clearTimeout(timer);
      banner?.remove();cancelPick();window.removeEventListener('click',select,true);window.removeEventListener('keydown',escape,true);
    });
  });
})();
