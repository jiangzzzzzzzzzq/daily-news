'use strict';
const $ = id => document.getElementById(id);
import {sources,topics,beijing,localDay,safe,tags,feeds,read,parseFeed,merge} from './live.js?v=4';
const marks={wsj:'WSJ',bbc:'BBC',bbcen:'BBC',cns:'CNS',it:'IT',sfinance:'财',ssport:'体'};
let model, selected='', media='', offset=0, showingSaved=false, limit=20, saved=[], day=localDay();
const pressed = (el,yes) => el.setAttribute('aria-pressed',String(yes));
const key = 'daily-press-bookmarks-v1';
function theme(dark){
  document.documentElement.classList.toggle('dark',dark);
  $('theme').querySelector('use').setAttribute('href',dark?'#sun':'#moon');
  $('theme').setAttribute('aria-label',dark?'切换浅色模式':'切换深色模式');
}
try{
  theme(localStorage.getItem('press-mode')==='dark');
  saved=JSON.parse(localStorage.getItem(key)||'[]').filter(safe);
}catch{}
$('theme').onclick=()=>{
  const dark=!document.documentElement.classList.contains('dark');
  theme(dark);
  try{localStorage.setItem('press-mode',dark?'dark':'light')}catch{}
};
function element(tag,cls,text){
  const el=document.createElement(tag);
  if(cls) el.className=cls;
  if(text) el.textContent=text;
  return el;
}
function source(id){
  const el=element('span','source',sources[id]);
  const badge=element('span','badge '+id,marks[id]);
  badge.setAttribute('aria-hidden','true');
  el.prepend(badge);
  return el;
}
const originals=new Set();
function googleLink(text,article=false){
  const params=new URLSearchParams({sl:'en',tl:'zh-CN'});
  params.set(article?'u':'text',text);
  const a=element('a','external',article?'翻译全文 ↗':'翻译标题 ↗');
  a.href='https://translate.google.com/'+(article?'translate':'')+'?'+params;
  a.target='_blank';
  a.rel='noopener noreferrer';
  a.title=article?'使用 Google 翻译打开 BBC 原文':'使用 Google 翻译查看中文标题';
  return a;
}
function story(item,card=false){
  const el=element('article',card?'card':'row');
  const translated=typeof item.zh==='string'&&item.zh.trim();
  const english=item.src==='bbcen'||(item.src==='wsj'&&!/[\u4e00-\u9fff]/.test(item.title));
  const headline=element('span','',translated&&!originals.has(item.url)?translated:item.title);
  const link=element('a','headline');
  link.append(headline);
  link.href=item.url;
  link.target='_blank';
  link.rel='noopener noreferrer';
  const btn=element('button','save');
  btn.innerHTML='<svg><use href="#bookmark"/></svg>';
  const active=saved.some(i=>i.url===item.url);
  pressed(btn,active);
  btn.title=active?'取消收藏':'收藏报道';
  btn.setAttribute('aria-label',btn.title+'，'+headline.textContent);
  btn.onclick=()=>{
    saved=active?saved.filter(i=>i.url!==item.url):[item,...saved];
    render();
    try{localStorage.setItem(key,JSON.stringify(saved))}
    catch{$('notice').textContent='浏览器无法写入本地收藏，本次收藏只在当前页面有效。'}
  };
  const date=item.date.slice(5).replace('-','/');
  const time=element('time','',showingSaved?date+' '+item.time:item.time||date);
  time.dateTime=item.date+(item.time?'T'+item.time+':00+08:00':'');
  time.title=item.date+' '+(item.time||'来源仅提供日期');
  if(card){
    const image=element('img','art');
    image.src=({it:'it',bbc:'bbc',bbcen:'bbc',wsj:'wsj',cns:'cns'})[item.src]+'.svg';
    image.alt='';
    const meta=element('div','meta');
    meta.append(source(item.src),time);
    el.append(image,btn,meta,link);
  }else{
    link.insertAdjacentHTML('beforeend','<svg aria-hidden="true"><use href="#arrow"/></svg>');
    const category=selected||tags(item)[0]||'';
    const label=element('span','topic',topics[category]&&category?topics[category]:'综合');
    label.dataset.kind=category;
    const text=element('div','story-text');
    text.append(link);
    if(english){
      const tools=element('div','translation');
      if(translated){
        const note=element('span'),toggle=element('button');
        function display(original){
          headline.textContent=original?item.title:translated;
          headline.lang=original?'en':'zh-CN';
          note.textContent=original?'英文原标题':item.translator==='edited'?'中文译文':'机器翻译';
          toggle.textContent=original?'译为中文':'查看英文';
          btn.setAttribute('aria-label',btn.title+'，'+headline.textContent);
        }
        display(originals.has(item.url));
        toggle.onclick=()=>{
          if(originals.has(item.url))originals.delete(item.url);
          else originals.add(item.url);
          display(originals.has(item.url));
        };
        tools.append(note,toggle);
      }else tools.append(googleLink(item.title));
      if(item.src==='bbcen')tools.append(googleLink(item.url,true));
      text.append(tools);
    }
    el.append(time,source(item.src),label,text,btn);
  }
  return el;
}
function makeFilters(container, options, choose){
  const buttons=new Map();
  for(const [id,name] of Object.entries(options)){
    const btn=element('button','',name);
    btn.dataset.id=id;
    btn.setAttribute('aria-controls',container==='filters'?'media list':'list');
    const counter=element('small');
    btn.append(counter);
    btn.onclick=()=>{choose(id);limit=20;render()};
    $(container).append(btn);
    buttons.set(id,{btn,counter});
  }
  return (current,counts)=>{
    for(const [id,{btn,counter}] of buttons){
      const count=counts.get(id)||0;
      btn.hidden=container==='media' && id!=='' && id!==current && !count;
      pressed(btn,id===current);
      counter.textContent=String(count);
    }
  };
}
const showTopics=makeFilters('filters',topics,id=>{selected=id;media=''});
const showMedia=makeFilters('media',{'':'全部媒体',...sources},id=>{media=id});

function render(){
  day=localDay();
  const date=localDay(offset);
  $('date').textContent=new Date(date+'T00:00:00Z').toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Shanghai'}).replace('星期','  星期');
  $('title').textContent=showingSaved?'我的收藏':offset?'昨日焦点':'今日焦点';
  $('days').hidden=showingSaved;
  pressed($('today'),!offset);
  pressed($('yesterday'),offset);
  pressed($('saved'),showingSaved);
  const all=showingSaved?saved:(model?.items||[]).filter(i=>i.date===date);
  const top=showingSaved?[]:['wsj',all.some(i=>i.src==='bbc')?'bbc':'bbcen','it','cns'].map(id=>
    all.find(i=>i.src===id && /[\u4E00-\u9FFF]/.test(i.title))||all.find(i=>i.src===id)
  ).filter(Boolean).slice(0,3);
  $('featured').replaceChildren(...top.map(i=>story(i,true)));
  $('featured').hidden=!top.length;
  const term=$('search').value.trim().toLowerCase();
  const matches=all.filter(i=>(i.title+' '+(i.zh||'')).toLowerCase().includes(term));
  const topicCounts=new Map([['',matches.length]]);
  const mediaCounts=new Map();
  const inTopic=[];
  for(const item of matches){
    const kinds=tags(item);
    for(const kind of kinds)topicCounts.set(kind,(topicCounts.get(kind)||0)+1);
    if(selected&&!kinds.includes(selected))continue;
    inTopic.push(item);
    mediaCounts.set(item.src,(mediaCounts.get(item.src)||0)+1);
  }
  mediaCounts.set('',inTopic.length);
  if(!term&&!mediaCounts.has(media))media='';
  showTopics(selected,topicCounts);
  showMedia(media,mediaCounts);
  const filtered=media?inTopic.filter(i=>i.src===media):inTopic;
  const list=$('list');
  list.replaceChildren(...filtered.slice(0,limit).map(i=>story(i)));
  if(!filtered.length){
    let msg=term?'没有找到相关标题，试试其他关键词。':(selected||media)?'当前分类和来源下暂无报道，试试其他筛选条件。':showingSaved?'点击新闻旁的书签，即可收藏到这里。':offset?'暂无昨天的报道。':'今日报道尚未收录，可先查看昨天的新闻。';
    list.append(element('p','empty',msg));
  }
  $('more').hidden=limit>=filtered.length;
}
function reset(){
  limit=20; selected=''; media=''; $('search').value='';render();
}
$('today').onclick=()=>{offset=0;reset()};
$('yesterday').onclick=()=>{offset=1;reset()};
$('saved').onclick=()=>{showingSaved=!showingSaved;reset()};
$('search').oninput=()=>{limit=20;render()};
$('more').onclick=()=>{limit+=20;render()};
let lastCheck=0, snapshot, direct=[], lastSignature='';
function updateStories(){
  const items=merge([...(snapshot?.items||[]),...direct]);
  const signature=JSON.stringify(items);
  if(signature!==lastSignature||day!==localDay()){
    model={items};
    lastSignature=signature;
    render();
  }
}
async function refresh(){
  const button=$('refresh');
  if(button.disabled)return;
  button.disabled=true;
  lastCheck=Date.now();
  const remote=read('./data.json?t='+Math.floor(lastCheck/60000)).then(data=>{
    if(!Array.isArray(data.items)||!Number.isFinite(Date.parse(data.updated)))throw Error('Bad index');
    if(!snapshot||Date.parse(data.updated)>=Date.parse(snapshot.updated))snapshot=data;
    updateStories();
  });
  const streams=feeds.map(async ([url,src,topic])=>parseFeed(await read(url,true),src,topic));
  const [index,...results]=await Promise.allSettled([remote,...streams]);
  try{
    const live=results.filter(r=>r.status==='fulfilled');
    direct=merge([...live.flatMap(r=>r.value),...direct]);
    updateStories();
    const issues=snapshot?.unavailable||[];
    const failed=Object.keys(sources).filter(id=>issues.includes(id)&&(id!=='wsj'||issues.includes('english')));
    const stale=!snapshot||Date.now()-Date.parse(snapshot.updated)>30*60000;
    const offline=index.status==='rejected'&&!live.length;
    const stamp=beijing().slice(11,16);
    $('status').textContent=offline?'更新失败':stamp+' 已检查';
    $('status').classList.toggle('stale',stale||offline||live.length<feeds.length);
    button.title='立即检查更新 · 后台索引 '+(snapshot?.updated?.slice(0,16).replace('T',' ')||'暂无')+
      ' · 直连订阅 '+live.length+'/'+feeds.length+' · 北京时间';
    $('notice').textContent=offline?'无法获取更新，已保留加载过的新闻。':index.status==='rejected'?
      '后台索引暂不可用，目前显示已加载的报道和直连快讯。':stale?
      '后台索引超过 30 分钟未更新，直连订阅仍会单独检查。':failed.length?
      failed.map(id=>sources[id]).join('、')+' 暂时未能更新。':'';
  }finally{button.disabled=false}
}
$('refresh').onclick=refresh;
refresh();
setInterval(()=>{if(!document.hidden)return refresh()},60000);
setInterval(()=>{if(day!==localDay())render()},5000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)return;
  if(day!==localDay())render();
  if(Date.now()-lastCheck>15000)refresh();
});
window.addEventListener('online',refresh);
