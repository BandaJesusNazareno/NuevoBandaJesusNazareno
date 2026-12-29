package com.banda.jesusnazareno;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.OutputStream;
import java.util.ArrayList;

/** Abre la web de la banda a pantalla completa. Lo que cambia en la web sale aquí sin reinstalar. */
public class Principal extends Activity {
    private static final String SERVIDOR = "bandajesusnazareno.github.io";
    private static final String CARPETA = "/NuevoBandaJesusNazareno/";
    private static final String INICIO = "https://" + SERVIDOR + CARPETA;
    private static final int PIDE_PERMISO = 1, PIDE_ARCHIVO = 2;

    private WebView web;
    private PermissionRequest permisoPendiente;
    private ValueCallback<Uri[]> archivoPendiente;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        crearWeb();
        web.loadUrl(INICIO);
    }

    private static boolean esNuestra(Uri u) {
        return u != null && "https".equals(u.getScheme()) && SERVIDOR.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith(CARPETA);
    }

    private void crearWeb() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fondo));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Puente(), "BandaApp");
        web.setWebViewClient(new Navegacion());
        web.setWebChromeClient(new Ventanas());
        setContentView(web);
    }

    private class Navegacion extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!r.isForMainFrame() || esNuestra(u)) return false;
            String e = u.getScheme();
            // YouTube, TikTok, mapas… se abren en su aplicación
            if ("https".equals(e) || "http".equals(e) || "tel".equals(e) || "mailto".equals(e) || "geo".equals(e) || "whatsapp".equals(e)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (ActivityNotFoundException x) {
                    aviso("No hay ninguna aplicación para abrirlo");
                }
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap icono) {
            v.evaluateJavascript(AYUDA, null);
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            v.evaluateJavascript(AYUDA, null);
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError err) {
            if (r.isForMainFrame()) v.loadDataWithBaseURL(null, SIN_CONEXION, "text/html", "utf-8", null);
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // Si Android cierra la página por falta de memoria, se abre otra vez
            v.destroy();
            permisoPendiente = null;
            archivoPendiente = null;
            crearWeb();
            web.loadUrl(INICIO);
            return true;
        }
    }

    private class Ventanas extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest p) {
            if (!SERVIDOR.equals(p.getOrigin().getHost())) {
                p.deny();
                return;
            }
            ArrayList<String> faltan = new ArrayList<>();
            for (String r : p.getResources()) {
                String permiso = permisoDe(r);
                if (permiso != null && checkSelfPermission(permiso) != PackageManager.PERMISSION_GRANTED) faltan.add(permiso);
            }
            if (faltan.isEmpty()) {
                conceder(p);
                return;
            }
            if (permisoPendiente != null) permisoPendiente.deny();
            permisoPendiente = p;
            requestPermissions(faltan.toArray(new String[0]), PIDE_PERMISO);
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest p) {
            if (p == permisoPendiente) permisoPendiente = null;
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> respuesta, FileChooserParams datos) {
            if (archivoPendiente != null) archivoPendiente.onReceiveValue(null);
            archivoPendiente = respuesta;
            Intent i = datos.createIntent();
            if (datos.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            // Si la página admite varios tipos (fotos y PDF), createIntent solo pone el primero
            String[] tipos = datos.getAcceptTypes();
            if (tipos != null && tipos.length > 1) {
                boolean mime = true;
                for (String t : tipos) mime &= t.indexOf('/') > 0;
                i.setType("*/*");
                if (mime) i.putExtra(Intent.EXTRA_MIME_TYPES, tipos);
            }
            try {
                startActivityForResult(i, PIDE_ARCHIVO);
                return true;
            } catch (ActivityNotFoundException x) {
                archivoPendiente = null;
                return false;
            }
        }
    }

    private static String permisoDe(String recurso) {
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(recurso)) return Manifest.permission.CAMERA;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(recurso)) return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    /** Da a la página solo lo que el usuario ha permitido. */
    private void conceder(PermissionRequest p) {
        ArrayList<String> si = new ArrayList<>();
        for (String r : p.getResources()) {
            String permiso = permisoDe(r);
            if (permiso != null && checkSelfPermission(permiso) == PackageManager.PERMISSION_GRANTED) si.add(r);
        }
        if (si.isEmpty()) p.deny(); else p.grant(si.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionsResult(int cual, String[] permisos, int[] resultados) {
        super.onRequestPermissionsResult(cual, permisos, resultados);
        if (cual != PIDE_PERMISO || permisoPendiente == null) return;
        PermissionRequest p = permisoPendiente;
        permisoPendiente = null;
        conceder(p);
    }

    @Override
    protected void onActivityResult(int cual, int resultado, Intent datos) {
        super.onActivityResult(cual, resultado, datos);
        if (cual != PIDE_ARCHIVO || archivoPendiente == null) return;
        Uri[] archivos = null;
        if (resultado == RESULT_OK && datos != null) {
            if (datos.getClipData() != null) {
                archivos = new Uri[datos.getClipData().getItemCount()];
                for (int i = 0; i < archivos.length; i++) archivos[i] = datos.getClipData().getItemAt(i).getUri();
            } else if (datos.getData() != null) {
                archivos = new Uri[] { datos.getData() };
            }
        }
        archivoPendiente.onReceiveValue(archivos);
        archivoPendiente = null;
    }

    @Override
    public void onBackPressed() {
        if (esNuestra(Uri.parse(String.valueOf(web.getUrl()))) && web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private void aviso(String texto) {
        Toast.makeText(this, texto, Toast.LENGTH_LONG).show();
    }

    /** Lo que la página no puede hacer sola dentro de una aplicación: imprimir y guardar archivos. */
    private class Puente {
        @JavascriptInterface
        public void imprimir() {
            runOnUiThread(() -> ((PrintManager) getSystemService(PRINT_SERVICE)).print("Banda Jesús Nazareno",
                    web.createPrintDocumentAdapter("Banda Jesús Nazareno"), new PrintAttributes.Builder().build()));
        }

        @JavascriptInterface
        public void guardar(String nombre, String tipo, String base64) {
            boolean bien = false;
            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, nombre);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, tipo);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    try (OutputStream o = getContentResolver().openOutputStream(u)) {
                        o.write(Base64.decode(base64, Base64.DEFAULT));
                    }
                    bien = true;
                } catch (Exception x) {
                    android.util.Log.w("Banda", "No se ha guardado", x);
                }
            }
            final String texto = bien ? "Guardado en Descargas: " + nombre : "No se ha podido guardar. Hazlo desde Chrome.";
            runOnUiThread(() -> aviso(texto));
        }
    }

    private static final String AYUDA = "(function(){if(window.bandaAyuda)return;window.bandaAyuda=true;"
            + "window.print=function(){BandaApp.imprimir()};"
            + "var clic=HTMLAnchorElement.prototype.click;"
            + "HTMLAnchorElement.prototype.click=function(){var a=this;"
            + "if(!a.download||!/^(blob|data):/.test(a.href))return clic.call(a);"
            + "fetch(a.href).then(function(r){return r.blob()}).then(function(b){var l=new FileReader();"
            + "l.onload=function(){BandaApp.guardar(a.download,b.type||'application/octet-stream',l.result.split(',')[1])};l.readAsDataURL(b)})};})()";

    private static final String SIN_CONEXION = "<!doctype html><html lang=es><meta name=viewport content='width=device-width'>"
            + "<body style='margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#0a0f1d;color:#fff6e2;font-family:serif;text-align:center'>"
            + "<div style='font-size:60px'>📡</div><h2>Sin conexión</h2><p>Comprueba tu internet y prueba otra vez.</p>"
            + "<a href='" + INICIO + "' style='margin-top:16px;padding:14px 34px;border-radius:30px;background:#edbb4f;color:#2b060c;text-decoration:none;font-size:20px;font-weight:bold'>Probar otra vez</a>";
}
