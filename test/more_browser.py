# 프로필, 방 설명, 게시판, 단위, 기기 폭 화면 시험: npm run dev:login 을 켜 둔 상태에서
import sys,os,time,urllib.request
from PIL import Image
from playwright.sync_api import sync_playwright, expect
B='http://localhost:8787'; out=sys.argv[1]; os.makedirs(out,exist_ok=True); errs=[]; run=int(time.time())%10**8*10
for i,c in enumerate(['#7CC29A','#FFC933','#FF7BD1']): Image.effect_noise((4000,3000),90).convert('RGB').point(lambda v:v).save(f'/tmp/p{i}.jpg',quality=97) if i==0 else Image.new('RGB',(1600,1200),c).save(f'/tmp/p{i}.jpg')
with sync_playwright() as p:
    b=p.chromium.launch()
    def person(w=390):
        c=b.new_context(viewport={'width':w,'height':844},has_touch=True,locale='ko-KR',timezone_id='Asia/Seoul'); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if 'Content Security' in m.text else None); return g
    def shot(g,n,full=False): g.wait_for_timeout(900); assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,n; g.screenshot(path=f'{out}/{n}.png',full_page=full)
    def login(g,i,nick): urllib.request.urlopen(f'http://localhost:9999/set?id={run+i}'); g.goto(B+'/auth/kakao?next=/'); g.fill('#wnick',nick); g.check('#adult'); g.click('form .cta'); g.wait_for_url(B+'/')
    def pick(g,sel,files):
        with g.expect_file_chooser() as f: g.click(sel)
        f.value.set_files(files)
    h=person(); login(h,1,'준석'); h.click('.top .link'); h.wait_for_url('**/me'); h.click('.faces button >> nth=6'); expect(h.locator('.bigface .emo')).to_have_text('🐰'); h.fill('#mnick','준석짱'); h.click('text=닉네임 바꾸기'); expect(h.locator('#toast')).to_contain_text('바꿨어요'); shot(h,'M1-me')
    pick(h,'text=사진 고르기','/tmp/p1.jpg'); expect(h.locator('.bigface img')).to_be_visible()
    h.goto(B+'/new'); h.click('.chips >> text=걷기'); expect(h.locator('select')).to_have_value('걸음'); h.select_option('select','직접'); h.fill('[aria-label="단위 직접 입력"]','바퀴'); h.fill('#goal','500'); h.fill('#name','호수 한 바퀴'); h.fill('#about','퇴근하고 호수를 한 바퀴씩 돌아요. 천천히 걸어도 괜찮아요. 비 오는 날은 쉬어요.'); pick(h,'.plus',['/tmp/p0.jpg','/tmp/p1.jpg','/tmp/p2.jpg']); expect(h.locator('.slot')).to_have_count(3,timeout=60000); shot(h,'M2-new',True); assert 'null' not in h.inner_text('form')
    h.click('form > .cta'); h.wait_for_selector('dialog[open]',timeout=60000); url=h.url; h.click('text=방 먼저 볼게요'); expect(h.locator('.thumbs img')).to_have_count(3); h.click('text=나도 보태기'); h.fill('#amount','3'); h.click('dialog .cta'); h.wait_for_selector('[data-after]'); h.click('text=방으로 돌아가기'); expect(h.locator('.big')).to_have_text('3바퀴'); expect(h.locator('.ranks .face img')).to_be_visible()
    m=person(); m.goto(url); m.click('role=tab[name=/게시판/]'); expect(m.locator('.board')).to_contain_text('가입하고 글쓰기'); login(m,2,'민지'); m.goto(url); m.click('role=tab[name=/게시판/]'); m.click('text=글쓰기'); m.fill('#ptext','오늘 노을이 정말 예뻤어요'); pick(m,'dialog .plus','/tmp/p0.jpg'); expect(m.locator('dialog .slot')).to_be_visible(timeout=60000); shot(m,'M3-write'); m.click('dialog .cta'); expect(m.locator('.posts li')).to_have_count(1,timeout=30000)
    n=m.evaluate("async()=>{const s=document.querySelector('.shot img').src;const b=await (await fetch(s)).arrayBuffer();return b.byteLength}"); print('4000x3000 사진을 줄인 크기',n,'바이트'); assert n<500000
    expect(h.locator('role=tab[name=/게시판 1/]')).to_be_visible(); h.click('role=tab[name=/게시판/]'); expect(h.locator('.posts')).to_contain_text('노을'); shot(m,'M4-board',True)
    h.click('.shot'); expect(h.locator('.zoom img')).to_be_visible(); h.click('.zoom'); h.click('.posts .del'); h.click('dialog .cta'); expect(m.locator('.posts li')).to_have_count(0)
    h.click('text=방 설명 고치기'); h.click('.slot button >> nth=0'); h.fill('#about','설명을 바꿨어요'); h.click('dialog .cta >> text=저장'); expect(m.locator('.about')).to_have_text('설명을 바꿨어요'); expect(m.locator('.left .thumbs img')).to_have_count(2)
    m.click('text=글쓰기'); m.fill('#ptext','비 그치면 만나요'); m.click('dialog .cta'); expect(m.locator('.posts li')).to_have_count(1)
    for w in (320,360,390,430,600,768,1024,1440):
        g=person(w); g.goto(url); g.wait_for_selector('.cols'); shot(g,f'W{w}-room')
        for path in ('/','/new','/find','/privacy'): g.goto(B+path); g.wait_for_timeout(250); assert g.evaluate('document.documentElement.scrollWidth-innerWidth')<=0,(w,path)
        g.context.close()
    b.close()
print('화면 오류:',errs)
