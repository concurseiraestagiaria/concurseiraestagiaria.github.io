package br.rumoaprovacao.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

/**
 * App de uma tela: o site de estudos roda num WebView, a partir dos arquivos empacotados no app.
 * O progresso fica no armazenamento privado do app (localStorage do WebView) e é copiado
 * automaticamente para Download/RumoAprovacao, que sobrevive a uma desinstalação.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String INICIO = "https://" + HOST + "/assets/www/index.html";
    private static final String PASTA = Environment.DIRECTORY_DOWNLOADS + "/RumoAprovacao";
    private static final int ESCOLHER_ARQUIVO = 1;
    private static final int RESTAURAR_BACKUP = 2;
    private static final int BACKUPS_GUARDADOS = 14;

    private WebView web;
    private ValueCallback<Uri[]> callbackArquivo;
    private final ExecutorService filaBackup = Executors.newSingleThreadExecutor();
    private final AtomicReference<String> backupPendente = new AtomicReference<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        web.setFitsSystemWindows(true);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) {
                    String path = u.getPath() == null ? "" : u.getPath();
                    if (path.toLowerCase(Locale.ROOT).endsWith(".pdf")) { abrirPdf(path); return true; }
                    return false;
                }
                abrirFora(u); // links externos (planalto.gov.br etc.) abrem no navegador
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView v, String url, String msg, android.webkit.JsResult r) {
                new android.app.AlertDialog.Builder(MainActivity.this).setTitle("Rumo à Aprovação").setMessage(msg)
                        .setPositiveButton("OK", (d, w) -> r.confirm()).setOnCancelListener(d -> r.confirm()).show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView v, String url, String msg, android.webkit.JsResult r) {
                new android.app.AlertDialog.Builder(MainActivity.this).setTitle("Rumo à Aprovação").setMessage(msg)
                        .setPositiveButton("Sim", (d, w) -> r.confirm()).setNegativeButton("Cancelar", (d, w) -> r.cancel())
                        .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (callbackArquivo != null) callbackArquivo.onReceiveValue(null);
                callbackArquivo = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Escolher backup"), ESCOLHER_ARQUIVO);
                } catch (ActivityNotFoundException e) {
                    callbackArquivo = null;
                    return false;
                }
                return true;
            }
        });

        web.addJavascriptInterface(new Ponte(), "AndroidApp");
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(INICIO);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == RESTAURAR_BACKUP) {
            String conteudo = "";
            if (res == RESULT_OK && data != null && data.getData() != null) {
                try { conteudo = lerTexto(data.getData()); } catch (Exception e) { avisar("Não consegui ler o arquivo."); }
            }
            web.evaluateJavascript("window.__restaurarBackup && window.__restaurarBackup(" + org.json.JSONObject.quote(conteudo) + ")", null);
            return;
        }
        if (req == ESCOLHER_ARQUIVO && callbackArquivo != null) {
            callbackArquivo.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            callbackArquivo = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    private void abrirFora(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
        catch (ActivityNotFoundException e) { avisar("Nenhum app para abrir este link."); }
    }

    /** Copia o PDF empacotado para o cache e abre no leitor de PDF do celular. */
    private void abrirPdf(String path) {
        String asset = Uri.decode(path.replaceFirst("^/assets/", ""));
        try {
            File dir = new File(getCacheDir(), "pdf");
            if (!dir.exists() && !dir.mkdirs()) throw new Exception("cache");
            File f = new File(dir, new File(asset).getName());
            if (!f.exists()) {
                try (InputStream in = getAssets().open(asset); OutputStream out = new FileOutputStream(f)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
            }
            Uri uri = FileProvider.getUriForFile(this, "br.rumoaprovacao.app.arquivos", f);
            Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            avisar("Instale um leitor de PDF para abrir as provas.");
        } catch (Exception e) {
            avisar("Não consegui abrir o PDF.");
        }
    }

    private void avisar(String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_LONG).show());
    }

    /** Grava (ou sobrescreve, se já temos a Uri) um arquivo em Download/RumoAprovacao. */
    private Uri gravarDownload(Uri existente, String nome, String conteudo, String mime) throws Exception {
        ContentResolver cr = getContentResolver();
        Uri uri = existente;
        if (uri != null) {
            try (OutputStream out = cr.openOutputStream(uri, "wt")) {
                if (out == null) throw new Exception("sem saída");
                out.write(conteudo.getBytes(StandardCharsets.UTF_8));
                return uri;
            } catch (Exception e) {
                uri = null; // arquivo apagado pelo usuário: cria de novo
            }
        }
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, nome);
        v.put(MediaStore.Downloads.MIME_TYPE, mime);
        v.put(MediaStore.Downloads.RELATIVE_PATH, PASTA);
        uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (uri == null) throw new Exception("insert");
        try (OutputStream out = cr.openOutputStream(uri, "wt")) {
            if (out == null) throw new Exception("sem saída");
            out.write(conteudo.getBytes(StandardCharsets.UTF_8));
        }
        return uri;
    }

    private String lerTexto(Uri uri) throws Exception {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) throw new Exception("sem entrada");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private long versaoAtual() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); }
        catch (Exception e) { return 0; }
    }

    /** Métodos chamados pelo JavaScript do site (window.AndroidApp). */
    private class Ponte {
        /**
         * Chamado ao abrir o app com dados. Na primeira abertura de cada versão nova,
         * grava uma cópia do progresso antes de qualquer alteração (backup-atualizacao-*.json).
         */
        @JavascriptInterface
        public synchronized void backupAtualizacao(String json) {
            SharedPreferences p = getSharedPreferences("backup", MODE_PRIVATE);
            long atual = versaoAtual(), anterior = p.getLong("versao", -1);
            if (anterior == atual) return;
            try {
                String quando = new SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.ROOT).format(new Date());
                gravarDownload(null, "backup-atualizacao-" + quando + ".json", json, "application/json");
                p.edit().putLong("versao", atual).apply();
            } catch (Exception ignored) {
                // tenta de novo na próxima abertura
            }
        }

        /** Instalação nova: devolve o backup mais recente que o app consegue ler na pasta, ou "". */
        @JavascriptInterface
        public String lerUltimoBackup() {
            String[] col = { MediaStore.Downloads._ID };
            String where = MediaStore.Downloads.RELATIVE_PATH + " LIKE ? AND " + MediaStore.Downloads.DISPLAY_NAME + " LIKE ?";
            String[] args = { "Download/RumoAprovacao%", "%.json" };
            try (Cursor c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, col, where, args,
                    MediaStore.Downloads.DATE_MODIFIED + " DESC")) {
                while (c != null && c.moveToNext()) {
                    Uri u = android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c.getLong(0));
                    try {
                        String t = lerTexto(u);
                        if (t.contains("\"cards\"")) return t;
                    } catch (Exception ignored) { }
                }
            } catch (Exception ignored) { }
            return "";
        }

        /** Abre o seletor de arquivos já na pasta Download/RumoAprovacao. */
        @JavascriptInterface
        public void escolherBackup() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri(
                        "com.android.externalstorage.documents", "primary:Download/RumoAprovacao"));
                try { startActivityForResult(i, RESTAURAR_BACKUP); }
                catch (ActivityNotFoundException e) { avisar("Não encontrei o seletor de arquivos."); }
            });
        }
        @JavascriptInterface
        public void salvarArquivo(String nome, String conteudo, String mime) {
            try {
                gravarDownload(null, nome, conteudo, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                avisar("Salvo em Downloads/RumoAprovacao/" + nome);
            } catch (Exception e) {
                avisar("Não consegui salvar o arquivo.");
            }
        }

        /**
         * Um arquivo por dia (sobrescrito a cada alteração); mantém os últimos 14 dias.
         * A chamada do JavaScript espera o método Java terminar; gravar no MediaStore pode
         * levar segundos e, nesse tempo, os toques na página não respondem. Por isso a gravação
         * vai para uma thread de fundo e só a versão mais recente do progresso é gravada.
         */
        @JavascriptInterface
        public void backupAuto(String json) {
            if (backupPendente.getAndSet(json) != null) return; // já há gravação na fila: ela pega este json
            filaBackup.execute(() -> {
                String atual = backupPendente.getAndSet(null);
                if (atual != null) gravarBackupAuto(atual);
            });
        }

        private void gravarBackupAuto(String json) {
            SharedPreferences p = getSharedPreferences("backup", MODE_PRIVATE);
            String dia = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
            String chave = "uri-" + dia;
            String salva = p.getString(chave, null);
            try {
                Uri uri = gravarDownload(salva == null ? null : Uri.parse(salva),
                        "backup-auto-" + dia + ".json", json, "application/json");
                if (salva == null || !salva.equals(uri.toString())) {
                    List<String> dias = new ArrayList<>(Arrays.asList(p.getString("dias", "").split(",")));
                    dias.remove("");
                    if (!dias.contains(dia)) dias.add(dia);
                    SharedPreferences.Editor ed = p.edit().putString(chave, uri.toString());
                    while (dias.size() > BACKUPS_GUARDADOS) {
                        String velho = dias.remove(0);
                        String u = p.getString("uri-" + velho, null);
                        if (u != null) try { getContentResolver().delete(Uri.parse(u), null, null); } catch (Exception ignored) { }
                        ed.remove("uri-" + velho);
                    }
                    ed.putString("dias", String.join(",", dias)).apply();
                }
            } catch (Exception ignored) {
                // backup automático é melhor esforço; o progresso continua salvo no app
            }
        }
    }
}
