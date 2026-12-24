"""Offline English to simplified Chinese headlines via Argos / OPUS-MT."""
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile
import hashlib
import json
import os
import re

PACKAGE = 'translate-en_zh-1_9'
CHECKSUM = '433e7c4f034d87fbe2353161e05f18646d7999452f801a4e1f0378522b9850ab'
CACHE = Path(os.environ.get('NEWS_MODELS', '.models'))
VERSION = 'argos-1.9-zh-v1'

def model_folder():
    path = CACHE/PACKAGE
    files = ('model/model.bin','model/config.json','model/shared_vocabulary.json','sentencepiece.model')
    if not all((path/f).is_file() for f in files):
        CACHE.mkdir(exist_ok=True, parents=True)
        archive = CACHE/(PACKAGE+'.zip')
        try:
            req = Request('https://argos-net.com/v1/'+PACKAGE+'.argosmodel',
                          headers={'User-Agent':'DailyPress/1.0 (+https://jiangzzzzzzzzzq.github.io/daily-news/)'})
            with urlopen(req,timeout=45) as r:
                payload = r.read(80000000)
            if hashlib.sha256(payload).hexdigest()!=CHECKSUM:
                raise ValueError('unexpected translation model')
            archive.write_bytes(payload)
            with ZipFile(archive) as z:
                for name in files:
                    z.extract(PACKAGE+'/'+name,CACHE)
        finally:
            archive.unlink(missing_ok=True)
    return path

def translate(texts):
    import ctranslate2
    import sentencepiece
    from opencc import OpenCC
    model = model_folder()
    tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(model/'sentencepiece.model'))
    engine = ctranslate2.Translator(str(model/'model'), device='cpu', compute_type='int8', intra_threads=3)
    simplified = OpenCC('t2s')
    outputs = engine.translate_batch(tokenizer.encode(texts,out_type=str),beam_size=4,
            max_batch_size=16,max_decoding_length=108,no_repeat_ngram_size=4)
    for output in outputs:
        line = ''.join(output.hypotheses[0]).replace('▁',' ').strip()
        line = simplified.convert(line).replace('<unk>','')
        line = re.sub(r'(?<=[\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])','',line)
        line = re.sub(r'(?<=[\u4e00-\u9fff]), *','，',line)
        line = re.sub(r'\?$','？',line)
        line = re.sub(r'(?<=[\u4e00-\u9fff])[。.]$','',line)
        yield line.replace('人工智能特工','人工智能代理')

def enrich(rows, previous):
    cached = {item['title']:item['zh'] for item in previous
              if item.get('translator')==VERSION and item.get('zh')}
    edited = json.loads(Path('translations.json').read_text(encoding='utf-8'))
    cached.update(edited)
    english = [r for r in rows if r['src']=='bbcen' or
               (r['src']=='wsj' and not re.search(r'[\u4e00-\u9fff]',r['title']))]
    missing = list(dict.fromkeys(r['title'] for r in english if r['title'] not in cached))
    if missing:
        try:
            for text,zh in zip(missing,translate(missing)):
                if re.search(r'[\u4e00-\u9fff]',zh) and len(zh)<=260:
                    cached[text]=zh
        except Exception as error:
            print('::warning::Headline translation unavailable:',type(error).__name__,str(error)[:150])
    for row in english:
        if row['title'] in cached:
            row.update(zh=cached[row['title']],translator="edited" if row["title"] in edited else VERSION)
    print('Translated headlines:',sum(bool(r.get('zh')) for r in english),'of',len(english),
          'including',len(missing),'new titles')
