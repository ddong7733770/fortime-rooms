# 순위 움직임, 타이머, 가입 창, 오늘의 카드 화면 시험: npm run dev:login 을 켜 둔 상태에서
import sys,os,time,json,uuid,urllib.request
from playwright.sync_api import sync_playwright, expect
B='http://localhost:8787'; out=sys.argv[1]; os.makedirs(out,exist_ok=True); errs=[]; run=int(time.time())%10**8*10
day=lambda n=0: time.strftime('%Y-%m-%d',time.gmtime(time.time()+32400+n*86400))
def api(p,b,dev): return json.loads(urllib.request.urlopen(urllib.request.Request(B+'/api/rooms'+p,json.dumps(b).encode(),{'x-device':dev})).read())
def add(i,dev,nick,n,note=''): return api(f'/{i}/records',{'id':str(uuid.uuid4()),'amount':n,'nick':nick,'note':note,'day':day()},dev)
with sync_playwright() as p:
    b=p.chromium.launch()
    def person(w=390,ua=None):
        c=b.new_context(viewport={'width':w,'height':844},has_touch=w<700,is_mobile=w<700,locale='ko-KR',timezone_id='Asia/Seoul',user_agent=ua); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if 'Content Security' in m.text else None); return g
    def shot(g,n,wait=1200,full=False): g.wait_for_timeout(wait); assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,n; g.screenshot(path=f'{out}/{n}.png',full_page=full)
    dev=[str(uuid.uuid4()) for _ in range(5)]
    i=api('',{'topic':'걷기','unit':'count','word':'걸음','dayMax':30000,'name':'하루 만 걸음','nick':'민지','goal':100000,'endDay':day(3)},dev[0])['id']
    for d,n,a in zip(dev,['민지','하린','도윤','서준','지우'],[8200,7900,5200,3100,900]): add(i,d,n,a,'퇴근길에 걸었어요' if a==7900 else '')
    g=person(); g.goto(B+'/r/'+i); expect(g.locator('.ranks li')).to_have_count(5); expect(g.locator('.dday')).to_have_text('D-3'); shot(g,'R1-room',1400,True)
    assert [x.split('\n')[0] for x in g.locator('.name').all_inner_texts()]==['민지','하린','도윤','서준','지우']
    g.locator('.ranks').scroll_into_view_if_needed(); add(i,dev[2],'도윤',6000); g.wait_for_selector('.rise'); g.wait_for_timeout(420); g.screenshot(path=f'{out}/R2-moving.png'); expect(g.locator('.name').first).to_contain_text('도윤'); expect(g.locator('.up')).to_have_text('▲2'); g.wait_for_timeout(1500); expect(g.locator('.pct').first).to_have_text('35.8%'); expect(g.locator('.sum1').first).to_have_text('11,200걸음'); w=g.evaluate("[...document.querySelectorAll('.gauge')].map(e=>e.firstChild.getBoundingClientRect().width/e.getBoundingClientRect().width)"); assert abs(w[0]-.358)<.01,w; expect(g.locator('.rise')).to_have_count(0)
    z=person(); z.add_init_script('window.requestAnimationFrame=()=>0'); z.goto(B+'/r/'+i); expect(z.locator('.sum1').first).to_have_text('11,200걸음'); z.context.close()
    # 움직이는 중에 다른 소식이 와도 마지막 상태가 맞아야 합니다
    add(i,dev[4],'지우',12000); g.wait_for_timeout(250); add(i,dev[3],'서준',9000); g.wait_for_timeout(200); add(i,dev[0],'민지',9000); g.wait_for_timeout(3200)
    assert [x.split('\n')[0].replace('재는 중','') for x in g.locator('.name').all_inner_texts()]==['민지','지우','서준','도윤','하린'],g.locator('.name').all_inner_texts(); expect(g.locator('.big')).to_have_text('61,300걸음')
    assert g.evaluate("document.querySelector('.under-all').getBoundingClientRect().top > document.querySelector('.ranks').getBoundingClientRect().top")
    # 가입 창과 구글 가입
    g.click('.top >> text=로그인'); expect(g.locator('.joins a')).to_have_count(3); shot(g,'R3-login',300); urllib.request.urlopen(f'http://localhost:9999/set?id={run+1}'); g.click('.joins .google'); g.fill('#wnick','준석'); g.check('#adult'); g.click('form .cta'); g.wait_for_url(B+'/r/'+i)
    g.click('text=나도 보태기'); g.fill('#amount','2000'); g.click('dialog .cta'); g.wait_for_selector('[data-after]'); g.click('text=방으로 돌아가기'); g.click('text=나도 보태기'); g.fill('#amount','28000'); g.click('dialog .cta'); g.wait_for_selector('[data-after]'); g.click('text=방으로 돌아가기'); expect(g.locator('.own .sum1')).to_have_text('30,000걸음'); assert g.locator('.ranks li').count()==6; g.click('.own >> text=내역'); expect(g.locator('dialog .rows li')).to_have_count(2); g.click('dialog .rows .del >> nth=0'); g.click('dialog >> text=지우기 >> nth=-1'); g.wait_for_timeout(1500); assert g.locator('.own .sum1').inner_text() in ('2,000걸음','28,000걸음')
    # 공부 타이머
    g.goto(B+'/new'); g.click('.chips >> text=공부'); expect(g.locator('text=몇 분마다 확인할까요?')).to_be_visible(); g.fill('#name','시험 공부'); shot(g,'R4-new',400,True); g.click('form > .cta'); g.click('text=방 먼저 볼게요'); u=g.url; g.click('text=타이머 시작'); expect(g.locator('.tbig')).to_have_text('00:00:02',timeout=5000); shot(g,'R5-clock',300); g.keyboard.press('Escape'); expect(g.locator('.clock')).to_be_visible(); expect(g.locator('text=화면 닫기')).to_be_hidden()
    o=person(); o.goto(u); expect(o.locator('.foot')).to_contain_text('타이머 시작')
    g.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); g.evaluate("Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); expect(g.locator('.tt')).to_have_text('다른 화면으로 가서 멈췄어요'); t=g.locator('.tsum').inner_text(); shot(g,'R6-stopped',2200); assert t==g.locator('.tsum').inner_text(); g.click('text=이어서 하기'); expect(g.locator('.tt')).to_have_text('시험 공부'); g.wait_for_timeout(1500); g.click('text=멈추기'); expect(g.locator('.clock')).to_have_count(0)
    # 독서 타이머는 다른 화면으로 가도 이어집니다
    g.goto(B+'/new'); g.click('.chips >> text=독서'); g.fill('#name','밤 독서'); g.click('form > .cta'); g.click('text=방 먼저 볼게요'); g.click('text=타이머 시작'); g.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); g.evaluate("Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); g.wait_for_timeout(800); expect(g.locator('.tt')).to_have_text('밤 독서'); g.click('text=화면 닫기'); expect(g.locator('[data-key=clock]')).to_contain_text('재는 중 00:00:0'); g.reload(); expect(g.locator('[data-key=clock]')).to_contain_text('재는 중'); g.click('[data-key=clock]')
    g.click('text=화면 닫기')
    def early(route):
        q=route.fetch(); d=q.json(); d['me']['timer'].update(due=d['room']['now']-1000,end=d['room']['now']+290000); route.fulfill(response=q,json=d)
    api_url='**/api/rooms/'+g.url.split('/')[-1]; g.route(api_url,early); g.reload(); expect(g.locator('.task')).to_be_visible(timeout=4000); expect(g.locator('.task')).to_contain_text('아직 읽고 있나요?'); shot(g,'R7-check',300); g.unroute(api_url); g.click('text=네, 계속해요'); expect(g.locator('.task')).to_be_hidden(); g.click('text=멈추기'); expect(g.locator('.clock')).to_have_count(0)
    # 컴퓨터에서 다른 창을 누르면 공부 타이머가 멈춥니다
    # 첫 화면과 갤럭시
    g.goto(B+'/'); expect(g.locator('.today')).to_contain_text('오늘의 한 걸음'); a=g.locator('.today p >> nth=0').inner_text(); assert a.count('.')==3,a; g.click('summary'); g.fill('.today input','1990-05-05'); expect(g.locator('.today h2')).to_have_text('오늘의 내 운세'); shot(g,'R8-home',400,True)
    G=person(ua='Mozilla/5.0 (Linux; Android 15; SM-S931N) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36'); G.goto(B+'/r/'+i); G.click('text=앱 받기'); G.wait_for_url('**/galaxy'); shot(G,'R9-galaxy',400)
    K=person(ua='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 25.9.0'); K.goto(B+'/r/'+i); K.click('.top >> text=로그인'); assert K.locator('.google').get_attribute('href').startswith('kakaotalk://web/openExternal')
    for w in (320,360,430,768,1024,1440):
        q=person(w); q.goto(B+'/r/'+i); q.wait_for_selector('.ranks li'); shot(q,f'Q{w}'); 
        for path in ('/','/new','/find','/galaxy','/privacy'): q.goto(B+path); q.wait_for_timeout(250); assert q.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,(w,path)
        q.context.close()
    b.close()
print('화면 오류:',errs)
