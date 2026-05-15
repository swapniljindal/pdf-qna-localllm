# Confidential Chat

A PDF Q&A app that runs entirely in your browser. The PDF never gets uploaded. The model runs on your GPU via WebGPU. After the model loads once, you can disconnect WiFi and it still works.

## Run it

WebLLM needs proper MIME types for `.mjs` files, so don't open `index.html` directly with `file://`. Serve it:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Or with Node:

```bash
npx serve .
```

## Requirements

- Chrome 113+, Edge 113+, or a Chromium-based browser with WebGPU enabled.
- ~2GB of disk for the model cache (stored in IndexedDB, cached forever after first load).
- A few GB of free RAM. Integrated GPUs work but will be slower than dedicated.

If you see "WebGPU not available," open `chrome://flags` and ensure WebGPU is enabled, or switch to a recent Chrome/Edge build.

## How it works

1. **pdf.js** reads the dropped PDF and extracts text in the browser.
2. **WebLLM** downloads a quantized Llama 3.2 model (~1.8GB for 3B, ~700MB for 1B) into IndexedDB, then runs it on the GPU.
3. On each question, we prepend a system prompt + the document text and stream the response.
4. A `fetch`/`XMLHttpRequest` interceptor on `window` counts every outbound request after the model finishes loading. It should stay at 0 forever. If it isn't, something is leaking.

## Try the offline demo

1. Open the page in Chrome.
2. Open DevTools → Network tab. Clear it.
3. Drop in a PDF — a Terms of Service, an SEC filing, a contract.
4. Click **Load model**. The progress bar fills (one-time download, cached after).
5. Ask a few questions. Answers stream visibly.
6. Switch to the Network tab. Zero requests since model load.
7. Turn off WiFi. Ask another question. It still works.

## Scripted demo (optional)

`demo.mjs` drives the app end-to-end with Playwright — useful for recording videos.

```bash
npm install
npx playwright install chromium
node demo.mjs ./path/to/your.pdf
```

First run downloads and caches the model (a few minutes). Subsequent runs reuse the cached model and record video + screenshots.

Override the default questions with `DEMO_QUESTIONS="q1|q2|q3" node demo.mjs ./your.pdf`.

## File layout

- `index.html` — the whole app, single file, no build step.
- `demo.mjs` — optional Playwright script for recording a demo.
- `package.json` — only needed if you run the scripted demo.

## License

MIT — see [LICENSE](./LICENSE).
