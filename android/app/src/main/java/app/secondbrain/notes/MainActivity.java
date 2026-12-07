package app.secondbrain.notes;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private ActivityResultLauncher<Intent> voiceLauncher;
    private ActivityResultLauncher<Intent> installPermissionLauncher;
    private File pendingApkFile;
    private volatile boolean cancelUpdateFlag = false;
    private volatile boolean updateInProgress = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        voiceLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                String transcript = "";
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    ArrayList<String> matches = result
                        .getData()
                        .getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                    if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                        transcript = matches.get(0).trim();
                    }
                }
                deliverVoiceResult(transcript);
            }
        );

        installPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (
                        getPackageManager().canRequestPackageInstalls() &&
                        pendingApkFile != null &&
                        pendingApkFile.exists()
                    ) {
                        File apk = pendingApkFile;
                        pendingApkFile = null;
                        launchApkInstaller(apk);
                    } else {
                        deliverUpdateProgress(
                            "permission_denied",
                            100,
                            0,
                            0,
                            "Разрешите установку приложений для SecondBrain и попробуйте снова"
                        );
                    }
                }
            }
        );

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new AndroidVoiceBridge(), "SecondBrainAndroidVoice");
            webView.addJavascriptInterface(new AndroidUpdaterBridge(), "SecondBrainAndroidUpdater");
        }
    }

    private void deliverVoiceResult(String text) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        String quoted = JSONObject.quote(text);
        webView.post(() ->
            webView.evaluateJavascript(
                "window.sbAndroidVoiceResult && window.sbAndroidVoiceResult(" + quoted + ");",
                null
            )
        );
    }

    private void deliverUpdateProgress(
        String state,
        int progress,
        long downloadedBytes,
        long totalBytes,
        String message
    ) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("state", state);
            payload.put("progress", progress);
            payload.put("downloadedBytes", downloadedBytes);
            payload.put("totalBytes", totalBytes);
            payload.put("message", message != null ? message : "");
            String json = payload.toString();
            webView.post(() ->
                webView.evaluateJavascript(
                    "window.sbAndroidUpdateProgress && window.sbAndroidUpdateProgress(" + json + ");",
                    null
                )
            );
        } catch (Exception ignored) {}
    }

    private void triggerApkInstall(File apkFile) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            pendingApkFile = apkFile;
            deliverUpdateProgress(
                "permission_needed",
                100,
                apkFile.length(),
                apkFile.length(),
                "Разрешите установку из этого источника в открывшемся окне"
            );
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getPackageName())
            );
            try {
                installPermissionLauncher.launch(permIntent);
            } catch (Exception e) {
                deliverUpdateProgress(
                    "error",
                    100,
                    apkFile.length(),
                    apkFile.length(),
                    "Не удалось открыть настройки разрешений"
                );
            }
            return;
        }
        launchApkInstaller(apkFile);
    }

    private void launchApkInstaller(File apkFile) {
        try {
            Uri apkUri = FileProvider.getUriForFile(
                this,
                getApplicationContext().getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(installIntent);
            deliverUpdateProgress("ready", 100, apkFile.length(), apkFile.length(), "");
        } catch (Exception e) {
            deliverUpdateProgress(
                "error",
                0,
                0,
                0,
                "Не удалось запустить системный установщик"
            );
        }
    }

    private HttpURLConnection openFollowingRedirects(String rawUrl) throws Exception {
        String current = rawUrl;
        for (int hop = 0; hop < 6; hop++) {
            if (current == null || !current.startsWith("https://")) {
                throw new IllegalArgumentException("Only HTTPS URLs are allowed");
            }
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "SecondBrain-Android");
            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IllegalStateException("Empty redirect location");
                }
                current = new URL(url, loc).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects");
    }

    private class AndroidVoiceBridge {
        @JavascriptInterface
        public void start(String lang) {
            runOnUiThread(() -> {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                );
                String locale = (lang != null && !lang.isEmpty()) ? lang : "ru-RU";
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale);
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Говорите заметку…");
                try {
                    voiceLauncher.launch(intent);
                } catch (Exception e) {
                    deliverVoiceResult("");
                }
            });
        }
    }

    private class AndroidUpdaterBridge {
        @JavascriptInterface
        public void downloadAndInstall(String apkUrl, String fileName) {
            if (updateInProgress) return;
            if (apkUrl == null || !apkUrl.startsWith("https://")) {
                deliverUpdateProgress("error", 0, 0, 0, "Некорректная ссылка на обновление");
                return;
            }
            updateInProgress = true;
            cancelUpdateFlag = false;
            String safeName = (fileName != null && !fileName.isEmpty())
                ? fileName.replaceAll("[^a-zA-Z0-9._-]", "_")
                : "SecondBrain-update.apk";
            if (!safeName.endsWith(".apk")) {
                safeName = safeName + ".apk";
            }
            final String finalName = safeName;

            new Thread(() -> {
                HttpURLConnection conn = null;
                File targetFile = null;
                try {
                    deliverUpdateProgress("downloading", 0, 0, 0, "");
                    conn = openFollowingRedirects(apkUrl);
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        deliverUpdateProgress("error", 0, 0, 0, "Сервер вернул ошибку " + code);
                        return;
                    }
                    long total = conn.getContentLengthLong();
                    File updatesDir = new File(getCacheDir(), "updates");
                    if (!updatesDir.exists()) {
                        updatesDir.mkdirs();
                    }
                    targetFile = new File(updatesDir, finalName);
                    if (targetFile.exists()) {
                        targetFile.delete();
                    }

                    long downloaded = 0;
                    long lastEmitMs = 0;
                    byte[] buf = new byte[8192];
                    try (
                        InputStream in = conn.getInputStream();
                        FileOutputStream out = new FileOutputStream(targetFile)
                    ) {
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            if (cancelUpdateFlag) {
                                out.close();
                                targetFile.delete();
                                deliverUpdateProgress("cancelled", 0, 0, 0, "");
                                return;
                            }
                            out.write(buf, 0, read);
                            downloaded += read;
                            long now = System.currentTimeMillis();
                            if (now - lastEmitMs >= 120) {
                                lastEmitMs = now;
                                int pct = total > 0 ? (int) Math.min(99, (downloaded * 100) / total) : 0;
                                deliverUpdateProgress("downloading", pct, downloaded, total, "");
                            }
                        }
                        out.flush();
                    }
                    deliverUpdateProgress("downloading", 100, downloaded, total > 0 ? total : downloaded, "");
                    final File readyFile = targetFile;
                    runOnUiThread(() -> triggerApkInstall(readyFile));
                } catch (Exception e) {
                    if (targetFile != null && targetFile.exists()) {
                        targetFile.delete();
                    }
                    deliverUpdateProgress("error", 0, 0, 0, "Не удалось скачать файл обновления");
                } finally {
                    if (conn != null) conn.disconnect();
                    updateInProgress = false;
                }
            }).start();
        }

        @JavascriptInterface
        public void cancelDownload() {
            cancelUpdateFlag = true;
        }
    }
}
