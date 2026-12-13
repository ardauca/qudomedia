# Qudo Video Production Workspace

## Tech Stack
- **Node.js v24+** (`@napi-rs/canvas`, `sharp` installed under `.agents/skills/directing-stickman-videos/`)
- **Python 3.10+** (`Pillow`, `numpy`, `scipy`, `cv2`, `edge-tts`)
- **FFmpeg / FFprobe** (`libx264` / `h264_nvenc` local video encoding)

## Folder Architecture
- `.agents/skills/directing-stickman-videos/` — Upstream `stickman-video-director` skill (**DO NOT EDIT** directly; preserves Cin Ali defaults & tests).
- `.agents/skills/motion-design/` — `LottieFiles/motion-design-skill` (Disney animation principles, timing, easing, choreography).
- `.agents/skills/remotion-best-practices/` — `remotion-dev/skills` (React/SVG/Spring video rendering & `@remotion/captions` viral subtitles).
- `.agents/skills/explainer-video/` — `kaomei/explainer-video` (Kurzgesagt/Vox/Fern/3Blue1Brown $0 Canvas/Three.js styles & retention hooks).
- `.agents/skills/yumurta-stili/` — `kodlaciz/yumurta-stili` (**DO NOT EDIT** directly; Three.js 3D world + 2D character card engine & measured Shorts style book).
- `engine3d/` — Qudo native Three.js 3D world + 2D articulated Qudo Owl hybrid engine (`render.mjs --stills=...`, `QudoOwlCard`, `bgm: null`, Turkish `PoppinsExtraBold` captions).
- `mascots/main/` — Custom Qudo Owl mascot kit (`raw/`, `cutout/`, `manifest.json`).
- `scripts/` — Windows + Turkish helpers (`narrate-tr.mjs`, `prepare-voice-tr.py`, `align-voice-tr.py`, `trim-voice-tr.py`, `gen-foley-sfx.py`, `qudo-director-kit.mjs`, `mascot-cutout.py`).
- `projects/` — Rendered videos, audio tracks, and per-video project folders.

## Production Rules
- **Default Engine:** Use **B · Code Engine** for `$0` local rendering (prefer `B5` presenter/explainer, `B2`/`B6` scene actors, `B3`/`B7`/`B9`/`B10` pure-code styles).
- **Formats:** Author natively in **9:16** (Shorts/TikTok) and **16:9** (YouTube) without cropping or stretching.
- **Character Choice:** Support both the **Qudo Owl articulated rig** (`mascots/main/rig/`) and **Cin Ali stickman** (upstream skill styles).
- **Audio & No-BGM Default:** Default to **no background music (`bgm: null`)** — voice + crisp synced SFX only unless the user explicitly requests music.
- **Caption & UI Layout:** Place kinetic Shorts captions in the **lower third** (unobstructed upper/mid stage) and use a **sleek top progress bar** instead of bulky bottom-left chapter boxes.
- **Turkish Narration:** Use `node scripts/narrate-tr.mjs <script.json> <out_dir>` (`edge-tts` `tr-TR-AhmetNeural` / `tr-TR-EmelNeural`) OR `.venv-tts\Scripts\python.exe scripts/narrate-chatterbox.py <script.json> <out_dir>`.
- **Universal Turkish Voice Rule:** For human mic recordings or Google AI Studio TTS, run `.venv-tts\Scripts\python.exe scripts/prepare-voice-tr.py <raw_audio> <script> <out_dir> --auto-tempo` (target `2.4–2.9 words/sec`, `heardExact` verified via GPU Whisper).
- **Measured Shorts Craft Rules (`yumurta-stili`):** Never use pure `#000000` (use deep navy/plum `#0B0A14` / `#140C1C`), deliver 3–4 visual beats in the first 4.5s, keep subtle continuous camera motion (`creep` + `whip` transitions via `scripts/qudo-director-kit.mjs`), use a single visible key light with warm/cool contrast, keep characters still until beat triggers (no idle bob), land expressions 2 frames early with 4-frame blinks on swaps, and inspect `--faces` / `--stills` sheets before full renders.
- **Mascot Cutout:** Clean new mascot angles/expressions via `python scripts/mascot-cutout.py --batch mascots/main/raw mascots/main/cutout`.
- **Turkish Font Rule:** Only use verified 100% Turkish-safe fonts (`NotoSans.ttf`, `Nunito.ttf`, `Poppins-Bold.ttf`, `Poppins-ExtraBold.ttf`, `Poppins-SemiBold.ttf`, `Instrument-Sans-1.ttf`, `ArchivoBlack.ttf`, `Anton.ttf`, `AmaticSC-Bold.ttf`, `AmaticSC-Regular.ttf`, `Caveat.ttf`). **Avoid `ComicNeue-Bold.ttf` / `ComicNeue-Regular.ttf`** for Turkish text (missing `ğ`, `Ğ`, `İ`; override B1/B2 hand font with `Caveat.ttf` or `Nunito.ttf`).
