"""Build a two-day index from public news headlines. Python 3.10+."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import json
import re
import xml.etree.ElementTree as ET

BJ = timezone(timedelta(hours=8))
BASE = 'https://jiangzzzzzzzzzq.github.io/daily-news/'
URLS = {
    'wsj': 'https://news.google.com/rss/search?q=site:cn.wsj.com%20when:2d&hl=zh-CN&gl=CN&ceid=CN:zh-Hans',
    'english': 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
    'bbc': 'https://feeds.bbci.co.uk/zhongwen/trad/rss.xml',
    'simp': 'https://www.bbc.com/zhongwen/simp',
    'cn': 'https://news.china.com/domestic/',
    'world': 'https://news.china.com/international/',
    'cns': 'https://www.chinanews.com.cn/rss/scroll-news.xml',
    'previous': BASE + 'data.json',
}
DOMAINS = {'wsj': ('news.google.com','www.wsj.com','wsj.com','cn.wsj.com'),
           'bbc': ('www.bbc.com','www.bbc.co.uk'), 'cn': ('news.china.com',),
           'cns': ('www.chinanews.com.cn','www.chinanews.com')}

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
            elif name == 'bbc':
                link = link.split('?')[0]
                simple = link.removesuffix('/trad') + '/simp'
                if simple in simplified:
                    link, title = simple, simplified[simple]
            yield dict(src='wsj' if name=='english' else name, title=title, url=link,
                       date=when.strftime('%Y-%m-%d'), time=when.strftime('%H:%M'))
        except (TypeError, ValueError, AttributeError):
            continue

def china(raw):
    for li in re.findall(r'<li\b[^>]*>(.*?)</li>', raw, re.S):
        headline = re.search(r'class="item_title"[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>',li,re.S)
        day = re.search(r'class="item_time">(\d{4}-\d\d-\d\d)(?:\s+(\d\d:\d\d))?',li)
        if headline and day:
            yield dict(src='cn', title=clean(headline[2]), url=headline[1], date=day[1], time=day[2] or '')

def valid(row, days, now):
    try:
        parts = urlsplit(row['url'])
        return (row['date'] in days and parts.scheme=='https' and parts.netloc in DOMAINS[row['src']]
                and 3 <= len(row['title']) <= 300 and len(row['url']) < 2500
                and re.fullmatch(r'(\d\d:\d\d)?',row['time'])
                and row['date']+' '+row['time'] <= now.strftime('%Y-%m-%d %H:%M'))
    except (KeyError, TypeError, ValueError):
        return False

def build(raw, now):
    days = [str(now.date()-timedelta(days=n)) for n in range(2)]
    simple = {url:clean(t) for url,t in re.findall(
        r'<a\b[^>]*href="(https://www.bbc.com/zhongwen/articles/[\w-]+/simp)"[^>]*>(.*?)</a>',raw['simp'],re.S) if clean(t)}
    fresh, unavailable = [], []
    for key in ['wsj','bbc','cn','world','cns','english']:
        try:
            results = list(china(raw[key]) if key in ('cn','world') else rss(raw[key],key,simple))
        except ET.ParseError:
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
        if row['src']=='wsj' and row['date'] in zh_days and 'news.google.com/' not in row['url']:
            continue
        key = row['src']+re.sub(r'\W','',row['title'])
        url_key = re.sub(r'/(simp|trad)$','',row['url'])
        if key in seen or url_key in seen:
            continue
        seen.update((key,url_key))
        items.append(row)
    items.sort(key=lambda x:(x['date'],x['time']),reverse=True)
    return dict(updated=now.isoformat(timespec='minutes'), items=items, unavailable=unavailable)

if __name__=='__main__':
    with ThreadPoolExecutor(8) as pool:
        raw = dict(zip(URLS,pool.map(get,URLS)))
    news = build(raw,datetime.now(BJ))
    Path('site').mkdir(exist_ok=True)
    Path('site/data.json').write_text(json.dumps(news,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
