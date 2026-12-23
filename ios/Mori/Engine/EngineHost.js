// Mori native engine host
// GNU General Public License v3.0 — (C) 2026 coflyn & contributors.
//
// Runs the shared scraper core (public/js/scrapers/bundle.js) inside a hidden
// WKWebView. Every network request the scrapers make is routed through
// `window.Capacitor.Plugins.CapacitorHttp`, which is implemented natively with
// URLSession (see EngineHTTP.swift). Nothing else of the old web UI is loaded.
(function () {
  "use strict";

  // ── Config store (replaces the web app's localStorage) ─────────────────
  const store = new Map([
    ["mori_request_timeout", "30"],
    ["mori_header_spoofing", "true"],
    ["mori_bypass_ssl", "false"],
    ["mori_force_ipv4", "false"],
    ["mori_doh", "off"],
    ["mori_user_agent", "default"],
  ]);
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };

  function setConfig(cfg) {
    if (!cfg || typeof cfg !== "object") return;
    for (const [k, v] of Object.entries(cfg)) {
      if (v === null || v === undefined) store.delete(k);
      else store.set(k, String(v));
    }
  }

  const post = (name, payload) => window.webkit.messageHandlers[name].postMessage(payload);
  const log = (...args) => {
    try {
      post("moriLog", args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
    } catch (_) {}
  };

  // ── Native HTTP bridge (CapacitorHttp-compatible) ───────────────────────
  function normalizeBody(data) {
    if (data === undefined || data === null) return data;
    if (typeof URLSearchParams !== "undefined" && data instanceof URLSearchParams) return data.toString();
    if (typeof FormData !== "undefined" && data instanceof FormData) {
      const obj = {};
      for (const [k, v] of data.entries()) obj[k] = String(v);
      return obj;
    }
    if (typeof data === "object") {
      try {
        return JSON.parse(JSON.stringify(data));
      } catch (_) {
        return String(data);
      }
    }
    return typeof data === "string" ? data : String(data);
  }

  async function nativeRequest(method, o) {
    o = o || {};
    const payload = {
      method: (o.method || method || "GET").toUpperCase(),
      url: String(o.url || ""),
      headers: o.headers || {},
      responseType: o.responseType || "text",
      timeout: Number(o.connectTimeout || o.readTimeout || 30000),
      disableSSLValidation: !!o.disableSSLValidation,
    };
    if (o.params) payload.params = normalizeBody(o.params);
    if (o.data !== undefined) payload.data = normalizeBody(o.data);
    if (o.redirect) payload.redirect = String(o.redirect);
    const res = await post("moriHttp", payload);
    return res;
  }

  const CapacitorHttp = {
    request: (o) => nativeRequest(o && o.method, o),
    get: (o) => nativeRequest("GET", o),
    post: (o) => nativeRequest("POST", o),
    put: (o) => nativeRequest("PUT", o),
    patch: (o) => nativeRequest("PATCH", o),
    delete: (o) => nativeRequest("DELETE", o),
  };

  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => "ios",
    Plugins: { CapacitorHttp },
  };

  // ── Dependencies expected by the bundled core (window.__moriDeps) ───────
  const CHROME_DESKTOP_UA =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
  const CHROME_MOBILE_UA =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  const CHROME_UA =
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Mobile Safari/537.36";
  const UA_PRESETS = { default: CHROME_UA, chrome: CHROME_UA, safari: CHROME_MOBILE_UA, desktop: CHROME_DESKTOP_UA };

  function getUserAgent() {
    const mode = storage.getItem("mori_user_agent") || "default";
    return UA_PRESETS[mode] || UA_PRESETS.default;
  }

  function getCookiesFromHeaders(headers) {
    const raw = (headers && (headers["Set-Cookie"] || headers["set-cookie"])) || "";
    if (!raw) return "";
    if (Array.isArray(raw)) return raw.map((c) => c.split(";")[0]).join("; ");
    return raw
      .split(/,(?=\s*[^;,=]+=[^;]*)/)
      .map((c) => c.trim().split(";")[0])
      .filter((c) => c && c.includes("="))
      .join("; ");
  }

  function serializeData(obj) {
    return Object.keys(obj)
      .map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(obj[key]))
      .join("&");
  }

  function decodeSnapSave(data) {
    try {
      const regex = /eval\(function\(h,u,n,t,e,r\)\{.*?\}\("(.*?)",(\d+),"(.*?)",(\d+),(\d+),(\d+)\)\)/;
      const match = data.match(regex);
      if (match) {
        const h = match[1],
          n = match[3],
          t = parseInt(match[4]),
          e = parseInt(match[5]);
        const delimiter = n[e],
          parts = h.split(delimiter);
        let decoded = "";
        for (const s of parts) {
          if (s === "") continue;
          let val = 0;
          for (let j = 0; j < s.length; j++) val += n.indexOf(s[j]) * Math.pow(e, s.length - 1 - j);
          decoded += String.fromCharCode(val - t);
        }
        return decodeURIComponent(escape(decoded));
      }
      return data;
    } catch (_) {
      return data;
    }
  }

  function extractFinalUrl(input) {
    if (!input) return null;
    let raw = input.trim().replace(/^["'\\]+|["'\\]+$/g, ""),
      isRender = false;
    if (raw.includes("get_progressApi") || raw.includes("get_progress")) {
      isRender = true;
      const tokenMatch = raw.match(/token=([^&'"]+)/);
      if (tokenMatch) raw = tokenMatch[1];
    }
    if (raw.includes(".") && !raw.startsWith("http")) {
      try {
        const payloadPart = raw.split(".")[1];
        if (payloadPart) {
          const payload = JSON.parse(atob(payloadPart));
          if (payload.video_url) return { url: payload.video_url, isRender: true };
          if (payload.url) return { url: payload.url, isRender: false };
        }
      } catch (_) {}
    }
    if (raw.startsWith("//")) return { url: "https:" + raw, isRender };
    if (raw.startsWith("/")) return { url: "https://snapsave.app" + raw, isRender };
    return { url: raw, isRender };
  }

  function cleanUrl(url) {
    if (!url) return "";
    try {
      const u = new URL(url);
      ["igsh", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "s", "t", "si", "feature"].forEach((p) =>
        u.searchParams.delete(p),
      );
      const h = u.hostname;
      if (h.includes("tiktok.com") || h.includes("tt.site")) {
        u.search = "";
      } else if (h.includes("youtube.com") || h.includes("youtu.be")) {
        // Shorts → standard watch link (upstream #20)
        const shortsMatch = u.pathname.match(/\/shorts\/([^"&?/\s]{11})/i);
        if (shortsMatch) return `https://www.youtube.com/watch?v=${shortsMatch[1]}`;
        if (h.includes("youtube.com") && u.searchParams.has("v")) {
          const v = u.searchParams.get("v");
          u.search = "";
          u.searchParams.set("v", v);
        }
      } else if (/xiaohongshu\.com|rednote\.com|xhslink\.com|xhslink\.cn/.test(h)) {
        // keep xsec_token
      } else if (h.includes("bilibili.com") || h.includes("bilibili.tv")) {
        // Keep multi-part episode param (?p=) while stripping trackers (upstream #23)
        const part = u.searchParams.get("p");
        u.search = "";
        if (part) u.searchParams.set("p", part);
      } else if (/terabox|1024tera|nephobox|4funbox|mirrobox|momerybox|tibibox/.test(h)) {
        // keep surl
      } else if (!h.includes("facebook.com")) {
        if (!u.searchParams.has("id") && !u.searchParams.has("story_fbid")) u.search = "";
      }
      return u.href.replace(/\/$/, "");
    } catch (_) {
      return url.split("?")[0].replace(/\/$/, "");
    }
  }

  const TRAILING_PUNCT = /[。，,；;）】、！？…」』)\]\}"']+$/u;

  function extractCleanUrl(text) {
    if (!text || typeof text !== "string") return "";
    const match = text.match(/https?:\/\/[^\s]+/i);
    let clean = match ? match[0] : text.trim();
    if (!clean) return "";
    clean = clean.replace(/[\u200B-\u200D\uFEFF]/g, "");
    let prev = "";
    while (clean && clean !== prev) {
      prev = clean;
      clean = clean.replace(TRAILING_PUNCT, "");
    }
    if (!clean) return "";
    if (!clean.startsWith("http://") && !clean.startsWith("https://")) clean = "https://" + clean;
    return cleanUrl(clean);
  }

  const utils = {
    CHROME_UA,
    CHROME_DESKTOP_UA,
    CHROME_MOBILE_UA,
    SAFARI_MOBILE_UA: CHROME_MOBILE_UA,
    UA_PRESETS,
    CapacitorHttp,
    getUserAgent,
    getCookiesFromHeaders,
    serializeData,
    decodeSnapSave,
    extractFinalUrl,
    cleanUrl,
    extractCleanUrl,
    getCleanUrl: extractCleanUrl,
  };
  window.__moriDeps = {
    utils,
    urlUtils: { cleanUrl, extractCleanUrl, getCleanUrl: extractCleanUrl },
    core: { t: (k) => k, currentLang: "en" },
  };

  // ── Core loader ─────────────────────────────────────────────────────────
  let core = null;
  function boot(bundleText) {
    core = null;
    window.__MoriCoreScrapers = undefined;
    const fn = new Function(
      "localStorage",
      bundleText +
        "\nreturn typeof __MoriCoreScrapers !== 'undefined' ? __MoriCoreScrapers : (typeof window !== 'undefined' ? window.__MoriCoreScrapers : null);",
    );
    const mod = fn(storage);
    if (!mod || typeof mod.scrapeTikTok !== "function") throw new Error("Scraper core failed to initialize");
    core = mod;
    window.__MoriCoreScrapers = mod;
    return Object.keys(mod).filter((k) => k.startsWith("scrape")).length;
  }

  function requireCore() {
    if (!core) throw new Error("Scraper engine is not ready");
    return core;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── Platform routing (ported from modules/download.js) ──────────────────
  const TERABOX = /terabox|1024tera|nephobox|4funbox|mirrobox|momerybox|tibibox/;
  function platformOf(url) {
    const u = url.toLowerCase();
    if (u.includes("tiktok.com") || u.includes("tt.site")) return "tiktok";
    if (u.includes("instagram.com") || u.includes("instagr.am") || u.includes("ddinstagram.com")) return "instagram";
    if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
    if (
      u.includes("twitter.com") ||
      /(?:^|[/.])x\.com(?:[/?#:]|$)/i.test(u) ||
      u.includes("fixupx.com") ||
      u.includes("fixvx.com") ||
      u.includes("fxtwitter.com") ||
      u.includes("vxtwitter.com")
    )
      return "twitter";
    if (u.includes("spotify.com") || u.includes("spoti.fi")) return "spotify";
    if (u.includes("pinterest.com") || u.includes("pin.it")) return "pinterest";
    if (u.includes("music.apple.com")) return "applemusic";
    if (u.includes("facebook.com") || u.includes("fb.watch") || u.includes("fb.com")) return "facebook";
    if (u.includes("xiaohongshu.com") || u.includes("rednote.com") || u.includes("xhslink.com") || u.includes("xhslink.cn"))
      return "rednote";
    if (u.includes("douyin.com")) return "douyin";
    if (u.includes("bilibili.com") || u.includes("b23.tv") || u.includes("bili.im") || u.includes("bilibili.tv")) return "bilibili";
    if (u.includes("threads.net") || u.includes("threads.com")) return "threads";
    if (u.includes("bandcamp.com")) return "bandcamp";
    if (u.includes("pixiv.net")) return "pixiv";
    if (u.includes("reddit.com") || u.includes("redd.it")) return "reddit";
    if (TERABOX.test(u)) return "terabox";
    if (u.includes("soundcloud.com")) return "soundcloud";
    if (u.includes("weibo.com") || u.includes("weibo.cn")) return "weibo";
    return null;
  }

  // [server1, server2] per platform with a source switch
  const SOURCES = {
    tiktok: ["tiktokio", "tikdownloader"],
    instagram: ["indown", "savevid"],
    youtube: ["gg", "mobi"],
    twitter: ["tvd", "savetwt"],
    spotify: ["spotidown", "soundloaders"],
  };

  function setSource(c, platform, src) {
    switch (platform) {
      case "tiktok":
        return c.setTikTokSource(src);
      case "instagram":
        return c.setInstagramSource(src);
      case "youtube":
        return c.setYouTubeSource(src);
      case "twitter":
        return c.setTwitterSource(src);
      case "spotify":
        return c.setSpotifySource(src);
    }
  }

  async function scrapeDouyin(c, url) {
    const originalUrl = url;
    let targetUrl = url;
    if (url.includes("v.douyin.com") || url.includes("/share/slides/")) {
      try {
        let resolvedUrl = url;
        if (url.includes("v.douyin.com")) {
          const fetchRes = await c.scraperFetch(
            {
              url,
              method: "GET",
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              },
              rawResponse: true,
            },
            "Douyin Resolver",
          );
          if (fetchRes && fetchRes.url) resolvedUrl = fetchRes.url;
        }
        const slidesMatch = resolvedUrl.match(/share\/slides\/([0-9]{15,22})/i);
        if (slidesMatch && slidesMatch[1]) targetUrl = "https://www.iesdouyin.com/share/video/" + slidesMatch[1] + "/";
        else if (resolvedUrl && resolvedUrl !== url) targetUrl = resolvedUrl;
      } catch (e) {
        log("Douyin resolver warning:", String(e && e.message));
      }
    }
    let res;
    try {
      res = await c.scrapeDouyin(targetUrl);
      if (!res || !res.status) {
        await sleep(400);
        res = await c.scrapeDouyin(targetUrl);
      }
    } catch (_) {
      await sleep(400);
      res = await c.scrapeDouyin(targetUrl);
    }
    if (res) {
      if (res.result) res.result.sourceUrl = originalUrl;
      res.sourceUrl = originalUrl;
    }
    return res;
  }

  async function runScraper(c, platform, url, src) {
    switch (platform) {
      case "tiktok":
        return c.scrapeTikTok(url, src);
      case "instagram":
        return c.scrapeInstagram(url, src);
      case "youtube":
        return c.scrapeYouTube(url, src);
      case "twitter":
        return c.scrapeTwitter(url, src);
      case "spotify":
        return c.scrapeSpotify(url, src);
      case "pinterest":
        return c.scrapePinterest(url);
      case "applemusic":
        return c.scrapeAppleMusic(url);
      case "facebook":
        return c.scrapeFacebook(url);
      case "rednote":
        return c.scrapeRedNote(url);
      case "douyin":
        return scrapeDouyin(c, url);
      case "bilibili":
        return c.scrapeBilibili(url);
      case "threads":
        return c.scrapeThreads(url);
      case "bandcamp":
        return c.scrapeBandcamp(url);
      case "pixiv":
        return c.scrapePixiv(url);
      case "reddit":
        return c.scrapeReddit(url);
      case "terabox":
        return c.scrapeTeraBox(url);
      case "soundcloud":
        return c.scrapeSoundCloud(url);
      case "weibo":
        return c.scrapeWeibo(url);
    }
    return { status: false, message: "URL not supported yet." };
  }

  const YT_VIDEO_RE = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts|live)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;

  function isYouTubePlaylist(url) {
    const playlistMatch = url.match(/[?&]list=([^"&?\/\s]+)/i);
    const videoMatch = url.match(YT_VIDEO_RE);
    return !!(playlistMatch && playlistMatch[1]) && (!(videoMatch && videoMatch[1]) || url.includes("/playlist"));
  }

  /** Shorts / youtu.be / live / embed links → https://www.youtube.com/watch?v=ID (upstream #20). */
  function canonicalYouTubeUrl(url) {
    if (isYouTubePlaylist(url)) return url;
    const videoMatch = url.match(YT_VIDEO_RE);
    return videoMatch && videoMatch[1] ? `https://www.youtube.com/watch?v=${videoMatch[1]}` : url;
  }

  /**
   * opts.source  explicit source key chosen by the user ("" = none)
   * opts.prefer  "ask" | "server1" | "server2" | "auto"  ("auto" = server1 with server2 fallback, used by batch)
   */
  async function analyze(rawUrl, opts) {
    opts = opts || {};
    setConfig(opts.config);
    const c = requireCore();
    const trimmed = String(rawUrl || "").trim();
    // Keep raw input for YouTube (list= params) — cleanUrl only strips trackers
    let url = extractCleanUrl(trimmed) || trimmed;
    const platform = platformOf(url);
    if (!platform) return { status: false, message: "URL not supported yet.", platform: null };
    if (platform === "youtube") url = canonicalYouTubeUrl(url);

    let data;
    try {
      const sources = SOURCES[platform];
      if (sources) {
        let src = opts.source || null;
        const prefer = opts.prefer || "ask";
        if (!src) {
          if (prefer === "server1" || prefer === "auto") src = sources[0];
          else if (prefer === "server2") src = sources[1];
        }
        if (platform === "youtube" && isYouTubePlaylist(url)) src = "gg";
        setSource(c, platform, src);
        data = await runScraper(c, platform, url, src);
        if (data && data.requireSource) {
          return { status: false, requireSource: true, platform, sources };
        }
        if (prefer === "auto" && !opts.source && (!data || !data.status) && platform !== "youtube") {
          setSource(c, platform, sources[1]);
          data = await runScraper(c, platform, url, sources[1]);
        }
      } else {
        data = await runScraper(c, platform, url, null);
      }
    } catch (e) {
      data = { status: false, message: (e && e.message) || String(e) };
    }

    if (!data) data = { status: false, message: "Unknown error occurred." };
    data.platform = platform;
    data.inputUrl = url;
    if (data.status && data.result) {
      if (!data.result.sourceUrl) data.result.sourceUrl = url;
      if (!Array.isArray(data.result.downloads)) data.result.downloads = [];
    }
    return data;
  }

  // ── Download link resolution (delegated to shared bundle resolver, core v21+) ──
  const cancelled = {};
  function needsAsyncResolving(url) {
    if (core && typeof core.needsResolving === "function") {
      return core.needsResolving(url);
    }
    return (
      (url.includes("ytdown") ||
        url.includes("worker") ||
        url.includes("youtube_resolve:") ||
        url.includes("ytmp3gg_resolve:") ||
        url.includes("soundloaders_resolve:") ||
        url.includes("spotidown_resolve:") ||
        url.includes("applemusic_resolve:") ||
        url.includes("snapsave_render:") ||
        (url.includes("token=") && url.includes("snapsave"))) &&
      !url.toLowerCase().match(/\.(mp4|mp3|m4a|zip|pdf|jpg|jpeg|png|webp)(\?|$)/)
    );
  }

  async function resolve(url, taskId, opts) {
    opts = opts || {};
    setConfig(opts.config);
    const c = requireCore();
    if (!needsAsyncResolving(url)) return { url, cancelled: false };
    delete cancelled[taskId];
    const checkCancelled = () => !!cancelled[taskId];
    const updateProgress = (pct, text) => {
      try {
        post("moriProgress", { id: taskId, pct: Number(pct) || 0, text: String(text || "") });
      } catch (_) {}
    };
    try {
      if (typeof c.resolveUrl !== "function") {
        throw new Error("Scraper core does not export resolveUrl");
      }
      const resolved = await c.resolveUrl(url, {
        isCancelled: checkCancelled,
        onStatus: (text, pct) => updateProgress(pct, text),
      });
      if (!resolved || checkCancelled()) return { cancelled: true };
      return { url: resolved, cancelled: false };
    } finally {
      delete cancelled[taskId];
    }
  }

  function cancel(taskId) {
    cancelled[taskId] = true;
  }

  window.MoriEngine = {
    boot,
    setConfig,
    analyze,
    resolve,
    cancel,
    needsAsyncResolving,
    platformOf,
    extractCleanUrl,
    isReady: () => !!core,
  };
})();
