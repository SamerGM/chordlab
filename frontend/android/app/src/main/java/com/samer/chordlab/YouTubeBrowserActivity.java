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

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        sc = "soundcloud".equals(getIntent().getStringExtra("site"));
        webMode = "web".equals(getIntent().getStringExtra("site"));
        int navy = Color.parseColor("#0D1220"), amber = Color.parseColor("#FFB547"), ink = Color.parseColor("#1A1206");

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(navy);
        android.widget.LinearLayout col = new android.widget.LinearLayout(this);
        col.setOrientation(android.widget.LinearLayout.VERTICAL);

        // Chord Lab top bar: amber back bubble + search box (always there to search again)
        android.widget.LinearLayout topBar = new android.widget.LinearLayout(this);
        topBar.setOrientation(android.widget.LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(12), dp(8), dp(12), dp(8));
        topBar.setBackgroundColor(navy);
        android.widget.ImageButton back = new android.widget.ImageButton(this);
        back.setImageResource(R.drawable.ic_cl_back);
        GradientDrawable bb = new GradientDrawable();
        bb.setShape(GradientDrawable.OVAL);
        bb.setColor(Color.argb(41, 255, 181, 71));
        bb.setStroke(dp(1), Color.argb(90, 255, 181, 71));
        back.setBackground(bb);
        back.setContentDescription("Back");
        back.setOnClickListener(v -> goBack());
        topBar.addView(back, new android.widget.LinearLayout.LayoutParams(dp(42), dp(42)));

        final android.widget.EditText search = new android.widget.EditText(this);
        search.setHint(webMode ? "Search the web" : sc ? "Search SoundCloud" : "Search YouTube");
        search.setHintTextColor(Color.parseColor("#8B93A7"));
        search.setTextColor(Color.parseColor("#E8ECF5"));
        search.setTextSize(15);
        search.setSingleLine(true);
        search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        search.setInputType(android.text.InputType.TYPE_CLASS_TEXT);
        search.setCompoundDrawablesRelativeWithIntrinsicBounds(android.R.drawable.ic_menu_search, 0, 0, 0);
        search.setCompoundDrawablePadding(dp(8));
        GradientDrawable sb = new GradientDrawable();
        sb.setColor(Color.parseColor("#161D30"));
        sb.setCornerRadius(dp(14));
        sb.setStroke(dp(1), Color.parseColor("#2A3350"));
        search.setBackground(sb);
        search.setPadding(dp(12), 0, dp(12), 0);
        search.setOnEditorActionListener((v, id, e) -> {
            String q = search.getText().toString().trim();
            if (q.isEmpty()) return true;
            web.loadUrl(webMode ? "https://duckduckgo.com/?q=" + android.net.Uri.encode(q)
                : sc ? "https://m.soundcloud.com/search?q=" + android.net.Uri.encode(q)
                : "https://m.youtube.com/results?search_query=" + android.net.Uri.encode(q));
            android.view.inputmethod.InputMethodManager im = (android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (im != null) im.hideSoftInputFromWindow(search.getWindowToken(), 0);
            search.clearFocus();
            return true;
        });
        android.widget.LinearLayout.LayoutParams slp = new android.widget.LinearLayout.LayoutParams(0, dp(44), 1f);
        slp.setMarginStart(dp(10));
        topBar.addView(search, slp);
        col.addView(topBar, new android.widget.LinearLayout.LayoutParams(-1, -2));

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
        col.addView(web, new android.widget.LinearLayout.LayoutParams(-1, 0, 1f));
        root.addView(col, new FrameLayout.LayoutParams(-1, -1));

        // Big, clear "Get chords" button across the bottom
        fab = new Button(this);
        fab.setText(webMode ? "Use the copied lyrics" : sc ? "\u266A  Get the chords of this song" : "\u266A  Get the chords of this video");
        fab.setAllCaps(false);
        fab.setTextColor(ink);
        fab.setTextSize(18);
        fab.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(amber);
        bg.setCornerRadius(dp(30));
        bg.setStroke(dp(2), ink);
        fab.setBackground(bg);
        fab.setElevation(dp(10));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-1, dp(60), Gravity.BOTTOM);
        lp.setMargins(dp(16), 0, dp(16), dp(24));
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
        if (!none) search.setText(q);
        if (webMode) { String u = getIntent().getStringExtra("url"); web.loadUrl(u == null || u.isEmpty() ? "https://duckduckgo.com/" : u); fab.setVisibility(View.VISIBLE); }
        else if (sc) web.loadUrl(none ? "https://m.soundcloud.com/" : "https://m.soundcloud.com/search?q=" + android.net.Uri.encode(q));
        else web.loadUrl(none ? "https://m.youtube.com/" : "https://m.youtube.com/results?search_query=" + android.net.Uri.encode(q));
    }

    private void update(String url) {
        current = url;
        boolean show = webMode || (sc ? isTrack(url) : isVideo(url));
        if (show && fab.getVisibility() != View.VISIBLE) {
            fab.setVisibility(View.VISIBLE);
            fab.setScaleX(.85f); fab.setScaleY(.85f);
            fab.animate().scaleX(1f).scaleY(1f).setDuration(220).start();
        } else if (!show) fab.setVisibility(View.GONE);
    }

    private void goBack() {
        if (web.canGoBack()) web.goBack();
        else { setResult(RESULT_CANCELED); finish(); }
    }

    @Override
    public void onBackPressed() { goBack(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
