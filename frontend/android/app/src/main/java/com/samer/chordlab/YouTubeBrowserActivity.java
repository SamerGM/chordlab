package com.samer.chordlab;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;

/** YouTube inside Chord Lab: browse and search normally, then tap "Get chords of this video". */
public class YouTubeBrowserActivity extends Activity {
    private WebView web;
    private Button fab;
    private String current = "";

    static boolean isVideo(String u) { return u != null && (u.contains("watch?v=") || u.contains("/shorts/") || u.contains("youtu.be/")); }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0D1220"));
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { update(url); }
            @Override public void onPageFinished(WebView v, String url) { update(url); }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));

        fab = new Button(this);
        fab.setText("♪  Get chords of this video");
        fab.setAllCaps(false);
        fab.setTextColor(Color.parseColor("#1A1206"));
        fab.setTextSize(16);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#FFB547"));
        bg.setCornerRadius(80);
        fab.setBackground(bg);
        fab.setElevation(12);
        fab.setPadding(48, 24, 48, 24);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin = 64;
        root.addView(fab, lp);
        fab.setVisibility(View.GONE);
        fab.setOnClickListener(v -> {
            Intent r = new Intent();
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:youtu\\.be/|[?&]v=|/shorts/|/live/)([A-Za-z0-9_-]{11})").matcher(current);
            r.putExtra("url", m.find() ? "https://www.youtube.com/watch?v=" + m.group(1) : current);
            r.putExtra("title", web.getTitle() == null ? "" : web.getTitle().replace(" - YouTube", ""));
            setResult(RESULT_OK, r);
            finish();
        });
        setContentView(root);
        String q = getIntent().getStringExtra("query");
        web.loadUrl(q == null || q.isEmpty() ? "https://m.youtube.com/" : "https://m.youtube.com/results?search_query=" + android.net.Uri.encode(q));
    }

    private void update(String url) {
        current = url;
        fab.setVisibility(isVideo(url) ? View.VISIBLE : View.GONE);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else { setResult(RESULT_CANCELED); super.onBackPressed(); }
    }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
