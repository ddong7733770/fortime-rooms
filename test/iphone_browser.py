# 아이폰 연결 화면 시험: npm run dev:login 을 켜 둔 상태에서 실행
import sys,os,time,json,urllib.request
from playwright.sync_api import sync_playwright, expect
B='http://localhost:8787'; out=sys.argv[1]; os.makedirs(out,exist_ok=True); errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':844},has_touch=True,locale='ko-KR',timezone_id='Asia/Seoul',user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1'); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e)))
    def shot(n,full=False): assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,n; g.wait_for_timeout(900); g.screenshot(path=f'{out}/{n}.png',full_page=full)
    urllib.request.urlopen(f'http://localhost:9999/set?id={int(time.time())}'); g.goto(B+'/auth/kakao?next=/new'); g.fill('#wnick','준석'); g.check('#adult'); g.click('form .cta'); g.wait_for_url(B+'/new')
    g.click('text=걷기'); expect(g.locator('#goal')).to_have_value('100000'); shot('P0-new'); g.fill('#name','하루 만 걸음'); g.click('text=방 열기'); g.wait_for_selector('dialog[open]'); url=g.url; g.click('text=방 먼저 볼게요'); shot('P1-room')
    g.click('text=켜기'); g.wait_for_url('**/connect/*'); shot('P2-intro'); g.click('text=연결 코드 받기'); g.wait_for_selector('.copy'); code=g.locator('.copy code').nth(1).inner_text(); shot('P3-steps',True)
    r=urllib.request.urlopen(urllib.request.Request(B+'/api/in',json.dumps({'code':code,'amount':'3200','day':time.strftime('%Y-%m-%d',time.gmtime(time.time()+32400)),'from':'iPhone'}).encode(),{'content-type':'application/json'})).read().decode(); print(r)
    g.click('text=방으로 돌아가기'); g.wait_for_url(url); expect(g.locator('.rows .tag')).to_have_text('단축어'); shot('P4-linked'); g.click('text=단축어 설정 보기'); expect(g.locator('.cta')).to_have_text('새 연결 코드 받기')
    g.goto(B+'/new'); expect(g.locator('text=건강 앱 기록만')).to_be_hidden(); g.click('text=걷기'); g.select_option('select','km'); expect(g.locator('#goal')).to_have_value('100'); expect(g.locator('#cap')).to_be_hidden(); g.fill('#name','같이 걷기'); g.click('text=건강 앱 기록만'); g.click('text=방 열기'); g.wait_for_selector('dialog[open]'); g.click('text=방 먼저 볼게요'); shot('P5-only'); g.click('text=켜기'); g.wait_for_url('**/connect/*')
    dev='11111111-1111-4111-8111-111111111111'; b2=json.dumps({'topic':'달리기','unit':'km','name':'걸음수 체크','nick':'준석','goal':1000000,'endDay':time.strftime('%Y-%m-%d',time.gmtime(time.time()+864000)),'only':True}).encode(); i=json.loads(urllib.request.urlopen(urllib.request.Request(B+'/api/rooms',b2,{'x-device':dev})).read())['id']
    g.goto(B+'/r/'+i); expect(g.locator('.foot')).to_contain_text('걷기 방 만들기'); shot('P6-run')
    c2=b.new_context(viewport={'width':390,'height':844},user_agent=g.evaluate('navigator.userAgent')); q=c2.new_page(); q.on('pageerror',lambda e:errs.append(str(e))); q.goto(url); expect(q.locator('.top')).to_contain_text('로그인'); q.wait_for_timeout(800); q.screenshot(path=f'{out}/P7-guest.png'); q.click('.top >> text=로그인'); q.wait_for_url(url); expect(q.locator('.top')).not_to_contain_text('로그인'); b.close()
print('화면 오류:',errs)
