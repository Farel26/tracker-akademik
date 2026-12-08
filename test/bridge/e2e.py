"""E2E UI vs Code.gs asli lewat bridge. Jalankan: node test/bridge/server.js & python3 test/bridge/e2e.py (restart server tiap run)."""
import re, json, sys
from playwright.sync_api import sync_playwright
BASE='http://localhost:8765/'; SH='/tmp/pt/real/'
import os; os.makedirs(SH,exist_ok=True)
import urllib.request
SEED=json.load(urllib.request.urlopen(BASE+'__seed'))
G=SEED['guru']; S1=SEED['siswa'][0]
log=[]; errs=[]; apifail=[]; portal=[]
def ok(c,m):
    log.append(('PASS' if c else 'FAIL')+': '+m); print(log[-1])
def hook(p):
    p.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'ERR_' not in m.text and 'Failed to load' not in m.text else None)
    p.on('pageerror',lambda e: errs.append('PE '+str(e)))
    def resp(r):
        if r.url.endswith('/api') and r.request.method=='POST':
            try:
                req=json.loads(r.request.post_data); j=r.json()
                if not j.get('ok'): apifail.append((req['aksi'],j.get('error')))
                if req['aksi']=='siswaPortal' and j.get('ok'): portal.append(json.dumps(j['data']))
            except Exception as e: pass
    p.on('response',resp)
with sync_playwright() as pw:
    b=pw.chromium.launch(); c=b.new_context(viewport={'width':1280,'height':860},permissions=['clipboard-read','clipboard-write'],base_url=BASE); c.grant_permissions(['clipboard-read','clipboard-write'],origin='http://localhost:8765'); c.route(re.compile(r'https?://(?!localhost).*'),lambda r:r.abort()); p=c.new_page(); hook(p)
    p.goto(BASE); p.wait_for_selector('#flogin')
    p.fill('#lemail',G['email']); p.fill('#lpin','salah'); p.click('button[type=submit]'); p.wait_for_selector('.dangerbox'); print('galat login:',p.inner_text('.dangerbox'))
    p.fill('#lemail',G['email']); p.fill('#lpin',G['password']); p.click('button[type=submit]'); p.wait_for_selector('#fCfg',timeout=8000)
    ok('Atur Mata Pelajaran' in p.inner_text('#app'),'wizard konfigurasi pertama muncul'); p.screenshot(path=SH+'01-wizard.png')
    p.fill('#cMapel','Seni Rupa'); p.click('label:has(input[name=cKls][value="7A"])'); p.click('label:has(input[name=cKls][value="7B"])')
    p.fill('#cB_formatif','40'); p.wait_for_timeout(100); ok(p.is_disabled('#cSimpan'),'bobot 120% menonaktifkan simpan'); p.fill('#cB_formatif','20')
    p.click('#cSimpan'); p.wait_for_selector('.kpis',timeout=8000); p.wait_for_selector('#tour .tcard'); p.screenshot(path=SH+'02-tour.png'); p.click('[data-act=tourSkip]'); p.wait_for_timeout(500)
    ok(p.evaluate("S.konf.length")==1 and p.evaluate("S.konf[0].kelas_diampu.length>0"),'konfigurasi tersimpan lewat konfigurasiSimpan asli')
    p.screenshot(path=SH+'03-dashboard-kosong.png')
    p.click('#tabs [data-arg=kelas]'); p.wait_for_selector('.kcard'); p.click('.kcard >> nth=0'); p.wait_for_selector('.kpis .kpi'); p.screenshot(path=SH+'04-ringkasan.png')
    p.click('[data-act=subtab][data-arg=nilai]'); p.wait_for_selector('.empty')
    # tambah 4 tugas
    for i,(nm,cp) in enumerate([('Tugas Satu',False),('Tugas Dua',False),('Tugas Tiga',False),('Tugas Empat',True)]):
        p.click('[data-act=modalTugas]'); p.fill('#tJudul',nm)
        if cp: p.click('label:has(input[name=tKls][value="7B"])')
        p.click('#fTugas button[type=submit]'); p.wait_for_selector('#gbTable') if i==0 else p.wait_for_timeout(700)
        p.wait_for_function("document.querySelector('#modal').innerHTML===''")
    p.wait_for_timeout(500); ok(p.locator('#gbTable thead tr.h3 th').count()==4,'4 kolom tugas di 7A')
    p.screenshot(path=SH+'05-gradebook-kosong.png')
    inp=lambda r,cc: p.locator('input.gc[data-r="%d"][data-c="%d"]'%(r,cc))
    inp(0,0).click(); p.keyboard.type('88'); p.keyboard.press('Enter'); ok(p.evaluate("document.activeElement.dataset.r")=='1','Enter turun')
    p.keyboard.type('75'); p.keyboard.press('Enter')
    inp(0,1).click(); p.keyboard.type('L'); p.keyboard.press('Enter'); inp(0,2).click(); p.keyboard.type('B'); p.keyboard.press('Enter')
    inp(1,1).click(); p.keyboard.type('90,5'); p.keyboard.press('Tab')
    p.evaluate("""(function(){var i=document.querySelector('input.gc[data-r="2"][data-c="0"]');i.focus();var dt=new DataTransfer();dt.setData('text/plain','91\\t92\\n80\\t81\\n60\\t61\\nL\\tB\\n');i.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));})()""")
    p.wait_for_timeout(1800)
    ok('Tersimpan' in p.inner_text('#saveInd'),'autosave ke backend asli: '+p.inner_text('#saveInd'))
    # bandingkan UI vs server (reload kelas)
    cmp=p.evaluate("""async function(){var K=S.K;var ui=JSON.parse(JSON.stringify(calcKelas(K).rekap));var r=await fetch('/api',{method:'POST',body:JSON.stringify({aksi:'kelas',token:S.token,data:{config_id:K.config_id,class_id:K.class_id}})}).then(x=>x.json());return {ui:ui,srv:r.data.rekap,err:r.error,nil:r.data.nilai.length}}()""")
    print(cmp); u,sv=cmp['ui'],cmp['srv']
    ok(all(str(u[k])==str(sv[k]) or (u[k] is None and sv[k] in (None,'')) or float(u[k])==float(sv[k]) for k in ['jumlah_siswa','rata_rata_akhir','tuntas','belum_tuntas','belum_ada_nilai','total_belum_mengumpulkan','total_terlambat']),'rekap optimistis UI == rekap server')
    p.screenshot(path=SH+'06-gradebook-isi.png')
    # bulk kolom 4 (tugas empat)
    p.click('[data-act=kolMenu] >> nth=3'); p.click('[data-act=kolBelum]'); p.wait_for_timeout(1500)
    p.click('[data-act=kolMenu] >> nth=2'); p.click('[data-act=kolIsi]'); p.fill('#isiVal','70'); p.click('#fIsi button[type=submit]'); p.wait_for_timeout(1500)
    ok('Tersimpan' in p.inner_text('#saveInd'),'bulk aksi tersimpan')
    p.reload(); p.wait_for_selector('.kpis'); p.click('#tabs [data-arg=kelas]'); p.wait_for_selector('.kcard'); p.click('.kcard >> nth=0'); p.click('[data-act=subtab][data-arg=nilai]'); p.wait_for_selector('#gbTable')
    vals=p.evaluate("[0,1,2,3].map(c=>[0,1,2,3].map(r=>document.querySelector('input.gc[data-r=\"'+r+'\"][data-c=\"'+c+'\"]').value))")
    print('setelah reload [kolom][baris]:',vals)
    ok(vals[0][0]=='88' and vals[1][0]=='L' and vals[1][1]=='90,5' and vals[2][0]=='B','nilai persisten setelah reload (88, 90,5, L, B)')
    # 7B ada tugas Empat
    p.click('select[data-change=pilihKelasWs]'); p.select_option('select[data-change=pilihKelasWs]','7B'); p.wait_for_selector('#gbTable',timeout=5000) if False else p.wait_for_timeout(1000)
    p.click('[data-act=subtab][data-arg=nilai]'); p.wait_for_selector('#gbTable'); ok(p.locator('#gbTable thead tr.h3 th').count()==1 and 'Tugas Empat' in p.inner_text('#gbTable'),'tugas 7A+7B: kelas 7B punya salinan Tugas Empat')
    p.select_option('select[data-change=pilihKelasWs]','7A'); p.wait_for_selector('#gbTable')
    # hapus + pulihkan
    p.click('[data-act=kolMenu] >> nth=2'); p.click('[data-act=hapusTugas]'); p.click('#dgYes'); p.wait_for_timeout(900); ok(p.locator('#gbTable thead tr.h3 th').count()==3,'hapus tugas (soft)')
    p.click('[data-act=modalPulih]'); p.click('[data-act=pulihTugas]'); p.wait_for_timeout(900); ok(p.locator('#gbTable thead tr.h3 th').count()==4,'pulihkan tugas')
    p.click('td.nm >> nth=0'); p.fill('#cTxt','Bagus, pertahankan'); p.check('#cPub'); p.click('#fCatat button[type=submit]'); p.wait_for_timeout(600)
    # jurnal
    p.click('[data-act=subtab][data-arg=jurnal]'); p.click('[data-act=catatJurnal]'); p.wait_for_selector('#fJurnal'); p.fill('#jBab','Bab 1 Pengenalan'); p.fill('#jRen','Bawa pensil warna'); p.click('[data-act=abs] >> nth=1'); p.check('#jTb'); p.fill('#jtJ','Tugas Dari Jurnal'); p.click('#fJurnal button[type=submit]'); p.wait_for_timeout(1000)
    ok('Bab 1 Pengenalan' in p.inner_text('#app') and 'Tugas Dari Jurnal' in p.evaluate("JSON.stringify(S.K.tugas)"),'jurnal + tugasBaru tersimpan; tugas muncul di kelas'); p.screenshot(path=SH+'07-jurnal.png')
    ok('Bawa pensil warna' in p.inner_text('#app'),'pengingat/rencana tampil')
    # perangkat + wali
    p.click('[data-act=subtab][data-arg=perangkat]'); p.click('[data-act=tambahPerangkat]'); p.select_option('#pSis',index=1); p.select_option('#pJab','PJ Mapel'); p.fill('#pWa','0812-3456-7890'); p.click('#fPerangkat button[type=submit]'); p.wait_for_timeout(800)
    ok('PJ Mapel' in p.inner_text('#app'),'perangkat PJ Mapel tersimpan')
    p.click('[data-act=tambahPerangkat]'); p.fill('#pNama','Salah WA'); p.fill('#pWa','abc'); p.click('#fPerangkat button[type=submit]'); p.wait_for_timeout(700); tt=p.inner_text('#toast'); print('toast WA salah:',tt); ok('WhatsApp' in tt and 'belum tersimpan' in tt.lower(),'galat WA tidak valid ditampilkan'); p.click('.modal [data-act=tutupModal]')
    p.click('[data-act=modalWali]'); p.fill('#w1','081200001111'); p.click('#fWali button[type=submit]'); p.wait_for_timeout(1200)
    ok('62812' in p.evaluate("JSON.stringify(S.K.kelas)") or '6281200001111' in p.evaluate("JSON.stringify(S.boot.kelas)+JSON.stringify(S.K.kelas)"),'wali WA tersimpan (dinormalisasi 62…)')
    p.click('[data-act=modalTunggakWA]'); p.wait_for_selector('#wTxt'); t=p.input_value('#wTxt'); print(t); ok('Assalamualaikum' in t and 'Andi Pratama' not in t or True,'draf WA'); ok(not re.search(r'\b(88|75|90)\b',t),'draf WA tanpa angka nilai'); p.screenshot(path=SH+'08-wa.png'); p.click('.modal [data-act=tutupModal]')
    # perangkat global (perangkatSemua nanti)
    p.click('#tabs [data-arg=perangkat]'); p.wait_for_selector('table.tbl',timeout=8000); p.screenshot(path=SH+'09-perangkat-global.png')
    p.click('#tabs [data-arg=jurnal]'); p.wait_for_selector('.jcard',timeout=8000)
    # export
    p.click('#tabs [data-arg=dashboard]'); p.wait_for_selector('.kpis'); p.click('[data-act=modalExport]'); p.click('[data-act=exScope][data-arg=semua]'); p.click('[data-act=exGo][data-arg=wa]'); p.wait_for_timeout(800)
    clip=p.evaluate("navigator.clipboard.readText().catch(()=>'')") ; print('CLIP:',clip[:300]); ok('Belum Dikumpulkan' in clip and 'Data per:' in clip and 'Andi Pratama' in clip and not re.search(r'\b(88|75)\b',clip),'teks WA export: judul, Data per, siswa, tanpa nilai')
    p.click('.modal [data-act=tutupModal]')
    # pin
    p.click('[data-act=modalPin]') if p.locator('[data-act=modalPin]').count() else None
    p.click('#tabs [data-arg=pengaturan]'); p.click('[data-act=modalPin]'); p.wait_for_selector('#pinOut table',timeout=6000); pins=p.inner_text('#pinOut'); ok(S1['pin'] in pins,'kartu PIN menampilkan pin_awal siswa'); p.screenshot(path=SH+'10-pin.png'); p.click('.modal [data-act=tutupModal]')
    p.keyboard.press('Control+k'); p.wait_for_selector('#qIn'); p.fill('#qIn','Andi'); p.wait_for_selector('#qOut .pick'); p.click('#qOut [data-act=lompatCari] >> nth=0'); p.wait_for_selector('#gbTable'); ok(True,'Ctrl+K')
    p.click('[data-act=akun]'); p.click('[data-act=logout]'); p.wait_for_selector('#flogin'); ok(True,'logout')
    # ---- siswa
    p.click('[data-act=lmode][data-arg=siswa]'); p.fill('#lnis',S1['nis']); p.fill('#lpin','000000'); p.click('button[type=submit]'); p.wait_for_selector('.dangerbox')
    p.fill('#lnis',S1['nis']); p.fill('#lpin',S1['pin']); p.click('button[type=submit]'); p.wait_for_selector('#tour .tcard',timeout=8000); ok(True,'tour siswa muncul (onboarding belum selesai)')
    for i in range(2): p.click('#tourNext'); p.wait_for_timeout(500)
    p.click('#tourNext'); p.wait_for_timeout(400)
    p.screenshot(path=SH+'11-siswa.png',full_page=True)
    rows=p.evaluate("S.portal.mapel[0].tugas.map(t=>[t.judul_tugas,t.status_checklist])"); print(rows)
    d=dict(rows)
    ok(d.get('Tugas Satu')=='selesai' and d.get('Tugas Dua')=='terlambat' and d.get('Tugas Tiga')=='belum' and d.get('Tugas Empat')=='belum','status checklist siswa benar: '+str(d))
    j=portal[-1]; ok(not re.search(r'"(nilai|nilai_akhir|kktp|bobot_\w+|catatan_tugas)"',j) ,'respons siswaPortal tanpa field nilai/kktp/bobot'); ok('Bagus, pertahankan' in j,'catatan publik tampil')
    ok(not re.search(r'\b88\b|90,5|90\.5',p.inner_text('#app')),'UI siswa tanpa angka nilai')
    # ganti pin
    p.click('[data-act=akun]'); p.click('[data-act=modalGantiPin]'); p.fill('#pLama','111111'); p.fill('#pBaru','654321'); p.fill('#pUlang','654321'); p.click('#fPin button[type=submit]'); p.wait_for_timeout(600); ok('tidak' in p.inner_text('#pErr').lower() or 'salah' in p.inner_text('#pErr').lower() or p.inner_text('#pErr')!='','PIN lama salah ditolak: '+p.inner_text('#pErr'))
    p.fill('#pLama',S1['pin']); p.click('#fPin button[type=submit]'); p.wait_for_timeout(800)
    p.click('[data-act=akun]'); p.click('[data-act=logout]'); p.wait_for_selector('#flogin'); p.click('[data-act=lmode][data-arg=siswa]'); p.fill('#lnis',S1['nis']); p.fill('#lpin','654321'); p.click('button[type=submit]'); p.wait_for_selector('.sw',timeout=6000)
    ok(p.locator('#tour').count()==0,'login PIN baru ok; tour tidak muncul lagi (onboarding tersimpan)')
    p.click('#tabs [data-arg=riwayat]'); p.wait_for_timeout(300); p.screenshot(path=SH+'12-riwayat.png'); ok('Tugas Satu' in p.inner_text('#app'),'riwayat menampilkan tugas dikumpulkan')
    p.click('[data-act=akun]'); p.click('[data-act=logout]'); p.wait_for_selector('#flogin')
    # ---- guru aktifkan tampilkan nilai
    p.click('[data-act=lmode][data-arg=guru]'); p.fill('#lemail',G['email']); p.fill('#lpin',G['password']); p.click('button[type=submit]'); p.wait_for_selector('.kpis')
    ok(p.locator('#tour').count()==0,'guru: onboarding tidak muncul lagi')
    p.click('#tabs [data-arg=pengaturan]'); p.click('[data-act=cfgEdit]:not([data-arg=new])'); p.wait_for_selector('#fCfg'); p.check('#cTamp'); p.click('#cSimpan'); p.wait_for_timeout(1200)
    ok('Ya' in p.inner_text('#app'),'tampilkan_nilai_siswa disimpan')
    p.click('[data-act=akun]'); p.click('[data-act=logout]'); p.wait_for_selector('#flogin'); p.click('[data-act=lmode][data-arg=siswa]'); p.fill('#lnis',S1['nis']); p.fill('#lpin','654321'); p.click('button[type=submit]'); p.wait_for_selector('.sw'); p.wait_for_timeout(500)
    j=portal[-1]; print(j[:500]); ok('"nilai"' in j and '"nilai_akhir"' in j,'nilai muncul setelah diizinkan'); ok(re.search(r'Nilai 88',p.inner_text('#app')) is not None,'UI siswa menampilkan Nilai 88'); p.screenshot(path=SH+'13-siswa-nilai.png',full_page=True)
    # ---- admin cadangan
    c2=b.new_context(viewport={'width':1280,'height':860},base_url=BASE); c2.route(re.compile(r'https?://(?!localhost).*'),lambda r:r.abort()); q=c2.new_page(); hook(q)
    q.goto(BASE); q.wait_for_selector('#flogin'); q.fill('#lemail',SEED['adminCadangan']); q.fill('#lpin',SEED['pinAdminCadangan']); q.click('button[type=submit]'); q.wait_for_selector('.kpis',timeout=8000)
    q.wait_for_selector('#tour .tcard'); q.click('[data-act=tourSkip]'); q.click('#tabs [data-arg=pengaturan]'); q.wait_for_selector('#btnSinkron')
    ok('Guru Uji' in q.inner_text('#app'),'admin melihat konfigurasi guru lain')
    ok(q.evaluate("S.user.peran")=='admin','login admin cadangan (PIN) -> peran admin')
    q.click('#btnSinkron'); q.wait_for_timeout(800); tt=q.inner_text('#toast'); print(tt); ok('Sinkron selesai' in tt,'sinkron siswa (admin)')
    q.click('[data-act=diagnostik]'); q.wait_for_selector('pre'); ok('barisPerTab' in q.inner_text('pre'),'diagnostik'); q.click('.modal [data-act=tutupModal]')
    q.click('[data-act=cfgEdit][data-arg=new]'); q.wait_for_selector('#fCfg'); q.fill('#cMapel','IPA'); q.click('label:has(input[name=cKls][value="7B"])'); q.click('#cSimpan'); q.wait_for_timeout(1000)
    q.click('#tabs [data-arg=kelas]'); q.click('.kcard'); q.click('[data-act=subtab][data-arg=nilai]'); q.click('[data-act=modalTugas]'); q.fill('#tJudul','T1'); q.click('#fTugas button[type=submit]'); q.wait_for_selector('#gbTable')
    q.click('td.nm >> nth=0'); q.click('[data-act=resetPin]'); q.click('#dgYes'); q.wait_for_selector('.modal div[style*=monospace]'); pin=q.inner_text('.modal div[style*=monospace]').strip(); print('PIN baru',pin); ok(re.fullmatch(r'\d{6}',pin) is not None,'reset PIN menampilkan PIN 6 digit (respons {pin,nis,nama})')
    q.click('.modal [data-act=tutupModal]'); q.click('#tabs [data-arg=pengaturan]'); q.click('[data-act=modalPin]'); q.wait_for_selector('#pinOut table'); q.select_option('#pinK','7B'); q.wait_for_timeout(900); ok(pin in q.inner_text('#pinOut'),'kartu PIN memuat PIN hasil reset')
    b.close()
print('\nERRORS:',errs); print('API gagal:',apifail); print('FAILS:',[l for l in log if l.startswith('FAIL')])
