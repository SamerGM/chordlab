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

/** YouTube or SoundCloud inside Chord Lab: browse and search normally, then tap "Get chords". */
public class YouTubeBrowserActivity extends Activity {
    private WebView web;
    private Button fab;
    private String current = "";
    private boolean sc = false;
    private boolean webMode = false;

    static boolean isVideo(String u) { return u != null && (u.contains("watch?v=") || u.contains("/shorts/") || u.contains("youtu.be/")); }

    private static final java.util.Set<String> SC_RESERVED = new java.util.HashSet<>(java.util.Arrays.asList(
        "search", "discover", "you", "stream", "upload", "charts", "stations", "pages", "settings", "messages", "notifications",
        "people", "tags", "popular", "terms-of-use", "mobile", "signin", "login", "feed", "home", "jobs", "imprint", "creators", "artists", "playlists"));
    /** A single SoundCloud track: soundcloud.com/<artist>/<track> (not sets, likes, reposts...). */
    static boolean isTrack(String u) {
        if (u == null) return false;
        try {
            android.net.Uri x = android.net.Uri.parse(u);
            String h = x.getHost() == null ? "" : x.getHost();
            if (!h.endsWith("soundcloud.com")) return false;
            java.util.List<String> p = x.getPathSegments();
            if (p.size() != 2 || SC_RESERVED.contains(p.get(0))) return false;
            String t = p.get(1);
            return !(t.equals("sets") || t.equals("likes") || t.equals("reposts") || t.equals("tracks") || t.equals("albums") || t.equals("popular-tracks") || t.equals("followers") || t.equals("following") || t.equals("comments"));
        } catch (Exception e) { return false; }
    }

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
        sc = "soundcloud".equals(getIntent().getStringExtra("site"));
        webMode = "web".equals(getIntent().getStringExtra("site"));
        fab.setText(webMode ? "Use the copied lyrics" : sc ? "♪  Get chords of this song" : "♪  Get chords of this video");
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
            if (webMode) {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                String txt = "";
                if (cm != null && cm.hasPrimaryClip() && cm.getPrimaryClip() != null && cm.getPrimaryClip().getItemCount() > 0) {
                    CharSequence cs = cm.getPrimaryClip().getItemAt(0).coerceToText(this);
                    txt = cs == null ? "" : cs.toString().trim();
                }
                if (txt.isEmpty()) {
                    android.widget.Toast.makeText(this, "Select the lyrics and tap Copy first", android.widget.Toast.LENGTH_LONG).show();
                    return;
                }
                r.putExtra("text", txt);
                r.putExtra("url", current);
                setResult(RESULT_OK, r); finish(); return;
            }
            if (sc) {
                android.net.Uri x = android.net.Uri.parse(current);
                r.putExtra("url", "https://soundcloud.com" + x.getPath());
                String tt = web.getTitle() == null ? "" : web.getTitle();
                int bar = tt.indexOf(" | ");
                tt = bar > 0 ? tt.substring(0, bar) : tt;
                if (tt.startsWith("Stream ")) tt = tt.substring(7);
                r.putExtra("title", tt);
                setResult(RESULT_OK, r); finish(); return;
            }
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:youtu\\.be/|[?&]v=|/shorts/|/live/)([A-Za-z0-9_-]{11})").matcher(current);
            r.putExtra("url", m.find() ? "https://www.youtube.com/watch?v=" + m.group(1) : current);
            r.putExtra("title", web.getTitle() == null ? "" : web.getTitle().replace(" - YouTube", ""));
            setResult(RESULT_OK, r);
            finish();
        });
        setContentView(root);
        String q = getIntent().getStringExtra("query");
        boolean none = q == null || q.isEmpty();
        if (webMode) { String u = getIntent().getStringExtra("url"); web.loadUrl(u == null || u.isEmpty() ? "https://duckduckgo.com/" : u); fab.setVisibility(View.VISIBLE); }
        else if (sc) web.loadUrl(none ? "https://m.soundcloud.com/" : "https://m.soundcloud.com/search?q=" + android.net.Uri.encode(q));
        else web.loadUrl(none ? "https://m.youtube.com/" : "https://m.youtube.com/results?search_query=" + android.net.Uri.encode(q));
    }

    private void update(String url) {
        current = url;
        fab.setVisibility(webMode || (sc ? isTrack(url) : isVideo(url)) ? View.VISIBLE : View.GONE);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else { setResult(RESULT_CANCELED); super.onBackPressed(); }
    }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
