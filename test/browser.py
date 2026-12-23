# 화면 시험: 개발 서버를 켜 둔 상태에서 python3 test/browser.py [저장 폴더]
import sys, os
from playwright.sync_api import sync_playwright, expect
B=os.environ.get('BASE','http://localhost:8787'); out=sys.argv[1] if len(sys.argv)>1 else '/tmp/shots'; os.makedirs(out,exist_ok=True)
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    def person(w=390,h=844):
        c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=True,locale='ko-KR',timezone_id='Asia/Seoul',permissions=['clipboard-read','clipboard-write']); g=c.new_page()
        g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts.g' not in m.text and 'ERR_' not in m.text else None); return g
    def fits(g,n):
        o=g.evaluate('document.documentElement.scrollWidth-innerWidth'); assert o<=0,(n,o); g.wait_for_timeout(1100); g.screenshot(path=f'{out}/{n}.png')
    a=person(); a.goto(B); fits(a,'1-home'); a.click('text=방 만들기')
    a.fill('#name','우리 크루 같이 달리기'); a.fill('#nick','준석'); fits(a,'2-create'); a.click('text=방 열기')
    a.wait_for_selector('dialog[open]'); fits(a,'3-opened'); a.click('text=링크 보내기'); a.wait_for_timeout(300)
    url=a.evaluate('navigator.clipboard.readText()'); assert '/r/' in url,url
    m=person(); m.goto(url); m.click('text=나도 보태기'); m.wait_for_selector('dialog[open]'); m.click('text=+5km'); m.fill('#rnick','민지'); m.fill('#note','<img src=x onerror=alert(1)>'); fits(m,'4-add')
    m.click('dialog .cta'); expect(m.locator('h1')).to_contain_text('민지님이 6% 채웠어요'); fits(m,'5-after')
    expect(a.locator('.big')).to_have_text('6km'); m.click('text=방으로 돌아가기'); m.click('text=응원'); expect(a.locator('.rows')).to_contain_text('응원 1'); assert a.locator('.rows img').count()==0
    for v in ('90','34'):
        g=person(); g.goto(url); g.click('text=나도 보태기'); g.fill('#amount',v); g.fill('#rnick','수아'); g.click('dialog .cta'); g.click('text=네, 맞아요')
        if v=='90': fits(g,'6-room-after'); expect(a.locator('.big')).to_have_text('96km'); fits(a,'7-room')
        else: expect(g.locator('h1')).to_contain_text('100km 달성'); fits(g,'8-done'); expect(a.locator('.sum+p')).to_contain_text('달성')
    a.click('text=지우기 >> nth=0'); fits(a,'9-delete'); a.click('dialog .cta'); expect(a.locator('.big')).to_have_text('96km')
    s=person(320,568); s.goto(B+'/new'); s.click('text=계단 오르기'); s.fill('#name','팀 계단 오르기'); s.fill('#nick','하린'); fits(s,'10-small-create'); s.click('text=방 열기'); s.click('text=방 먼저 볼게요'); s.click('text=나도 보태기'); fits(s,'11-small-add'); s.click('text=닫기')
    t=person(); t.goto(B+'/new'); t.click('text=독서'); t.fill('#name','겨울방학 독서'); t.fill('#nick','하린'); t.click('text=방 열기'); t.click('text=방 먼저 볼게요'); t.click('text=나도 보태기'); t.click('text=+1시간'); fits(t,'12-time-add'); t.click('dialog .cta'); expect(t.locator('p').nth(0)).to_contain_text('1시간 30분'); t.click('text=방으로 돌아가기'); fits(t,'13-time-room')
    n=person(); n.goto(B+'/r/ZZZZZZZZ'); fits(n,'14-notfound'); a.goto(B); fits(a,'15-home-rooms')
    a.goto(url); a.wait_for_selector('.rows'); a.context.set_offline(True); a.click('text=나도 보태기'); a.click('dialog .cta'); expect(a.locator('dialog .err')).to_contain_text('인터넷'); a.context.set_offline(False); a.click('dialog .cta'); a.wait_for_selector('[data-after]')
    open('/tmp/url','w').write(url)
    b.close()
print('화면 오류:',[e for e in errs if '404' not in e and '409' not in e])
