# ConvertX — Fast, Free & Private File Converter

A sleek, CloudConvert-style **Video, Audio, GIF & Image Converter** that runs **100% in your browser** on GitHub Pages — zero upload wait, zero daily limits, zero watermarks!

## Why It's Faster Than CloudConvert
- **Zero Upload / Download Delay:** Files are converted locally on your device using **FFmpeg WebAssembly** (vendored loader JS for zero CORS errors) + **instant HTML5 Canvas** for images.
- **Turbo Stream Copy:** Remuxes compatible videos (e.g. MKV/MOV → MP4) in **~1 second** with **0% quality loss** — auto-falling back to fast H.264 (`ultrafast`) if re-encoding is needed.
- **Unlimited & Free:** No 10-per-day cap, no sign-in, no queue.

## Supported Conversions
- **Video:** `WEBM`, `MP4`, `MOV`, `MKV`, `AVI` → `MP4`, `WEBM`, `MOV`, `MKV`, `GIF`, `MP3`, `WAV`, `M4A`, `OGG`, `FLAC`
- **Audio:** `MP3`, `WAV`, `M4A`, `OGG`, `FLAC`
- **Image (Instant):** `PNG`, `JPG`, `WEBP`, `BMP`
