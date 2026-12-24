package com.nawaraltibi.roznama;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle state) {
        registerPlugin(PhonePlugin.class);
        super.onCreate(state);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge().getWebView();
                // An open sheet closes first, then the last page, then the app steps aside.
                web.evaluateJavascript("(() => { const d = [...document.querySelectorAll('dialog[open]')].at(-1); if (d) d.dispatchEvent(new Event('cancel', { cancelable: true })); return !!d; })()", (closed) -> {
                    if ("true".equals(closed)) return;
                    if (web.canGoBack()) web.goBack();
                    else moveTaskToBack(true);
                });
            }
        });
    }

    /** Tapping a reminder shows today, wherever the app was left. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra(Reminders.TODAY, false)) getBridge().getWebView().evaluateJavascript("location.hash = '#/'", null);
    }
}
