package app.secondbrain.notes;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private ActivityResultLauncher<Intent> voiceLauncher;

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

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new AndroidVoiceBridge(), "SecondBrainAndroidVoice");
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
}
