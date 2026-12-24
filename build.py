"""Build a two-day index from public news headlines. Python 3.10+."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from translate_titles import enrich
import json
import re
import xml.etree.ElementTree as ET

BJ = timezone(timedelta(hours=8))
BASE = 'https://jiangzzzzzzzzzq.github.io/daily-news/'
BBC_EN = {
    'bbc_tech':'news/technology', 'bbc_money':'news/business',
    'bbc_sport':'sport', 'bbc_world':'news/world',
}
URLS = {
    **{key:'https://feeds.bbci.co.uk/'+path+'/rss.xml' for key,path in BBC_EN.items()},
    'wsj': 'https://news.google.com/rss/search?q=site:cn.wsj.com%20when:2d&hl=zh-CN&gl=CN&ceid=CN:zh-Hans',
    'english': 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
    'bbc': 'https://feeds.bbci.co.uk/zhongwen/trad/rss.xml',
    'simp': 'https://www.bbc.com/zhongwen/simp',
    'it': 'https://www.ithome.com/rss/',
    'tech': 'https://feeds.content.dowjones.io/public/rss/RSSWSJD',
    'sfinance': 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2516&num=40&page=1',
    'ssport': 'https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2512&num=20&page=1',
    'cns': 'https://www.chinanews.com.cn/rss/scroll-news.xml',
    'finance': 'https://www.chinanews.com.cn/rss/finance.xml',
    'sports': 'https://www.chinanews.com.cn/rss/sports.xml',
    'previous': BASE + 'data.json?t=' + str(int(datetime.now(BJ).timestamp()//60)),
}
DOMAINS = {'wsj': ('news.google.com','www.wsj.com','wsj.com','cn.wsj.com'),
           'bbc': ('www.bbc.com','www.bbc.co.uk'), 'bbcen': ('www.bbc.com','www.bbc.co.uk'),
           'sfinance': ('finance.sina.com.cn',), 'ssport': ('sports.sina.com.cn',),
           'it': ('www.ithome.com','ithome.com'),
           'cns': ('www.chinanews.com.cn','www.chinanews.com')}

CHANNELS = {**dict.fromkeys(BBC_EN,'bbcen'), 'english':'wsj', 'tech':'wsj', 'finance':'cns', 'sports':'cns'}
TOPICS = {'bbc_tech':'tech', 'bbc_money':'finance', 'bbc_sport':'sports',
          'it':'tech', 'tech':'tech', 'sfinance':'finance', 'ssport':'sports',
          'finance':'finance', 'sports':'sports'}

def get(key):
    for attempt in range(2 if key != 'previous' else 1):
        try:
            request = Request(URLS[key], headers={'User-Agent': 'Mozilla/5.0 (compatible; DailyPress/1.0; +'+BASE+')'})
            with urlopen(request, timeout=14) as res:
                return res.read(4000000).decode('utf-8')
        except Exception as exc:
            print(key, str(exc)[:120])
    return ''

def clean(text):
    return ' '.join(unescape(re.sub('<[^>]*>', '', text)).split())

def rss(raw, name, simplified):
    if not raw:
        return
    for item in ET.fromstring(raw).findall('.//item'):
        try:
            when = parsedate_to_datetime(item.findtext('pubDate')).astimezone(BJ)
            title = clean(item.findtext('title',''))
            link = item.findtext('link','').strip()
            if name == 'wsj':
                if item.find('source') is None or urlsplit(item.find('source').get('url','')).hostname != 'cn.wsj.com':
                    continue
                title = re.sub(r' - (华尔街日报.*|The Wall Street Journal.*)$','',title)
            elif name in BBC_EN:
                link = link.split('?')[0]
            elif name == 'bbc':
                link = link.split('?')[0]
                simple = link.removesuffix('/trad') + '/simp'
                if simple in simplified:
                    link, title = simple, simplified[simple]
            yield dict(src=CHANNELS.get(name,name), title=title, url=link, topic=TOPICS.get(name,''),
                       date=when.strftime('%Y-%m-%d'), time=when.strftime('%H:%M'))
        except (TypeError, ValueError, AttributeError):
            continue

def sina(raw, key):
    for entry in json.loads(raw)['result']['data']:
        try:
            when = datetime.fromtimestamp(int(entry['ctime']),BJ)
            if '中华网' in str(entry.get('media_name','')):
                continue
            yield dict(src=key, title=clean(entry['title']), url=entry['url'],
                       topic=TOPICS[key], date=when.strftime('%Y-%m-%d'), time=when.strftime('%H:%M'))
        except (KeyError,TypeError,ValueError,OverflowError,OSError):
            continue

def valid(row, days, now):
    try:
        parts = urlsplit(row['url'])
        # The rolling sports feed also promotes old betting columns with fresh timestamps.
        if row['src']=='ssport':
            if parts.path.startswith('/l/') or re.search(r'盘口|荐彩|稳胆|赔率推荐|扫码看',row['title']):
                return False
            dated = re.search(r'/(\d{4}-\d\d-\d\d)/',parts.path)
            if dated and dated[1]!=row['date']:
                return False
        return (row['date'] in days and parts.scheme=='https' and parts.netloc in DOMAINS[row['src']]
                and '中华网' not in row['title'] and 3 <= len(row['title']) <= 300 and len(row['url']) < 2500
                and re.fullmatch(r'(\d\d:\d\d)?',row['time'])
                and row['date']+' '+row['time'] <= now.strftime('%Y-%m-%d %H:%M'))
    except (KeyError, TypeError, ValueError):
        return False

def build(raw, now):
    days = [str(now.date()-timedelta(days=n)) for n in range(2)]
    simple = {url:clean(t) for url,t in re.findall(
        r'<a\b[^>]*href="(https://www.bbc.com/zhongwen/articles/[\w-]+/simp)"[^>]*>(.*?)</a>',raw['simp'],re.S) if clean(t)}
    fresh, unavailable = [], []
    for key in ['wsj','bbc',*BBC_EN,'it','sfinance','ssport','sports','finance','cns','english','tech']:
        try:
            results = list(sina(raw[key],key) if key in ('sfinance','ssport') else rss(raw[key],key,simple))
        except (ET.ParseError,json.JSONDecodeError,KeyError,TypeError,AttributeError):
            results = []
        rows = [i for i in results if valid(i,days,now)]
        print(key, len(rows), 'recent /',len(results),'parsed')
        if not results:
            unavailable.append(key)
        if key == 'english':
            covered = {i['date'] for i in fresh if i['src']=='wsj'}
            rows = [i for i in rows if i['date'] not in covered]
        fresh.extend(rows)
    if not fresh:
        raise RuntimeError('No recent headlines. Retaining previous deployment.')
    try:
        old = json.loads(raw['previous'])['items']
    except (ValueError, KeyError, TypeError):
        old = []
    seen, items = set(), []
    zh_days = {r['date'] for r in fresh+old if r['src']=='wsj' and 'news.google.com/' in r['url']}
    for row in fresh+old:
        if not valid(row,days,now):
            continue
        if row['src']=='wsj' and row.get('topic')!='tech' and row['date'] in zh_days and 'news.google.com/' not in row['url']:
            continue
        key = row['src']+re.sub(r'\W','',row['title'])
        url_key = re.sub(r'/(simp|trad)$','',row['url'].split('?')[0])
        if key in seen or url_key in seen:
            continue
        seen.update((key,url_key))
        items.append(row)
    items.sort(key=lambda x:(x['date'],x['time']),reverse=True)
    enrich(items,old)
    return dict(updated=now.isoformat(timespec='seconds'), items=items, unavailable=unavailable)

if __name__=='__main__':
    with ThreadPoolExecutor(8) as pool:
        raw = dict(zip(URLS,pool.map(get,URLS)))
    news = build(raw,datetime.now(BJ))
    Path('site').mkdir(exist_ok=True)
    Path('site/data.json').write_text(json.dumps(news,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
