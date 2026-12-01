package com.samer.chordlab;

import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import okhttp3.OkHttpClient;
import okhttp3.RequestBody;

/** HTTP for NewPipe Extractor, on OkHttp. */
public class NpDownloader extends Downloader {
    private final OkHttpClient client;

    public NpDownloader(OkHttpClient client) { this.client = client; }

    @Override
    public Response execute(Request request) throws IOException, ReCaptchaException {
        byte[] data = request.dataToSend();
        RequestBody body = data != null ? RequestBody.create(data) : null;
        okhttp3.Request.Builder b = new okhttp3.Request.Builder()
                .method(request.httpMethod(), body)
                .url(request.url())
                .addHeader("User-Agent", LinkImportPlugin.UA);
        for (Map.Entry<String, List<String>> h : request.headers().entrySet()) {
            b.removeHeader(h.getKey());
            for (String v : h.getValue()) b.addHeader(h.getKey(), v);
        }
        try (okhttp3.Response r = client.newCall(b.build()).execute()) {
            if (r.code() == 429) throw new ReCaptchaException("reCaptcha challenge requested", request.url());
            String text = r.body() != null ? r.body().string() : null;
            return new Response(r.code(), r.message(), r.headers().toMultimap(), text, r.request().url().toString());
        }
    }
}
