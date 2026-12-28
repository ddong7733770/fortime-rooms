# 로그인과 건강 앱 화면 시험: npm run dev:login 을 켜 둔 상태에서 실행
import sys, os, time, json, urllib.request
from playwright.sync_api import sync_playwright, expect
B='http://localhost:8787'; out=sys.argv[1] if len(sys.argv)>1 else '/tmp/shots'; os.makedirs(out,exist_ok=True); run=int(time.time())%10**8*10; errs=[]
def kakao(i): urllib.request.urlopen(f'http://localhost:9999/set?id={run+i}')
APP="""window.__n={granted:false,amount:3200};const l={};window.ForTimeNative={postMessage(t){const q=JSON.parse(t),a={id:q.id};if(q.cmd==='status'){a.state='ok';a.granted=__n.granted}if(q.cmd==='allow'){__n.granted=true;a.granted=true}if(q.cmd==='read')a.days=[{day:q.to,amount:__n.amount}];setTimeout(()=>window.ForTimeNative.onmessage({data:JSON.stringify(a)}),20)}};"""
with sync_playwright() as p:
    b=p.chromium.launch()
    def person(app=False):
        c=b.new_context(viewport={'width':390,'height':844},has_touch=True,locale='ko-KR',timezone_id='Asia/Seoul'); g=c.new_page()
        if app: c.add_init_script(APP)
        g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and 'status of 4' not in m.text else None); return g
    def shot(g,n):
        assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,n; g.wait_for_timeout(1000); g.screenshot(path=f'{out}/{n}.png')
    a=person(); a.goto(B+'/new'); a.fill('#name','우리 크루 같이 달리기'); a.fill('#nick','준석'); shot(a,'L1-create'); a.click('text=방 열기'); a.wait_for_selector('dialog[open]'); url=a.url; a.click('text=방 먼저 볼게요')
    m=person(); m.goto(url)
    for i in range(3):
        m.click('text=나도 보태기'); m.fill('#rnick','민지'); m.click('dialog .cta')
        if i==0: m.wait_for_selector('.join'); shot(m,'L2-after')
        m.click('text=방으로 돌아가기')
    m.click('text=나도 보태기'); m.click('dialog .cta'); expect(m.locator('dialog .err')).to_contain_text('가입하면'); shot(m,'L3-limit')
    kakao(1); m.click('dialog .kakao'); m.wait_for_selector('#adult'); m.click('text=시작하기 >> nth=-1'); expect(m.locator('.err')).to_contain_text('14세'); m.fill('#wnick','민지'); shot(m,'L4-welcome'); m.check('#adult'); m.click('form .cta')
    m.wait_for_url(url); expect(m.locator('.foot')).to_contain_text('내 계정에'); m.click('text=나도 보태기'); m.click('dialog .cta'); expect(m.locator('h1')).to_contain_text('민지'); expect(a.locator('.big')).to_have_text('4km')
    g=person(True); g.goto(url); shot(g,'L5-app-off'); kakao(2); g.click('text=켜기'); g.click('dialog .kakao'); g.wait_for_selector('#adult'); g.fill('#wnick','하린'); g.check('#adult'); g.click('form .cta'); g.wait_for_url(url); g.click('text=켜기')
    expect(a.locator('.big')).to_have_text('7.2km'); expect(g.locator('.health')).to_contain_text('보태는 중'); g.wait_for_timeout(2700); shot(g,'L6-app-on')
    g.evaluate('__n.amount=5000; ForTimeNative.onmessage({data:JSON.stringify({event:"resume"})})'); expect(a.locator('.big')).to_have_text('9km'); assert a.locator('.ranks .tag').count()==1; shot(a,'L7-room-tag')
    g.wait_for_timeout(600); g.click('text=지금 건강 앱 확인하기'); expect(g.locator('#toast')).to_contain_text('새로 더할')
    g.goto(B+'/me'); shot(g,'L8-me'); g.goto(B+'/privacy'); shot(g,'L9-privacy'); g.goto(url); g.click('text=끄기'); expect(g.locator('.foot')).to_contain_text('나도 보태기')
    g.goto(B+'/me'); kakao(2); g.click('text=탈퇴'); g.click('dialog .cta'); expect(g.locator('#toast')).to_contain_text('탈퇴했어요'); expect(a.locator('.ranks')).not_to_contain_text('하린'); expect(a.locator('.big')).to_have_text('9km')
    m.goto(B+'/me'); m.click('text=로그아웃'); expect(m.locator('.top')).to_contain_text('로그인')
    b.close()
print('화면 오류:',errs)
