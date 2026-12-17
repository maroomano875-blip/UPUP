# -*- coding: utf-8 -*-
# يبني وثائق الاختبار (PDF/PNG/DOCX/TXT) من data.py إلى مجلد خارج المستودع، ويكتب manifest.json.
# الاستعمال: python3 tests/corpus/build.py <مجلد_الإخراج>
import sys, os, json, random, html
sys.path.insert(0, os.path.dirname(__file__))
from data import D
from playwright.sync_api import sync_playwright
from PIL import Image, ImageFilter
import docx

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
LANGS = ['ar', 'en', 'fr']; IDX = {'ar': 0, 'en': 1, 'fr': 2}

def lines_for(p, lang, flawed):
    i = IDX[lang]; ls = [l[i] for l in p['lines']]
    if flawed: ls[p['flaw'][0]] = p['flaw'][1][i]
    return p['title'][i], ls

def page_html(title, ls, lang):
    rtl = lang == 'ar'
    body = ''.join(f'<p>{html.escape(l)}</p>' for l in ls)
    return f'''<!doctype html><html lang="{lang}" dir="{'rtl' if rtl else 'ltr'}"><meta charset="utf-8"><style>
body{{font-family:"Noto Naskh Arabic","DejaVu Sans","Inter",sans-serif;font-size:20px;line-height:1.9;padding:40px;color:#111;background:#fff;width:700px}}
h1{{font-size:28px;margin-bottom:8px}}small{{color:#666}}</style><body><h1>{html.escape(title)}</h1><small>(UPAP test document — fictional)</small>{body}</body></html>'''

manifest = []
with sync_playwright() as pw:
    br = pw.chromium.launch(); pg = br.new_page(viewport={'width': 800, 'height': 600})
    for slug, p in D.items():
        for lang in LANGS:
            for flawed in (False, True):
                title, ls = lines_for(p, lang, flawed)
                v = 'flawed' if flawed else 'clean'
                base = f'{slug}__{lang}__{v}'
                pg.set_content(page_html(title, ls, lang)); pg.wait_for_timeout(150)
                pg.pdf(path=f'{OUT}/{base}.pdf', width='800px', print_background=True)
                manifest.append(dict(file=f'{base}.pdf', profession=slug, agent=p['agent'], lang=lang, kind='pdf', level='easy', variant=v,
                                     flaw=p['note'] if flawed else None, must=p['must'], flaw_text=ls[p['flaw'][0]] if flawed else None))
        # صعب: صورة PNG سيئة الجودة (دوران + ضبابية + ضغط) بالعربية، نسخة معيبة
        title, ls = lines_for(p, 'ar', True)
        pg.set_content(page_html(title, ls, 'ar')); pg.wait_for_timeout(150)
        raw = f'{OUT}/_raw.png'; pg.screenshot(path=raw, full_page=True)
        im = Image.open(raw).convert('L'); random.seed(slug)
        im = im.rotate(random.uniform(-3, 3), expand=True, fillcolor=255).filter(ImageFilter.GaussianBlur(0.9))
        im = im.resize((int(im.width * 0.6), int(im.height * 0.6)))
        im.save(f'{OUT}/{slug}__ar__flawed__hard.jpg', quality=35)
        manifest.append(dict(file=f'{slug}__ar__flawed__hard.jpg', profession=slug, agent=p['agent'], lang='ar', kind='image', level='hard', variant='flawed', flaw=p['note'], must=p['must'], flaw_text=ls[p['flaw'][0]]))
        os.remove(raw)
        # DOCX وTXT بالإنجليزية والفرنسية (سليمة)
        for lang, kind in (('en', 'docx'), ('fr', 'txt')):
            title, ls = lines_for(p, lang, False)
            base = f'{slug}__{lang}__clean'
            if kind == 'docx':
                d = docx.Document(); d.add_heading(title, 1)
                for l in ls: d.add_paragraph(l)
                d.save(f'{OUT}/{base}.docx')
                manifest.append(dict(file=f'{base}.docx', profession=slug, agent=p['agent'], lang=lang, kind='docx', level='easy', variant='clean', flaw=None, must=p['must'], flaw_text=None))
            else:
                open(f'{OUT}/{base}.txt', 'w', encoding='utf-8').write(title + '\n' + '\n'.join(ls))
                manifest.append(dict(file=f'{base}.txt', profession=slug, agent=p['agent'], lang=lang, kind='txt', level='easy', variant='clean', flaw=None, must=p['must'], flaw_text=None))
    br.close()
json.dump(manifest, open(f'{OUT}/manifest.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(manifest), 'files')
