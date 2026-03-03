# Old Radio Web Module

A monochrome ASCII browser radio with a unique identity each run:
- multilingual guided meditation channels (English, Spanish, French, Hindi, Vietnamese)
- draggable ASCII tune/volume bars with keyboard support
- generated station callsigns (procedural per stream)
- per-session radio signature (`NODE-xxxxx`)
- animated ASCII signal meter (no generated noise)
- auto-advance to the next calm channel when a session ends

## Run

Open `index.html` in a modern browser with internet access, then click **Power On**.

## Controls

- `Tune`: drag the ASCII slider or use `[-] / [+]` to switch channels
- `Vol`: drag the ASCII slider or use `[-] / [+]` for output level
- `Scan`: reshuffles the calm meditation channel mix

## Reuse in another project

```html
<script defer src="/path/to/old-radio.js"></script>
<old-radio local-audio-base="/audio/meditations"></old-radio>
```

## Source audio

- Active channel source (direct files):
  - https://www.uclahealth.org/uclamindful/guided-meditations
- Additional calm sources reviewed for future expansion:
  - https://www.freemindfulness.org/download
  - https://www.fragrantheart.com/cms/free-audio-meditations
  - https://www.innerhealthstudio.com/meditation-audio.html

## Notes

- This module uses real hosted meditation audio files (no synthetic noise).
- Output is volume-capped and gain-smoothed to minimize spikes.
- Limiter path is used for same-origin audio (set `local-audio-base` and provide local files).
- Please respect source licensing/usage terms for non-commercial use.
