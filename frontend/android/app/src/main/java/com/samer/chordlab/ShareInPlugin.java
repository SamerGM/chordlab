package com.samer.chordlab;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * "Share to Chord Lab" from other apps: lyrics text (Tasbe7na, WhatsApp, notes), YouTube / SoundCloud links,
 * audio and video files. The shared item waits here until the web app picks it up.
 */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    private static JSObject pending = null;
    private static ShareInPlugin instance = null;

    @Override
    public void load() { instance = this; }

    static void handle(android.content.Context ctx, Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        JSObject o = new JSObject();
        String type = intent.getType() == null ? "" : intent.getType();
        try {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream != null && (type.startsWith("audio/") || type.startsWith("video/") || type.startsWith("application/"))) {
                String name = "shared";
                try (Cursor c = ctx.getContentResolver().query(stream, null, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                        if (i >= 0) name = c.getString(i);
                    }
                }
                File out = new File(ctx.getCacheDir(), "share-" + System.currentTimeMillis() + "-" + name.replaceAll("[^\\w.\\-]+", "_"));
                try (InputStream in = ctx.getContentResolver().openInputStream(stream); OutputStream os = new FileOutputStream(out)) {
                    byte[] buf = new byte[1 << 16];
                    int n;
                    while (in != null && (n = in.read(buf)) > 0) os.write(buf, 0, n);
                }
                o.put("kind", "file");
                o.put("path", out.getAbsolutePath());
                o.put("name", name);
                o.put("mime", type);
            } else {
                String text = intent.getStringExtra(Intent.EXTRA_TEXT);
                if (text == null) return;
                o.put("kind", "text");
                o.put("text", text);
                String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                o.put("subject", subject == null ? "" : subject);
            }
            o.put("at", System.currentTimeMillis());
            pending = o;
            if (instance != null) instance.notifyListeners("shared", o, true);
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject r = new JSObject();
        if (pending != null) r.put("item", pending);
        pending = null;
        call.resolve(r);
    }
}
