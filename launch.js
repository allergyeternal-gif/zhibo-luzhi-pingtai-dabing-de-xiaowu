chrome.action.onClicked.addListener(async tab => {
  const url = new URL(chrome.runtime.getURL('studio.html'));
  url.searchParams.set('tab', tab.id);
  const host = new URL(tab.url || 'about:blank').hostname;
  if (/(^|\.)douyin\.com$/.test(host)) url.searchParams.set('platform', '抖音');
  if (/(^|\.)kuaishou\.com$/.test(host)) url.searchParams.set('platform', '快手');
  const existing = await chrome.tabs.query({url: url.href.split('?')[0] + '*'});
  const previous = existing.find(item => item.url === url.href);
  if (previous) await chrome.tabs.update(previous.id, {active:true});
  else await chrome.tabs.create({url:url.href});
});
