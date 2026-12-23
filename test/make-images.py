# 카카오톡 미리보기 이미지(0~100%)와 아이콘을 만듭니다: python3 test/make-images.py
import os
from playwright.sync_api import sync_playwright
D="M0 0C-10 -22 -52 -38 -52 -70C-52 -94 -34 -106 -18 -106C-8 -106 -2 -100 0 -92C2 -100 8 -106 18 -106C34 -106 52 -94 52 -70C52 -38 10 -22 0 0Z"
out=os.path.join(os.path.dirname(__file__),'..','public')
def clover(p,size,empty='#FFFFFF',pale='#FCDDF1'):
    o=f'<svg width="{size}" height="{size}" viewBox="-112 -112 224 224">'
    for i,r in enumerate((135,225,315,45)):
        f=min(1,max(0,p/25-i)); h=0 if f<=0 else 108 if f>=1 else 106*f**.62
        o+=f'<defs><clipPath id="c{i}"><rect x="-60" y="{-h}" width="120" height="{h+2 if h else 0}"/></clipPath></defs><g transform="rotate({r})"><path fill="{pale if i==3 else empty}" d="{D}"/><path clip-path="url(#c{i})" fill="{"#FF7BD1" if i==3 else "#1B7A42"}" d="{D}"/></g>'
    return o+'</svg>'
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':800,'height':400})
    css='<style>body{margin:0;width:800px;height:400px;box-sizing:border-box;background:#E9F4E3;display:flex;align-items:center;justify-content:space-between;padding:0 56px 0 64px;font-family:"Noto Sans CJK KR",sans-serif;color:#12291C}b{font-size:150px;letter-spacing:-6px;line-height:1}h1{margin:0;font-size:92px;letter-spacing:-3px;line-height:1.1}p{margin:14px 0 0;font-size:32px;color:#1B5E36;font-weight:500}</style>'
    for n in range(101):
        pg.set_content(css+f'<b>{n}%</b>'+clover(n,310)); pg.screenshot(path=f'{out}/og/{n}.png')
    pg.set_content(css+'<div><h1>forTime</h1><p>혼자는 1분, 모이면 100시간</p></div>'+clover(100,310)); pg.screenshot(path=f'{out}/og/home.png')
    for s in (180,512):
        pg.set_viewport_size({'width':s,'height':s}); pg.set_content(f'<style>body{{margin:0;background:#fff;height:{s}px;display:grid;place-items:center}}</style>'+clover(100,int(s*.8))); pg.screenshot(path=f'{out}/icon-{s}.png')
    b.close()
open(f'{out}/icon.svg','w').write(clover(100,64).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ',1))
