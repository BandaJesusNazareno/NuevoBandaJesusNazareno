"""Prueba el APK en un Android simulado: micrófono, cámara, afinador y botón de atrás."""
import base64, io, json, re, subprocess, sys, time, urllib.request
import websocket
from PIL import Image
apk, control = sys.argv[1:3]
P = 'com.banda.jesusnazareno.pruebas'
def adb(*a, **k): return subprocess.run(['adb', *a], capture_output=True, timeout=90, **k).stdout
def sh(c): return adb('shell', c).decode(errors='replace').strip()
def foto(n):
    b = adb('exec-out', 'screencap', '-p'); open(f'fotos/{n}.png', 'wb').write(b)
    i = Image.open(io.BytesIO(b)).convert('RGB'); i.thumbnail((360, 800)); j = io.BytesIO(); i.save(j, 'JPEG', quality=60)
    print('FOTO', n, base64.b64encode(j.getvalue()).decode())
class Pagina:
    def __init__(self):
        for _ in range(40):
            pid = sh(f'pidof {P}')
            try:
                adb('forward', 'tcp:9222', f'localabstract:webview_devtools_remote_{pid}')
                t = [x for x in json.load(urllib.request.urlopen('http://127.0.0.1:9222/json', timeout=5)) if x['type'] == 'page'][0]
                self.w = websocket.create_connection(t['webSocketDebuggerUrl'], suppress_origin=True, timeout=60); self.n = 0
                if self('document.readyState==="complete" && typeof abrirAfinador==="function"'): return
            except Exception as e: err = e
            time.sleep(2)
        print(sh('logcat -d -t 80')); raise SystemExit(f'La página no abre: {err}')
    def manda(self, m, **p):
        self.n += 1
        try: self.w.send(json.dumps(dict(id=self.n, method=m, params=p)))
        except Exception: print(sh('logcat -d -t 150')); raise
        while True:
            try: r = json.loads(self.w.recv())
            except Exception: foto('fallo'); print('SALIDA', sh(f'dumpsys activity exit-info {P}')[:2500]); raise
            if r.get('id') == self.n: return r
    def __call__(self, js):
        r = self.manda('Runtime.evaluate', expression=js, awaitPromise=True, returnByValue=True, userGesture=True)['result']
        return r['result'].get('value', r.get('exceptionDetails'))
def abre(a):
    adb('uninstall', P); print('instalar', adb('install', a).decode().strip())
    sh(f'am start -W -n {P}/com.banda.jesusnazareno.Principal'); return Pagina()
def permitir():
    for _ in range(12):
        sh('uiautomator dump /sdcard/v.xml'); x = sh('cat /sdcard/v.xml')
        m = re.search(r'permission_allow(?:_foreground_only)?_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x)
        if m:
            a, b, c, d = map(int, m.groups()); sh(f'input tap {(a+c)//2} {(b+d)//2}'); return True
        time.sleep(1)
    return False
PIDE = "Promise.race([new Promise(r=>setTimeout(()=>r('MAL sin respuesta'),25000)),navigator.mediaDevices.getUserMedia({%s:true}).then(s=>{const t=s.getTracks()[0].label;s.getTracks().forEach(t=>t.stop());return 'BIEN '+t}).catch(e=>'MAL '+e.name)])"
fallos = []
def ok(n, v, bien): print(('✅' if bien else '❌'), n, '->', v); bien or fallos.append(n)

# Los servicios de Google del móvil simulado se reinician al estrenarlo y cierran las aplicaciones abiertas
sh('settings put global hide_error_dialogs 1'); sh('settings put global heads_up_notifications_enabled 0'); sh('pm disable-user --user 0 com.google.android.gms'); time.sleep(10)

# Control: la misma app sin el permiso de ajustes de sonido, para comprobar la causa del fallo
p = abre(control); sh(f'pm grant {P} android.permission.RECORD_AUDIO'); print('CONTROL sin MODIFY_AUDIO_SETTINGS:', p(PIDE % 'audio'))

p = abre(apk); foto('1-inicio')
# El afinador de verdad, con la ventana de permiso de Android. Solo en este móvil simulado se salta el candado
p("afPuedeEntrar=()=>true; ptAcceso=()=>Promise.resolve(); abrirAfinador(); afAlternarEscucha(); 0"); time.sleep(2); foto('2-permiso')
ok('sale la ventana de permiso y se toca permitir', '', permitir()); time.sleep(3)
v = p("[document.getElementById('textoAfinador').textContent, !!(af.escucha && af.escucha.flujo)]"); foto('3-afinador')
ok('afinador escuchando', v, bool(v[1]) or 'SinSonido' in v[0])
p('cerrarAfinador()'); ok('micrófono', r := p(PIDE % 'audio'), r.startswith('BIEN'))
p("window.r=null;" + (PIDE % 'video') + ".then(x=>window.r=x);0"); time.sleep(2); permitir(); time.sleep(5)
ok('cámara', r := p('window.r'), str(r).startswith('BIEN'))
ok('avisa como app (wv)', r := p('navigator.userAgent'), '; wv)' in r)
p("localStorage.setItem('prueba','1')"); time.sleep(8); sh('am force-stop ' + P); time.sleep(2)
sh(f'am start -W -n {P}/com.banda.jesusnazareno.Principal'); p = Pagina(); ok('recuerda los datos al cerrar', r := p("localStorage.getItem('prueba')"), r == '1')
p("(()=>{const a=document.createElement('a');a.download='prueba.txt';a.href=URL.createObjectURL(new Blob(['hola'],{type:'text/plain'}));a.click()})()"); time.sleep(3)
ok('guarda archivos en Descargas', r := sh('cat /sdcard/Download/prueba.txt'), r == 'hola')
p("window.print();0"); time.sleep(5); ok('abre imprimir', r := sh('dumpsys activity activities | grep -m1 topResumedActivity'), 'print' in r.lower()); foto('4-imprimir'); sh('input keyevent 4'); time.sleep(2)
p("document.querySelector('.btn-youtube').click();0"); time.sleep(4); r = sh('dumpsys activity activities | grep -m1 topResumedActivity'); ok('YouTube se abre fuera', r, P not in r)
sh(f'am start -n {P}/com.banda.jesusnazareno.Principal'); time.sleep(2); ok('y la app sigue en su sitio', r := p('location.href'), r.endswith('/NuevoBandaJesusNazareno/'))
sh('input keyevent 4'); time.sleep(2); ok('atrás en el inicio sale sin cerrarla', sh(f'pidof {P}'), bool(sh(f'pidof {P}')) and P not in sh('dumpsys activity activities | grep -m1 topResumedActivity'))
adb('uninstall', P); adb('install', apk); sh('svc wifi disable; svc data disable'); time.sleep(4); sh(f'am start -W -n {P}/com.banda.jesusnazareno.Principal'); time.sleep(6); foto('5-sin-internet'); sh('svc wifi enable; svc data enable')
c = sh('logcat -d | grep -E "FATAL EXCEPTION|ANR in" | grep -i banda'); ok('sin cierres inesperados', c, not c)
print('SALIDA', sh(f'dumpsys activity exit-info {P}')[:1500])
print('FALLOS:', fallos); sys.exit(bool(fallos))
