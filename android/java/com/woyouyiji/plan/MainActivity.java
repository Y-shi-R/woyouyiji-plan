package com.woyouyiji.plan;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String EXPORT_DIR = "我有一计";
    private static final String EXPORT_MIME = "application/json";

    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F5F7FA"));
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);

        // 导出备份用的原生桥接（供网页版 window.AndroidBridge.saveExport 调用）
        webView.addJavascriptInterface(new ExportBridge(this), "AndroidBridge");

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient());

        setContentView(webView);
        webView.loadUrl("file:///android_asset/web/index.html");
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    // ---------- 导出备份桥接 ----------

    public static class ExportBridge {
        private final Context context;

        ExportBridge(Context context) {
            this.context = context.getApplicationContext();
        }

        /**
         * 把导出的 JSON 文本保存为文件。
         * 返回 "OK:显示路径" 表示成功，"ERR:原因" 表示失败。
         */
        @JavascriptInterface
        public String saveExport(String fileName, String content) {
            try {
                String safeName = sanitizeFileName(fileName);
                if (safeName.isEmpty()) {
                    return "ERR:文件名无效";
                }
                byte[] data = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    return saveToDownloads(safeName, data);
                }
                return saveToAppDir(safeName, data);
            } catch (Exception e) {
                String message = e.getMessage();
                return "ERR:" + (message == null || message.isEmpty() ? "保存失败，请重试" : message);
            }
        }

        // Android 10+：写入公共「下载」目录，无需存储权限
        private String saveToDownloads(String name, byte[] data) throws Exception {
            ContentResolver resolver = context.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, name);
            values.put(MediaStore.Downloads.MIME_TYPE, EXPORT_MIME);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + EXPORT_DIR);
            values.put(MediaStore.Downloads.IS_PENDING, 1);

            Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                return "ERR:无法创建导出文件";
            }

            OutputStream out = null;
            try {
                out = resolver.openOutputStream(uri);
                if (out == null) {
                    throw new IllegalStateException("无法写入导出文件");
                }
                out.write(data);
                out.flush();
            } catch (Exception e) {
                try {
                    if (out != null) {
                        out.close();
                    }
                } catch (Exception ignored) {
                    // 清理阶段忽略关闭异常
                }
                out = null;
                resolver.delete(uri, null, null);
                throw e;
            } finally {
                if (out != null) {
                    try {
                        out.close();
                    } catch (Exception ignored) {
                        // 关闭失败不影响已写入内容
                    }
                }
            }

            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, done, null, null);

            String savedName = queryDisplayName(resolver, uri, name);
            return "OK:" + Environment.DIRECTORY_DOWNLOADS + "/" + EXPORT_DIR + "/" + savedName;
        }

        // Android 7-9：退回应用专属外部目录，同样无需申请权限
        private String saveToAppDir(String name, byte[] data) throws Exception {
            File base = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (base == null) {
                base = context.getFilesDir();
            }
            File dir = new File(base, EXPORT_DIR);
            if (!dir.exists() && !dir.mkdirs()) {
                return "ERR:无法创建导出目录";
            }
            File target = new File(dir, name);
            FileOutputStream fos = new FileOutputStream(target);
            try {
                fos.write(data);
                fos.flush();
            } finally {
                try {
                    fos.close();
                } catch (Exception ignored) {
                    // 关闭失败不影响已写入内容
                }
            }
            return "OK:" + target.getAbsolutePath();
        }

        private static String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
            Cursor cursor = null;
            try {
                cursor = resolver.query(uri, new String[]{MediaStore.Downloads.DISPLAY_NAME}, null, null, null);
                if (cursor != null && cursor.moveToFirst()) {
                    String value = cursor.getString(0);
                    if (value != null && !value.isEmpty()) {
                        return value;
                    }
                }
            } catch (Exception ignored) {
                // 查询失败时用原始文件名
            } finally {
                if (cursor != null) {
                    try {
                        cursor.close();
                    } catch (Exception ignored) {
                        // 忽略关闭异常
                    }
                }
            }
            return fallback;
        }

        private static String sanitizeFileName(String raw) {
            if (raw == null) {
                return "";
            }
            String name = raw.trim();
            int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
            if (slash >= 0) {
                name = name.substring(slash + 1);
            }
            name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
                return "";
            }
            if (!name.toLowerCase().endsWith(".json")) {
                name = name + ".json";
            }
            return name;
        }
    }
}
