# VeilFrame — Zero-Leak Hybrid Motion Studio

Built for **Google #BuildHybridAI 2026 (Web Track)**.

VeilFrame turns confidential launch notes into 60fps kinetic motion-graphics MP4 videos **without leaking raw secrets to cloud LLMs or using render servers**.

## Hybrid AI Architecture
1. **Local Privacy Guard (`InferenceMode.ONLY_ON_DEVICE` + Regex Pre-Pass):** Chrome Gemini Nano + deterministic regex mask sensitive metrics, revenue, emails, URLs, client names, and product names into indexed semantic tokens (`{{PRODUCT_1}}`, `{{REVENUE_1}}`) **before** any network call. Never falls back to Cloud.
2. **Cloud Choreography (`InferenceMode.ONLY_IN_CLOUD` + App Check):** Firebase AI Logic (`gemini-2.5-flash` via Gemini Developer API) designs a 4-scene structured `SceneGraph` using only anonymized text and `{ token, category, charLen }` metadata.
3. **Offline Micro-Director (`InferenceMode.ONLY_ON_DEVICE` + Local Rule Fallback):** Re-hydrates real values locally in the browser and applies instant, offline flat `ScenePatch` edits (`duration`, `palette`, `easing`, `copy`).
4. **Zero-Server WebCodecs MP4 Export:** Steps a paused GSAP timeline deterministically onto HTML5 `<canvas>` and muxes H.264/AAC (or VP9/Opus WebM fallback) via `mediabunny` + `OfflineAudioContext` procedural synth audio, plus standalone HyperFrames `.html` export.

## Local Setup
```bash
npm install
cp .env.example .env.local
# Add Firebase + App Check Fraud Defense site key in .env.local
npm run dev
```

## Verification & Build
```bash
npm test
npm run build
firebase deploy --only hosting
```
