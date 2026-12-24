'use strict';
const $ = id => document.getElementById(id);
const sources = {wsj:'华尔街日报',bbc:'BBC 中文',cn:'中华网',cns:'中国新闻网'};
const marks = {wsj:'WSJ',bbc:'BBC',cn:'中',cns:'CNS'};
const allowed = ['news.google.com','www.wsj.com','cn.wsj.com','wsj.com','www.bbc.com','www.bbc.co.uk','news.china.com','www.chinanews.com.cn','www.chinanews.com'];
const localDay = (offset=0) => new Date(Date.now()+28800000-offset*86400000).toISOString().slice(0,10);
let model, selected='', offset=0, showingSaved=false, limit=20, saved=[], day=localDay();
const pressed = (el,yes) => el.setAttribute('aria-pressed',String(yes));
const key = 'daily-press-bookmarks-v1';
function safe(item){
  try {
    const url = new URL(item.url);
    return Object.hasOwn(sources,item.src) && url.protocol==='https:' && allowed.includes(url.hostname)
        && typeof item.title==='string' && /^\d{4}-\d\d-\d\d$/.test(item.date);
  } catch {return false}
}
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
function story(item,card=false){
  const el=element('article',card?'card':'row');
  const link=element('a','',item.title);
  link.href=item.url;
  link.target='_blank';
  link.rel='noopener noreferrer';
  const btn=element('button','save');
  btn.innerHTML='<svg><use href="#bookmark"/></svg>';
  const active=saved.some(i=>i.url===item.url);
  pressed(btn,active);
  btn.title=active?'取消收藏':'收藏报道';
  btn.setAttribute('aria-label',btn.title+'，'+item.title);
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
    image.src=item.src+'.svg';
    image.alt='';
    const meta=element('div','meta');
    meta.append(source(item.src),time);
    el.append(image,btn,meta,link);
  }else{
    link.insertAdjacentHTML('beforeend','<svg aria-hidden="true"><use href="#arrow"/></svg>');
    el.append(time,source(item.src),link,btn);
  }
  return el;
}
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
  const top=showingSaved?[]:Object.keys(sources).map(id=>all.find(i=>i.src===id)).filter(Boolean).slice(0,3);
  $('featured').replaceChildren(...top.map(i=>story(i,true)));
  $('featured').hidden=!top.length;
  const term=$('search').value.trim().toLowerCase();
  const matches=all.filter(i=>i.title.toLowerCase().includes(term));
  $('filters').replaceChildren();
  for(const [id,name] of Object.entries({'':'全部',...sources})){
    const btn=element('button','',name);
    btn.append(element('small','',String(matches.filter(i=>!id||id===i.src).length)));
    pressed(btn,selected===id);
    btn.onclick=()=>{selected=id;limit=20;render()};
    $('filters').append(btn);
  }
  const filtered=matches.filter(i=>!selected||i.src===selected);
  const list=$('list');
  list.replaceChildren(...filtered.slice(0,limit).map(i=>story(i)));
  if(!filtered.length){
    let msg=term?'没有找到相关标题，试试其他关键词。':selected?'该来源暂无对应报道。':showingSaved?'点击新闻旁的书签，即可收藏到这里。':offset?'暂无昨天的报道。':'今日报道尚未收录，可先查看昨天的新闻。';
    list.append(element('p','empty',msg));
  }
  $('more').hidden=limit>=filtered.length;
}
function reset(){
  limit=20; selected=''; $('search').value='';render();
}
$('today').onclick=()=>{offset=0;reset()};
$('yesterday').onclick=()=>{offset=1;reset()};
$('saved').onclick=()=>{showingSaved=!showingSaved;reset()};
$('search').oninput=()=>{limit=20;render()};
$('more').onclick=()=>{limit+=20;render()};
async function refresh(){
  try{
    const res=await fetch('./data.json',{cache:'no-cache'});
    if(!res.ok) throw Error('fetch');
    const data=await res.json();
    data.items=data.items.filter(safe);
    const stale=Date.now()-Date.parse(data.updated)>5400000;
    $('status').classList.toggle('stale',stale);
    $('status').textContent=(data.updated.startsWith(localDay())?'':data.updated.slice(5,10)+' ')+data.updated.slice(11,16)+' 更新';
    const issues=data.unavailable||[];
    const failed=Object.keys(sources).filter(id=>issues.includes(id)&&
      (id!=='wsj'||issues.includes('english'))&&(id!=='cn'||issues.includes('world')));
    $('notice').textContent=stale?'最近一次更新已超过 90 分钟，请留意报道日期。':failed.length?failed.map(id=>sources[id]).join('、')+' 暂时未能更新。':'';
    const changed=data.updated!==model?.updated||localDay()!==day;
    model=data;
    if(changed)render();
  }catch{
    $('status').textContent='更新失败';$('status').classList.add('stale');
    $('notice').textContent='暂时无法获取新报道，请稍后重试，或从页底前往媒体网站。';
    render();
  }
}
refresh();
setInterval(refresh,300000);
setInterval(()=>{if(day!==localDay())render()},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&localDay()!==day){render();refresh()}});
