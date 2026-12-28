# 관리자 화면 시험: 새 저장소로 npm run dev:login 을 켜 둔 상태에서
import sys,os,time,urllib.request
from playwright.sync_api import sync_playwright, expect
B='http://localhost:8787'; out=sys.argv[1]; os.makedirs(out,exist_ok=True); errs=[]; run=int(time.time())%10**8*10
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
with sync_playwright() as p:
    b=p.chromium.launch()
    def person(w=390):
        c=b.new_context(viewport={'width':w,'height':844},locale='ko-KR',timezone_id='Asia/Seoul',user_agent=UA); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if 'Content Security' in m.text else None); return g
    def shot(g,n): g.wait_for_timeout(500); assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,n; g.screenshot(path=f'{out}/{n}.png',full_page=True)
    m=person(); urllib.request.urlopen(f'http://localhost:9999/set?id={run}'); m.goto(B+'/auth/kakao?next=/'); m.fill('#wnick','민지'); m.check('#adult'); m.click('form .cta'); m.wait_for_url(B+'/')
    m.goto(B+'/new'); m.click('.chips >> text=걷기'); m.fill('#name','저녁 산책 모임'); m.fill('#goal','50000'); m.fill('#about','천천히 걸어요'); m.click('form > .cta'); m.wait_for_selector('dialog[open]'); url=m.url; rid=url[-8:]; m.click('text=방 먼저 볼게요')
    m.click('role=tab[name=/게시판/]'); m.click('text=글쓰기'); m.fill('#ptext','지울 글이에요'); m.click('dialog .cta'); expect(m.locator('.posts li')).to_have_count(1); m.wait_for_timeout(300); m.click('text=글쓰기'); m.fill('#ptext','고칠 글이에요'); m.click('dialog .cta'); expect(m.locator('.posts li')).to_have_count(2)
    a=person(); a.goto(B+'/admin'); a.wait_for_url('**/privacy'); expect(a.locator('#apw')).to_be_visible(); a.click('dialog >> text=닫기'); a.reload(); a.click('text=관리자 로그인'); a.fill('#apw','wrong'); a.click('dialog .cta'); expect(a.locator('dialog .err')).to_contain_text('4번 더'); shot(a,'A1-login'); a.fill('#apw','test-admin-pass'); a.click('dialog .cta'); a.wait_for_url('**/admin'); expect(a.locator('.heads')).to_contain_text('명'); shot(a,'A2-day')
    for k,n in (('주','week'),('월','month'),('연도','year'),('전체','all')): a.click(f'.chips >> text="{k}"'); expect(a.locator(f'.chips [aria-pressed=true]')).to_have_text(k); shot(a,'A3-'+n)
    a.click('.chips >> text="일"'); a.wait_for_selector('.bars'); a.click('[aria-label="이전 기간"]'); expect(a.locator('.col[aria-pressed=true]')).to_have_count(1); a.locator('.col').nth(3).click(); a.wait_for_timeout(200)
    a.click('text=방과 글'); a.click('text=저녁 산책 모임'); expect(a.locator('.admin')).to_contain_text('고칠 글이에요'); shot(a,'A4-room')
    a.click('[aria-label="민지님 글 고치기"] >> nth=0'); a.fill('#atext','고친 글이에요'); a.click('dialog .cta'); expect(m.locator('.posts')).to_contain_text('고친 글이에요'); expect(m.locator('.posts')).to_contain_text('관리자가 고침')
    a.wait_for_selector('dialog',state='detached'); a.click('[aria-label="민지님 글 지우기"] >> nth=1'); a.click('dialog .cta'); expect(m.locator('.posts li')).to_have_count(1)
    a.wait_for_selector('dialog',state='detached'); a.click('[aria-label="방 고치기"]'); a.fill('#aname','아침 산책 모임'); a.click('dialog .cta'); expect(m.locator('h1')).to_have_text('아침 산책 모임'); shot(m,'A5-user')
    for w in (320,768,1280):
        a.set_viewport_size({'width':w,'height':844})
        for path in ('/admin','/admin/rooms','/admin/'+rid): a.goto(B+path); a.wait_for_selector('.bars,.list li,.card'); shot(a,f'A{w}'+path.replace('/','-').replace(rid,'room'))
    a.click('[aria-label*="방 지우기"]'); a.click('dialog .cta'); a.wait_for_url('**/admin/rooms'); a.goto(url); expect(a.locator('h1')).to_have_text('방을 찾을 수 없어요')
    a.goto(B+'/admin'); a.click('text=관리자 나가기'); a.wait_for_url('**/privacy'); a.goto(B+'/admin'); a.wait_for_url('**/privacy')
    b.close()
print('화면 오류:',errs)
