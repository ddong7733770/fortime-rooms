# '같이할래요' 화면 시험: npm run dev:login 을 켜 둔 상태에서 실행
import sys,os,time,urllib.request
from playwright.sync_api import sync_playwright, expect
B='http://localhost:8787'; out=sys.argv[1]; os.makedirs(out,exist_ok=True); errs=[]; run=int(time.time())%10**8*10; tag='모임'+str(run)[-5:]
with sync_playwright() as p:
    b=p.chromium.launch()
    def person():
        c=b.new_context(viewport={'width':390,'height':844},has_touch=True,locale='ko-KR',timezone_id='Asia/Seoul'); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); return g
    def shot(g,n): assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,n; g.wait_for_timeout(900); g.screenshot(path=f'{out}/{n}.png')
    def kakao(i): urllib.request.urlopen(f'http://localhost:9999/set?id={run+i}')
    def start(g,nick): g.wait_for_selector('#adult'); g.fill('#wnick',nick); g.check('#adult'); g.click('form .cta')
    h=person(); h.goto(B+'/'); shot(h,'G0-home'); h.click('text=같이할래요 둘러보기'); h.wait_for_url('**/find'); h.click('text=모집하는 방 만들기'); h.click('.picks button >> nth=1'); kakao(1); h.click('.note .kakao'); start(h,'준석'); h.wait_for_url('**/new'); expect(h.locator('#about')).to_be_visible()
    h.click('.cap > button >> nth=1'); h.fill('#about','출근 전에 조용히 읽고 하루를 시작해요'); shot(h,'G1-new'); h.click('.chips >> text=독서'); h.select_option('form select','권'); h.fill('#name',tag+' 독서'); h.click('text=방 열기'); h.wait_for_selector('dialog[open]'); expect(h.locator('dialog')).to_contain_text('목록에 올라갔어요'); url=h.url; h.click('text=방 먼저 볼게요'); expect(h.locator('.health')).to_contain_text('10자리 남음')
    h.click('text=나도 보태기'); h.fill('#note','비밀 이야기'); h.click('dialog .cta'); h.wait_for_selector('[data-after]'); h.click('text=방으로 돌아가기')
    m=person(); m.goto(B+'/find'); m.fill('input[type=search]',tag); expect(m.locator('.found li')).to_have_count(1); shot(m,'G2-find'); m.click('.chips >> text=공부'); expect(m.locator('.none')).to_contain_text('맞는 방이'); shot(m,'G3-none'); m.click('.chips >> text=독서'); m.click('.found a'); m.wait_for_url(url); expect(m.locator('.facts')).to_contain_text('10자리'); assert '비밀' not in m.content(); shot(m,'G4-preview')
    kakao(2); m.click('text=가입하고 함께하기'); m.click('.joins .kakao'); start(m,'민지'); m.wait_for_url(url); m.click('text=함께하기 >> nth=-1'); expect(m.locator('.ranks')).to_contain_text('비밀 이야기'); expect(h.locator('.health')).to_contain_text('9자리 남음'); shot(m,'G5-joined')
    m.click('text=나도 보태기'); m.click('dialog .cta'); m.wait_for_selector('[data-after]'); m.click('text=방으로 돌아가기'); expect(h.locator('.ranks')).to_contain_text('민지')
    h.click('text=관리'); expect(h.locator('dialog .rows li')).to_have_count(2); shot(h,'G6-manage'); h.click('text=모집 멈추기'); expect(h.locator('.health')).to_contain_text('모집을 멈춘 방')
    m.click('text=이 방에서 나가기'); m.click('dialog .cta'); m.wait_for_url(B+'/'); expect(h.locator('.ranks')).not_to_contain_text('민지')
    h.goto(B+'/new'); h.click('text=걷기'); h.fill('#name','단톡방 걷기'); h.click('text=방 열기'); h.wait_for_selector('dialog[open]'); u2=h.url; h.click('text=방 먼저 볼게요'); g=person(); g.goto(u2); g.click('text=나도 보태기'); g.fill('#rnick','하린'); g.click('dialog .cta'); g.wait_for_selector('[data-after]'); g.click('text=방으로 돌아가기')
    h.click('text=같이할래요에 올려 사람 모으기'); h.click('dialog .cta'); expect(g.locator('.under-all')).to_contain_text('부터 공개돼요'); shot(g,'G7-notice'); b.close()
print('화면 오류:',errs)
