package com.samer.chordlab;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import androidx.activity.result.ActivityResult;
import android.content.Intent;

import com.getcapacitor.JSArray;

import org.schabi.newpipe.extractor.Image;
import org.schabi.newpipe.extractor.InfoItem;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.ServiceList;
import org.schabi.newpipe.extractor.search.SearchInfo;
import org.schabi.newpipe.extractor.stream.StreamInfoItem;
import org.schabi.newpipe.extractor.StreamingService;
import org.schabi.newpipe.extractor.exceptions.ExtractionException;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.DeliveryMethod;
import org.schabi.newpipe.extractor.stream.StreamInfo;
import org.schabi.newpipe.extractor.stream.SubtitlesStream;
import org.schabi.newpipe.extractor.stream.Description;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Downloads the audio of a YouTube / SoundCloud / Bandcamp / PeerTube link (NewPipe Extractor), or any direct
 * audio/video file link, into the app's cache so the on-device engine can analyse it. No server involved.
 */
@CapacitorPlugin(name = "LinkImport")
public class LinkImportPlugin extends Plugin {
    static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";
    private static boolean initialised = false;
    private final OkHttpClient http = new OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).followRedirects(true).build();

    private synchronized void init() {
        if (!initialised) {
            NewPipe.init(new NpDownloader(http));
            initialised = true;
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "").trim();
        if (url.isEmpty()) { call.reject("No link given"); return; }
        new Thread(() -> {
            try {
                init();
                JSObject ret;
                StreamingService service = null;
                try { service = NewPipe.getServiceByUrl(url); } catch (ExtractionException ignored) { }
                if (service != null) ret = fromService(service, url);
                else ret = direct(url, "Untitled", "");
                call.resolve(ret);
            } catch (Exception e) {
                String msg = e.getMessage() == null ? e.toString() : e.getMessage();
                call.reject("Could not download this link: " + msg);
            }
        }).start();
    }

    /** Search YouTube or SoundCloud on the phone (no API key, no server). */
    @PluginMethod
    public void search(PluginCall call) {
        String q = call.getString("query", "").trim();
        String source = call.getString("source", "youtube");
        if (q.isEmpty()) { JSObject r = new JSObject(); r.put("results", new JSArray()); call.resolve(r); return; }
        new Thread(() -> {
            try {
                init();
                boolean sc = "soundcloud".equals(source);
                StreamingService svc = sc ? ServiceList.SoundCloud : ServiceList.YouTube;
                String filter = sc ? "tracks" : "videos";
                SearchInfo info = SearchInfo.getInfo(svc, svc.getSearchQHFactory().fromQuery(q, Collections.singletonList(filter), ""));
                JSArray arr = new JSArray();
                for (InfoItem it : info.getRelatedItems()) {
                    if (!(it instanceof StreamInfoItem)) continue;
                    StreamInfoItem s = (StreamInfoItem) it;
                    JSObject o = new JSObject();
                    o.put("url", s.getUrl());
                    o.put("title", s.getName());
                    o.put("channel", s.getUploaderName() == null ? "" : s.getUploaderName());
                    o.put("duration", s.getDuration());
                    o.put("views", s.getViewCount());
                    o.put("source", sc ? "soundcloud" : "youtube");
                    List<Image> th = s.getThumbnails();
                    if (th != null && !th.isEmpty()) o.put("thumbnail", th.get(th.size() > 1 ? 1 : 0).getUrl());
                    arr.put(o);
                    if (arr.length() >= 15) break;
                }
                JSObject r = new JSObject();
                r.put("results", arr);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Search failed: " + (e.getMessage() == null ? e.toString() : e.getMessage()));
            }
        }).start();
    }

    /** Title, channel, description and the uploader's own subtitles (not auto-generated) of a video. */
    @PluginMethod
    public void info(PluginCall call) {
        String url = call.getString("url", "").trim();
        new Thread(() -> {
            try {
                init();
                StreamInfo info = StreamInfo.getInfo(NewPipe.getServiceByUrl(url), url);
                JSObject r = new JSObject();
                r.put("title", info.getName());
                r.put("channel", info.getUploaderName() == null ? "" : info.getUploaderName());
                Description d = info.getDescription();
                r.put("description", d == null ? "" : d.getContent());
                r.put("descriptionType", d == null ? 0 : d.getType());
                JSArray subs = new JSArray();
                for (SubtitlesStream st : info.getSubtitles()) {
                    JSObject o = new JSObject();
                    o.put("lang", st.getLanguageTag());
                    o.put("auto", st.isAutoGenerated());
                    o.put("format", st.getFormat() == null ? "" : st.getFormat().getSuffix());
                    o.put("url", st.getContent());
                    subs.put(o);
                }
                r.put("subtitles", subs);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Could not read the video: " + (e.getMessage() == null ? e.toString() : e.getMessage()));
            }
        }).start();
    }

    /** Open YouTube inside the app; resolves with the video the user picked ({url, title}) or {url: ""}. */
    @PluginMethod
    public void browse(PluginCall call) {
        Intent i = new Intent(getContext(), YouTubeBrowserActivity.class);
        i.putExtra("query", call.getString("query", ""));
        i.putExtra("site", call.getString("site", "youtube"));
        i.putExtra("url", call.getString("url", ""));
        startActivityForResult(call, i, "browseResult");
    }

    @ActivityCallback
    private void browseResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        Intent d = result.getData();
        r.put("url", d == null ? "" : d.getStringExtra("url"));
        r.put("title", d == null ? "" : d.getStringExtra("title"));
        r.put("text", d == null || d.getStringExtra("text") == null ? "" : d.getStringExtra("text"));
        call.resolve(r);
    }

    /** Plain GET for lyrics pages (no CORS on the phone). Text only, max 3 MB. */
    @PluginMethod
    public void httpGet(PluginCall call) {
        String url = call.getString("url", "").trim();
        if (!url.startsWith("https://")) { call.reject("https only"); return; }
        new Thread(() -> {
            try (Response resp = http.newCall(new Request.Builder().url(url).header("User-Agent", UA)
                    .header("Accept-Language", "ar,en;q=0.8").build()).execute()) {
                JSObject r = new JSObject();
                r.put("status", resp.code());
                String body = resp.body() == null ? "" : resp.body().string();
                if (body.length() > 3_000_000) body = body.substring(0, 3_000_000);
                r.put("body", body);
                r.put("url", resp.request().url().toString());
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Fetch failed: " + (e.getMessage() == null ? e.toString() : e.getMessage()));
            }
        }).start();
    }

    private JSObject fromService(StreamingService service, String url) throws Exception {
        StreamInfo info = StreamInfo.getInfo(service, url);
        AudioStream best = null;
        for (AudioStream s : info.getAudioStreams()) {
            if (s.getDeliveryMethod() != DeliveryMethod.PROGRESSIVE_HTTP) continue;
            if (best == null || score(s) > score(best)) best = s;
        }
        if (best == null) throw new Exception("this link only offers streaming formats that can't be saved");
        String ext = best.getFormat() != null ? "." + best.getFormat().getSuffix() : ".m4a";
        File out = new File(getContext().getCacheDir(), "link-" + System.currentTimeMillis() + ext);
        fetch(best.getContent(), out, url.contains("youtu"));
        JSObject r = new JSObject();
        r.put("path", out.getAbsolutePath());
        r.put("title", info.getName());
        r.put("artist", info.getUploaderName() == null ? "" : info.getUploaderName());
        r.put("ext", ext);
        return r;
    }

    private static int score(AudioStream s) {
        String suf = s.getFormat() == null ? "" : s.getFormat().getSuffix().toLowerCase(Locale.ROOT);
        int pref = suf.equals("m4a") ? 1000 : suf.equals("webm") || suf.equals("opus") ? 900 : suf.equals("mp3") ? 950 : 0;
        return pref + Math.min(s.getAverageBitrate(), 320);
    }

    private JSObject direct(String url, String title, String artist) throws Exception {
        String path = url.split("\\?")[0];
        String ext = path.contains(".") ? path.substring(path.lastIndexOf('.')).toLowerCase(Locale.ROOT) : ".m4a";
        if (ext.length() > 6) ext = ".m4a";
        File out = new File(getContext().getCacheDir(), "link-" + System.currentTimeMillis() + ext);
        fetch(url, out, false);
        String name = path.substring(path.lastIndexOf('/') + 1);
        JSObject r = new JSObject();
        r.put("path", out.getAbsolutePath());
        r.put("title", name.isEmpty() ? title : name.replaceAll("\\.[A-Za-z0-9]+$", ""));
        r.put("artist", artist);
        r.put("ext", ext);
        return r;
    }

    /** YouTube throttles single long requests, so its streams are fetched in ranged pieces. */
    private void fetch(String url, File out, boolean chunked) throws Exception {
        try (FileOutputStream fo = new FileOutputStream(out)) {
            if (!chunked) {
                try (Response r = http.newCall(new Request.Builder().url(url).header("User-Agent", UA).build()).execute()) {
                    if (!r.isSuccessful() || r.body() == null) throw new Exception("HTTP " + r.code());
                    copy(r.body().byteStream(), fo);
                }
                return;
            }
            long pos = 0, piece = 4L << 20;
            while (true) {
                String u = url + (url.contains("?") ? "&" : "?") + "range=" + pos + "-" + (pos + piece - 1);
                try (Response r = http.newCall(new Request.Builder().url(u).header("User-Agent", UA).build()).execute()) {
                    if (!r.isSuccessful() || r.body() == null) {
                        if (pos > 0 && (r.code() == 416 || r.code() == 400)) break;
                        throw new Exception("HTTP " + r.code());
                    }
                    long n = copy(r.body().byteStream(), fo);
                    pos += n;
                    if (n < piece) break;
                }
            }
        }
        if (out.length() < 1024) throw new Exception("empty download");
    }

    private static long copy(InputStream in, FileOutputStream fo) throws Exception {
        byte[] buf = new byte[64 * 1024];
        long total = 0;
        int n;
        while ((n = in.read(buf)) > 0) { fo.write(buf, 0, n); total += n; }
        return total;
    }
}
