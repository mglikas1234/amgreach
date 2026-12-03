package gr.amgreach.customer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;

/**
 * AMGReach apps for Android (customer, shop and courier; one project, three apps).
 * It opens the live AMGReach site, so every update published on GitHub reaches the app at once.
 * Links to Google Maps, phone calls and SMS open in the phone's own apps.
 */
public class MainActivity extends AppCompatActivity {
    static final String HOME = BuildConfig.HOME; // customer, shop or courier page, set per app in build.gradle
    private WebView web;

    /** Pages that stay inside the app: the AMGReach site and the Google services it needs (SMS check, maps). */
    static boolean inside(Uri u) {
        String h = u.getHost();
        if (h == null) return false;
        if (h.equals("mykai.food") || h.equals("www.mykai.food")) return true;
        if (h.equals("mglikas1234.github.io")) return u.getPath() != null && u.getPath().startsWith("/amgreach");
        return h.endsWith("firebaseapp.com") || h.equals("www.google.com") || h.equals("www.gstatic.com")
            || h.equals("www.recaptcha.net") || h.endsWith("googleapis.com")
            || (h.equals("maps.google.com") && u.toString().contains("output=embed"));
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " " + BuildConfig.UA);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme()) || inside(u)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no app for this link */ }
                return true;
            }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadUrl("file:///android_asset/offline.html");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (ActivityCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(MainActivity.this, new String[]{Manifest.permission.ACCESS_FINE_LOCATION}, 1);
                }
                cb.invoke(origin, true, false);
            }
        });
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
