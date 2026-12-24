// Direct feeds explicitly allow cross-origin reads. No third-party proxy or credentials.
export const sources = {
  wsj:'华尔街日报', bbc:'BBC 中文', bbcen:'BBC 英文', it:'IT之家', sfinance:'新浪财经',
  ssport:'新浪体育', cns:'中国新闻网'
};
export const topics = {'':'全部', tech:'科技', finance:'金融', sports:'体育'};
const hosts = {
  wsj:['news.google.com','www.wsj.com','cn.wsj.com','wsj.com'],
  bbc:['www.bbc.com','www.bbc.co.uk'], bbcen:['www.bbc.com','www.bbc.co.uk'], cns:['www.chinanews.com.cn','www.chinanews.com'],
  it:['www.ithome.com','ithome.com'], sfinance:['finance.sina.com.cn'], ssport:['sports.sina.com.cn']
};
const cns = 'https://www.chinanews.com.cn/rss/';
export const feeds = [
  [cns+'sports.xml','cns','sports'],
  [cns+'finance.xml','cns','finance'],
  [cns+'scroll-news.xml','cns',''],
  ['https://feeds.content.dowjones.io/public/rss/RSSWSJD','wsj','tech']
];
export const beijing = (now=Date.now())=>new Date(now+8*3600000).toISOString();
export const localDay = (offset=0)=>beijing(Date.now()-offset*86400000).slice(0,10);

export function safe(item){
  try{
    const url=new URL(item.url);
    return Object.hasOwn(hosts,item.src) && url.protocol==='https:' && hosts[item.src].includes(url.host)
      && typeof item.title==='string' && item.title.length>=3 && item.title.length<=300
      && /^\d{4}-\d\d-\d\d$/.test(item.date) && /^\d\d:\d\d$/.test(item.time);
  }catch{return false}
}

// Use channel metadata first. Also include relevant cross-topic stories in each tab.
export function tags(item){
  const result=new Set();
  if(item.topic && Object.hasOwn(topics,item.topic)) result.add(item.topic);
  const title=item.title+' '+(item.zh||'');
  if(/人工智能|芯片|晶片|软件|编程|机器人|量子|航天|半导体|英伟达|谷歌|苹果公司|大模型|算力|科学发现|科技|\b(AI|GPU|OpenAI|ChatGPT|SpaceX)\b/i.test(title)) result.add('tech');
  if(/金融|财经|利率|央行|美联储|股市|[AH美港]股|股价|纳指|沪指|期货|国债|基金|证券|融资|汇率|银行|黄金|货币|投资|通胀|上市公司|美债|\bIPO\b/i.test(title)) result.add('finance');
  if(/体育|世界杯|足球|篮球|乒乓|羽毛球|网球|奥运|中超|英超|欧冠|锦标赛|联赛|常规赛|季后赛|运动员|马拉松|\b(NBA|CBA|FIFA)\b/i.test(title)) result.add('sports');
  return [...result];
}

export async function read(url,xml=false){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10000);
  try{
    const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,cache:'no-store'});
    if(!res.ok) throw Error('HTTP '+res.status);
    return xml?await res.text():await res.json();
  }finally{clearTimeout(timer)}
}

export function parseFeed(xml,src,topic){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  const nodes=doc.querySelectorAll('item');
  if(!nodes.length||doc.querySelector('parsererror')) throw Error('Invalid RSS');
  const result=[];
  for(const node of nodes){
    const get=field=>node.querySelector(field)?.textContent.trim()||'';
    const epoch=Date.parse(get('pubDate'));
    if(!Number.isFinite(epoch) || epoch>Date.now()) continue;
    const dt=beijing(epoch);
    const row={src,topic,title:get('title').replace(/\s+/g,' '),url:get('link'),date:dt.slice(0,10),time:dt.slice(11,16)};
    if(safe(row)) result.push(row);
  }
  return result;
}

export function merge(rows){
  const today=localDay(), yesterday=localDay(1);
  const seen=new Set(), result=[];
  for(const row of rows){
    if(!safe(row) || (row.date!==today && row.date!==yesterday)) continue;
    const id=row.url.split('?')[0].replace(/\/(simp|trad)$/,'');
    const title=row.src+row.title.replace(/[\p{P}\s]/gu,'');
    if(seen.has(id)||seen.has(title))continue;
    seen.add(id);seen.add(title);result.push(row);
  }
  return result.sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
}
