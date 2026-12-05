'use strict';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const tabId = Number(params.get('tab'));
const platform = params.get('platform');
const video = document.querySelector('video');
const keys = {online:'在线人数',likes:'点赞',views:'累计观看',chat:'弹幕行'};
let recorder, stream, audio, port, started, clock, currentDir, count;
let busy=false, finalizing=false, fault='', writes={}, files={};
const stamp = ms => new Date(ms).toISOString();
function duration(ms){
  const sec=Math.max(0,Math.floor(ms/1000));
  return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(x=>String(x).padStart(2,'0')).join(':');
}
function notice(message){$('notice').textContent=message;}
function showPickers(enabled){document.querySelectorAll('#pickers button').forEach(b=>b.disabled=!enabled);}
function beforeLeave(e){if(busy){e.preventDefault();e.returnValue='';}}
window.addEventListener('beforeunload',beforeLeave);
$('platform').textContent=platform || '请选择直播标签页';
$('room').onclick=()=>chrome.tabs.update(tabId,{active:true}).catch(()=>notice('直播标签页已关闭。'));
for(const [key,label] of Object.entries(keys)){
  const button=document.createElement('button');button.textContent=label;
  button.disabled=true;
  button.onclick=()=>{port?.postMessage({type:'pick',key});$('room').click();};
  $('pickers').append(button);
}
function stop(){
  if(recorder?.state==='recording'){
    $('stop').disabled=true;showPickers(false);$('state').textContent='保存中';
    recorder.stop();
  }
}
function enqueue(kind,chunk){
  writes[kind]=writes[kind].then(()=>files[kind].write(chunk)).catch(error=>{
    if(!fault)fault='写入失败：'+error.message;
    stop();
  });
}
function log(event){
  enqueue('log',JSON.stringify({...event, elapsed_ms:Math.max(0,event.at-started),wall_time:stamp(event.at)})+'\n');
}
function incoming(event){
  if(recorder?.state!=='recording')return;
  if(event.type==='info'){notice(event.message);return;}
  if(event.type==='metrics'){
    for(const key of ['online','likes','views'])$(key).textContent=event[key] ?? '—';
  }
  if(event.type==='chat'){
    event.id=++count;$('count').textContent=count+' 条';$('empty')?.remove();
    const item=document.createElement('button'), head=document.createElement('small');
    head.textContent=duration(event.at-started)+'　'+(event.author||'弹幕');
    item.append(head,document.createTextNode(event.text));$('feed').prepend(item);
    item.onclick=()=>{if(port && recorder?.state==='recording')port.postMessage({type:'highlight',chatId:event.id,text:event.raw});};
    if($('feed').children.length>200)$('feed').lastElementChild.remove();
  }
  log(event);
}
async function release(){
  clearInterval(clock);
  port?.disconnect();port=null;
  stream?.getTracks().forEach(track=>track.stop());stream=null;
  if(audio){await audio.close().catch(()=>{});audio=null;}
  video.srcObject=null;
}
async function finish(){
  if(finalizing)return;
  finalizing=true;
  log({type:'end',at:Date.now(),reason:fault || 'stop'});
  await release();
  await Promise.all(Object.values(writes));
  const results=await Promise.allSettled(Object.values(files).map(file=>file.close()));
  const failed=results.find(x=>x.status==='rejected');
  if(failed)fault+=' 保存失败：'+failed.reason;
  $('state').textContent=fault?'录制中断':'已保存';
  notice((fault?fault+'。请检查已写入的文件。':'录像和时间线已保存。')+' 文件夹：'+currentDir.name);
  if(params.has('local')){
    for(const name of ['录像.webm','时间线.jsonl']){
      const file=await (await currentDir.getFileHandle(name)).getFile();
      const link=document.createElement('a');
      link.href=URL.createObjectURL(file);
      link.download=currentDir.name+'_'+name;
      link.textContent='下载'+name+'　';
      $('notice').after(link);
    }
  }
  busy=false;finalizing=false;$('start').disabled=false;$('stop').disabled=true;showPickers(false);
  $('blank').hidden=false;$('blank').textContent='本场录制已结束';
}
async function start(){
  if(busy)return;
  busy=true;$('start').disabled=true;fault='';files={};writes={};recorder=null;
  try{
    const parent=params.has('local') ? await navigator.storage.getDirectory() : await showDirectoryPicker({mode:'readwrite',id:'live-recordings'});
    const tab=await chrome.tabs.get(tabId);
    if(!tab.url || !new RegExp('(^|\\.)'+(platform==='抖音'?'douyin':'kuaishou')+'\\.com$').test(new URL(tab.url).hostname))throw Error('请从对应平台的直播标签页重新打开录制台。');
    await chrome.scripting.executeScript({target:{tabId},files:['collect.js']});
    const id=await chrome.tabCapture.getMediaStreamId({targetTabId:tabId});
    const mandatory={chromeMediaSource:'tab',chromeMediaSourceId:id};
    stream=await navigator.mediaDevices.getUserMedia({audio:{mandatory},video:{mandatory:{...mandatory,maxFrameRate:30}}});
    audio=new AudioContext();audio.createMediaStreamSource(stream).connect(audio.destination);await audio.resume();
    video.srcObject=stream;
    const format=['video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    if(!format)throw Error('浏览器缺少 WebM 编码支持。');
    recorder=new MediaRecorder(stream,{mimeType:format,videoBitsPerSecond:4000000});
    currentDir=await parent.getDirectoryHandle(platform+'_'+stamp(Date.now()).replace(/[:.]/g,'-')+'_'+crypto.randomUUID().slice(0,6),{create:true});
    for(const [kind,name] of Object.entries({video:'录像.webm',log:'时间线.jsonl'})){
      const handle=await currentDir.getFileHandle(name,{create:true});
      files[kind]=await handle.createWritable();writes[kind]=Promise.resolve();
    }
    recorder.ondataavailable=e=>{if(e.data.size)enqueue('video',e.data);};
    recorder.onstop=finish;
    recorder.onerror=e=>{fault='编码中断：'+(e.error?.message || '未知错误');stop();};
    for(const track of stream.getVideoTracks())track.onended=()=>{fault='直播标签页采集已结束';stop();};
    count=0;$('count').textContent='0 条';$('feed').replaceChildren();
    for(const key of ['online','likes','views'])$(key).textContent='—';
    recorder.start(1000);started=Date.now();
    log({type:'start',at:started,platform,room:tab.url.split(/[?#]/)[0],format});
    port=chrome.tabs.connect(tabId,{name:'live-studio'});
    port.onMessage.addListener(incoming);
    port.onDisconnect.addListener(()=>{if(recorder?.state==='recording'){fault='直播页已关闭或刷新';stop();}});
    $('blank').hidden=true;$('state').textContent='● 录制中';$('stop').disabled=false;showPickers(true);
    document.querySelector('time').textContent='00:00:00';
    clock=setInterval(()=>document.querySelector('time').textContent=duration(Date.now()-started),500);
    notice('保存到 '+currentDir.name+'。数据为 — 时可手动指定采集位置。');
  }catch(error){
    if(recorder?.state==='recording'){fault=error.message;stop();return;}
    await release();
    await Promise.allSettled(Object.values(files).map(file=>file.abort()));
    busy=false;$('start').disabled=false;
    notice(error.name==='AbortError'?'已取消选择文件夹。':'无法开始录制：'+error.message);
  }
}
$('start').onclick=start;$('stop').onclick=stop;
if(!platform){$('start').disabled=true;notice('请打开抖音或快手网页版直播间，在该标签页点击扩展图标。');}
