const template = document.createElement("template");

template.innerHTML = `
  <style>
    :host {
      display: inline-block;
      font-family: Menlo, Consolas, "Liberation Mono", monospace;
      color: #d9d9d9;
    }

    .radio {
      width: min(95vw, 560px);
      background: #000;
      color: #d9d9d9;
      border: 1px solid #777;
      padding: 8px;
      user-select: none;
    }

    .screen {
      margin-bottom: 8px;
    }

    .line {
      white-space: pre;
      line-height: 1.2;
      font-size: 12px;
    }

    .value {
      display: inline-block;
      width: 27ch;
      max-width: 27ch;
      overflow: hidden;
      text-overflow: ellipsis;
      vertical-align: top;
      white-space: nowrap;
    }

    .controls {
      display: grid;
      gap: 6px;
      font-size: 12px;
    }

    .row {
      display: grid;
      gap: 6px;
      align-items: center;
    }

    .row-ctrl {
      grid-template-columns: auto 1fr auto;
    }

    .row-actions {
      grid-template-columns: auto auto;
      justify-content: start;
    }

    .ctrl,
    .scan,
    .power {
      font-family: inherit;
      font-size: 12px;
      color: #d9d9d9;
      background: #000;
      border: 1px solid #777;
      padding: 4px 6px;
    }

    .bar {
      border: 1px solid #777;
      min-height: 30px;
      display: flex;
      align-items: center;
      padding: 0 8px;
      white-space: pre;
      cursor: ew-resize;
      touch-action: none;
    }

    .ctrl,
    .scan,
    .power {
      cursor: pointer;
      min-height: 30px;
    }

    @media (max-width: 500px) {
      .row {
        grid-template-columns: 1fr;
      }

      .scan,
      .power {
        width: 100%;
      }

      .value {
        width: 20ch;
        max-width: 20ch;
      }
    }
  </style>

  <div class="radio">
    <div class="screen">
      <div class="line">+--------------------------------------------------+</div>
      <div class="line">| FREQ    : <span class="value freq">AM 820 kHz</span>|</div>
      <div class="line">| STATUS  : <span class="value status">OFF</span>|</div>
      <div class="line">| STATION : <span class="value station-line">NONE</span>|</div>
      <div class="line">| CHANNEL : <span class="value channel-line">CH --/--</span>|</div>
      <div class="line">| SIGNAL  : <span class="value noise-line">[............] 00%</span>|</div>
      <div class="line">| VOL     : <span class="value volume-line">080%</span>|</div>
      <div class="line">+--------------------------------------------------+</div>
    </div>

    <div class="controls">
      <div class="row row-ctrl">
        <button class="ctrl tune-down" type="button" aria-label="Tune down">[-]</button>
        <span class="bar tune-bar" role="slider" tabindex="0" aria-label="Tune">[..........] 000</span>
        <button class="ctrl tune-up" type="button" aria-label="Tune up">[+]</button>
      </div>
      <div class="row row-ctrl">
        <button class="ctrl vol-down" type="button" aria-label="Volume down">[-]</button>
        <span class="bar vol-bar" role="slider" tabindex="0" aria-label="Volume">[########..] 080</span>
        <button class="ctrl vol-up" type="button" aria-label="Volume up">[+]</button>
      </div>
      <div class="row row-actions">
        <button class="scan" type="button">[SCAN]</button>
        <button class="power" type="button" aria-pressed="false">[ON]</button>
      </div>
    </div>
  </div>
`;

class OldRadio extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.shadowRoot.appendChild(template.content.cloneNode(true));

    this.radioEl = this.shadowRoot.querySelector(".radio");
    this.powerButton = this.shadowRoot.querySelector(".power");
    this.tuneDownButton = this.shadowRoot.querySelector(".tune-down");
    this.tuneUpButton = this.shadowRoot.querySelector(".tune-up");
    this.volDownButton = this.shadowRoot.querySelector(".vol-down");
    this.volUpButton = this.shadowRoot.querySelector(".vol-up");
    this.tuneBarEl = this.shadowRoot.querySelector(".tune-bar");
    this.volBarEl = this.shadowRoot.querySelector(".vol-bar");
    this.scanButton = this.shadowRoot.querySelector(".scan");

    this.freqEl = this.shadowRoot.querySelector(".freq");
    this.statusEl = this.shadowRoot.querySelector(".status");
    this.stationLineEl = this.shadowRoot.querySelector(".station-line");
    this.channelLineEl = this.shadowRoot.querySelector(".channel-line");
    this.noiseLineEl = this.shadowRoot.querySelector(".noise-line");
    this.volumeLineEl = this.shadowRoot.querySelector(".volume-line");

    this.isOn = false;
    this.isLivePlaying = false;
    this.loadingStations = false;

    this.tuning = 0;
    this.userVolume = 0.8;
    this.signalQuality = 0;
    this.liveStations = [];
    this.stationCenters = [];
    this.activeStationIndex = -1;
    this.sessionSignature = this.generateSessionSignature();

    this.telemetryTimer = null;
    this.retuneTimer = null;
    this.dragTarget = null;
    this.dragPointerId = null;
    this.dragElement = null;

    this.localAudioBase = this.getAttribute("local-audio-base") || "/audio/meditations";
    this.localFileAvailability = new Map();

    this.rawAudio = new Audio();
    this.rawAudio.preload = "none";
    this.rawAudio.volume = 1;

    this.graphAudio = new Audio();
    this.graphAudio.preload = "none";
    this.graphAudio.volume = 1;

    this.activeAudio = null;

    this.audioContext = null;
    this.mediaSource = null;
    this.preGain = null;
    this.limiter = null;
    this.postGain = null;
    this.useAudioGraph = false;
    this.audioGraphAttempted = false;

    this.boundTogglePower = this.togglePower.bind(this);
    this.boundTuneDown = this.onTuneDown.bind(this);
    this.boundTuneUp = this.onTuneUp.bind(this);
    this.boundVolDown = this.onVolumeDown.bind(this);
    this.boundVolUp = this.onVolumeUp.bind(this);
    this.boundTuneBarDown = this.onTuneBarPointerDown.bind(this);
    this.boundVolBarDown = this.onVolBarPointerDown.bind(this);
    this.boundTuneBarKeyDown = this.onTuneBarKeyDown.bind(this);
    this.boundVolBarKeyDown = this.onVolBarKeyDown.bind(this);
    this.boundPointerMove = this.onGlobalPointerMove.bind(this);
    this.boundPointerUp = this.onGlobalPointerUp.bind(this);
    this.boundPointerCancel = this.onGlobalPointerCancel.bind(this);
    this.boundScanStations = this.scanStations.bind(this);
    this.boundOnStreamPlaying = this.onStreamPlaying.bind(this);
    this.boundOnStreamEnded = this.onStreamEnded.bind(this);
    this.boundOnStreamError = this.onStreamError.bind(this);
  }

  connectedCallback() {
    this.powerButton.addEventListener("click", this.boundTogglePower);
    this.tuneDownButton.addEventListener("click", this.boundTuneDown);
    this.tuneUpButton.addEventListener("click", this.boundTuneUp);
    this.volDownButton.addEventListener("click", this.boundVolDown);
    this.volUpButton.addEventListener("click", this.boundVolUp);
    this.tuneBarEl.addEventListener("pointerdown", this.boundTuneBarDown);
    this.volBarEl.addEventListener("pointerdown", this.boundVolBarDown);
    this.tuneBarEl.addEventListener("keydown", this.boundTuneBarKeyDown);
    this.volBarEl.addEventListener("keydown", this.boundVolBarKeyDown);
    this.scanButton.addEventListener("click", this.boundScanStations);
    this.rawAudio.addEventListener("playing", this.boundOnStreamPlaying);
    this.rawAudio.addEventListener("ended", this.boundOnStreamEnded);
    this.rawAudio.addEventListener("error", this.boundOnStreamError);
    this.graphAudio.addEventListener("playing", this.boundOnStreamPlaying);
    this.graphAudio.addEventListener("ended", this.boundOnStreamEnded);
    this.graphAudio.addEventListener("error", this.boundOnStreamError);

    this.renderFrequency();
    this.renderStatus("OFF");
    this.setStationLine("NONE");
    this.renderChannelLine();
    this.renderNoiseLine();
    this.renderVolumeLine();
    this.renderControlBars();
    this.loadLiveStations();
  }

  disconnectedCallback() {
    this.powerButton.removeEventListener("click", this.boundTogglePower);
    this.tuneDownButton.removeEventListener("click", this.boundTuneDown);
    this.tuneUpButton.removeEventListener("click", this.boundTuneUp);
    this.volDownButton.removeEventListener("click", this.boundVolDown);
    this.volUpButton.removeEventListener("click", this.boundVolUp);
    this.tuneBarEl.removeEventListener("pointerdown", this.boundTuneBarDown);
    this.volBarEl.removeEventListener("pointerdown", this.boundVolBarDown);
    this.tuneBarEl.removeEventListener("keydown", this.boundTuneBarKeyDown);
    this.volBarEl.removeEventListener("keydown", this.boundVolBarKeyDown);
    window.removeEventListener("pointermove", this.boundPointerMove);
    window.removeEventListener("pointerup", this.boundPointerUp);
    window.removeEventListener("pointercancel", this.boundPointerCancel);
    this.scanButton.removeEventListener("click", this.boundScanStations);
    this.rawAudio.removeEventListener("playing", this.boundOnStreamPlaying);
    this.rawAudio.removeEventListener("ended", this.boundOnStreamEnded);
    this.rawAudio.removeEventListener("error", this.boundOnStreamError);
    this.graphAudio.removeEventListener("playing", this.boundOnStreamPlaying);
    this.graphAudio.removeEventListener("ended", this.boundOnStreamEnded);
    this.graphAudio.removeEventListener("error", this.boundOnStreamError);

    this.stopTelemetryTimer();
    if (this.retuneTimer) {
      clearTimeout(this.retuneTimer);
      this.retuneTimer = null;
    }
    this.stopLiveStream();

    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }

  renderFrequency() {
    const frequency = Math.round(520 + (this.tuning / 100) * 1190);
    this.freqEl.textContent = `AM ${frequency} kHz`;
  }

  renderStatus(text) {
    this.statusEl.textContent = text;
  }

  setStationLine(text) {
    this.stationLineEl.textContent = (text || "NONE").toUpperCase();
  }

  formatStationLine(station) {
    if (!station) {
      return "NONE";
    }
    const id = station.callsign || station.name || "NONE";
    const language = String(station.language || "").trim();
    if (!language) {
      return id;
    }
    return `${id} ${language.slice(0, 12)}`;
  }

  renderChannelLine() {
    if (!this.liveStations.length || this.activeStationIndex < 0) {
      this.channelLineEl.textContent = "CH --/--";
      return;
    }

    const total = this.liveStations.length;
    const current = this.activeStationIndex + 1;
    this.channelLineEl.textContent = `CH ${String(current).padStart(2, "0")}/${String(total).padStart(2, "0")}`;
  }

  renderNoiseLine() {
    const bars = 12;
    const pct = this.isOn ? Math.round(this.signalQuality * 100) : 0;
    const filled = Math.max(0, Math.min(bars, Math.round((pct / 100) * bars)));
    this.noiseLineEl.textContent = `[${"#".repeat(filled)}${".".repeat(bars - filled)}] ${String(pct).padStart(2, "0")}%`;
  }

  renderVolumeLine() {
    const pct = Math.max(0, Math.min(100, Math.round(this.userVolume * 100)));
    this.volumeLineEl.textContent = `${String(pct).padStart(3, "0")}%`;
  }

  formatAsciiBar(value, max = 100, bars = 10) {
    const clamped = Math.max(0, Math.min(max, value));
    const pct = max > 0 ? clamped / max : 0;
    const filled = Math.max(0, Math.min(bars, Math.round(pct * bars)));
    return `[${"#".repeat(filled)}${".".repeat(bars - filled)}] ${String(Math.round(clamped)).padStart(3, "0")}`;
  }

  renderControlBars() {
    const tunePct = Math.round(this.tuning);
    const volPct = Math.round(this.userVolume * 100);

    this.tuneBarEl.textContent = this.formatAsciiBar(tunePct, 100, 10);
    this.tuneBarEl.setAttribute("aria-valuemin", "0");
    this.tuneBarEl.setAttribute("aria-valuemax", "100");
    this.tuneBarEl.setAttribute("aria-valuenow", String(tunePct));
    this.tuneBarEl.setAttribute("aria-valuetext", String(tunePct));

    this.volBarEl.textContent = this.formatAsciiBar(volPct, 100, 10);
    this.volBarEl.setAttribute("aria-valuemin", "0");
    this.volBarEl.setAttribute("aria-valuemax", "100");
    this.volBarEl.setAttribute("aria-valuenow", String(volPct));
    this.volBarEl.setAttribute("aria-valuetext", `${volPct}%`);
  }

  generateSessionSignature() {
    const raw = Math.floor(Math.random() * 0xfffff);
    return `NODE-${raw.toString(16).toUpperCase().padStart(5, "0")}`;
  }

  hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  buildCallsign(station, index) {
    const seed = this.hashString(`${this.sessionSignature}|${station.url}|${station.name}|${index}`);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const a = alphabet[(seed >>> 3) % 26];
    const b = alphabet[(seed >>> 9) % 26];
    const c = alphabet[(seed >>> 15) % 26];
    const code = String(10 + (seed % 90)).padStart(2, "0");
    const sectors = ["VECTOR", "GHOST", "NORTH", "DELTA", "ORBIT", "DUST", "POLAR", "MIRROR"];
    const sector = sectors[seed % sectors.length];
    return `${a}${b}${c}-${code} ${sector}`;
  }

  isAfricanCountry(code) {
    const african = new Set([
      "DZ", "AO", "BJ", "BW", "BF", "BI", "CM", "CV", "CF", "TD", "KM", "CG", "CD", "CI",
      "DJ", "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN", "GW", "KE", "LS", "LR",
      "LY", "MG", "MW", "ML", "MR", "MU", "MA", "MZ", "NA", "NE", "NG", "RW", "SN", "SC",
      "SL", "SO", "ZA", "SS", "SD", "TZ", "TG", "TN", "UG", "ZM", "ZW"
    ]);
    return african.has(String(code || "").toUpperCase());
  }

  classifyStation(station) {
    const language = String(station.language || "").toLowerCase();
    const countryCode = String(station.countryCode || "").toUpperCase();

    if (/english|en-/.test(language)) {
      return "english";
    }
    if (/span|espa|castilian|es-/.test(language)) {
      return "spanish";
    }
    if (/french|fran|fr-/.test(language)) {
      return "french";
    }
    if (
      /hindi|urdu|tamil|bengali|malayalam|punjabi|gujarati|marathi|kannada|telugu|odia/.test(language) ||
      countryCode === "IN"
    ) {
      return "india";
    }
    if (this.isAfricanCountry(countryCode)) {
      return "africa";
    }

    return "other";
  }

  selectDiverseStations(stations, maxCount = 14) {
    if (!stations.length) {
      return [];
    }

    const byGroup = {
      english: [],
      spanish: [],
      french: [],
      africa: [],
      india: [],
      other: []
    };

    stations.forEach((station) => {
      byGroup[this.classifyStation(station)].push(station);
    });

    const selected = [];
    const groups = ["english", "spanish", "french", "india"];
    const quotaPerGroup = 3;

    groups.forEach((group) => {
      let picked = 0;
      while (byGroup[group].length && picked < quotaPerGroup && selected.length < maxCount) {
        selected.push(byGroup[group].shift());
        picked += 1;
      }
    });

    const remainder = [
      ...byGroup.english,
      ...byGroup.spanish,
      ...byGroup.french,
      ...byGroup.africa,
      ...byGroup.india,
      ...byGroup.other
    ];

    for (const station of remainder) {
      if (selected.length >= maxCount) {
        break;
      }
      if (!selected.includes(station)) {
        selected.push(station);
      }
    }

    return selected.slice(0, maxCount).map((station, index) => ({
      ...station,
      callsign: this.buildCallsign(station, index)
    }));
  }

  getStationCenter(index) {
    if (!this.stationCenters.length || index < 0 || index >= this.stationCenters.length) {
      return 50;
    }
    return this.stationCenters[index];
  }

  getNearestStationIndex(tuningValue) {
    if (!this.stationCenters.length) {
      return -1;
    }

    let nearestIndex = 0;
    let nearestDistance = Infinity;

    for (let i = 0; i < this.stationCenters.length; i += 1) {
      const distance = Math.abs(this.stationCenters[i] - tuningValue);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = i;
      }
    }

    return nearestIndex;
  }

  setTuningValue(nextValue) {
    this.tuning = Math.max(0, Math.min(100, Math.round(nextValue)));
    this.renderFrequency();
    this.renderControlBars();

    if (this.liveStations.length) {
      const nextIndex = this.getNearestStationIndex(this.tuning);
      if (nextIndex >= 0 && nextIndex !== this.activeStationIndex) {
        this.setActiveStation(nextIndex, { retune: this.isOn, allowFailover: true });
      }
    }

    if (this.isOn) {
      this.updateSignalAndMix();
    }
  }

  setVolumePercent(nextPct) {
    nextPct = Math.max(0, Math.min(100, Math.round(nextPct)));
    this.userVolume = nextPct / 100;
    this.renderVolumeLine();
    this.renderControlBars();
    this.updateSignalAndMix();
  }

  stepTuning(delta) {
    this.setTuningValue(this.tuning + delta);
  }

  stepVolume(delta) {
    this.setVolumePercent(Math.round(this.userVolume * 100) + delta);
  }

  onTuneDown() {
    this.stepTuning(-2);
  }

  onTuneUp() {
    this.stepTuning(2);
  }

  onVolumeDown() {
    this.stepVolume(-5);
  }

  onVolumeUp() {
    this.stepVolume(5);
  }

  pointerToPercent(event, element) {
    const rect = element.getBoundingClientRect();
    if (!rect.width) {
      return 0;
    }
    const ratio = (event.clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(100, Math.round(ratio * 100)));
  }

  beginDrag(type, pointerId, element) {
    this.dragTarget = type;
    this.dragPointerId = pointerId;
    this.dragElement = element;
    if (element && typeof element.setPointerCapture === "function") {
      try {
        element.setPointerCapture(pointerId);
      } catch {
        // ignore capture failures
      }
    }
    window.addEventListener("pointermove", this.boundPointerMove);
    window.addEventListener("pointerup", this.boundPointerUp);
    window.addEventListener("pointercancel", this.boundPointerCancel);
  }

  onTuneBarPointerDown(event) {
    event.preventDefault();
    this.beginDrag("tune", event.pointerId, this.tuneBarEl);
    this.setTuningValue(this.pointerToPercent(event, this.tuneBarEl));
  }

  onVolBarPointerDown(event) {
    event.preventDefault();
    this.beginDrag("vol", event.pointerId, this.volBarEl);
    this.setVolumePercent(this.pointerToPercent(event, this.volBarEl));
  }

  onGlobalPointerMove(event) {
    if (this.dragPointerId !== null && event.pointerId !== this.dragPointerId) {
      return;
    }
    if (this.dragTarget === "tune") {
      this.setTuningValue(this.pointerToPercent(event, this.tuneBarEl));
      return;
    }
    if (this.dragTarget === "vol") {
      this.setVolumePercent(this.pointerToPercent(event, this.volBarEl));
    }
  }

  onGlobalPointerUp(event) {
    if (event && this.dragPointerId !== null && event.pointerId !== this.dragPointerId) {
      return;
    }
    if (this.dragElement && this.dragPointerId !== null && typeof this.dragElement.releasePointerCapture === "function") {
      try {
        this.dragElement.releasePointerCapture(this.dragPointerId);
      } catch {
        // ignore release failures
      }
    }
    this.dragTarget = null;
    this.dragPointerId = null;
    this.dragElement = null;
    window.removeEventListener("pointermove", this.boundPointerMove);
    window.removeEventListener("pointerup", this.boundPointerUp);
    window.removeEventListener("pointercancel", this.boundPointerCancel);
  }

  onGlobalPointerCancel(event) {
    this.onGlobalPointerUp(event);
  }

  onBarKeyDown(event, { minusStep, plusStep, setMin, setMax } = {}) {
    const key = event.key;
    if (key === "ArrowLeft" || key === "ArrowDown") {
      event.preventDefault();
      minusStep();
      return;
    }
    if (key === "ArrowRight" || key === "ArrowUp") {
      event.preventDefault();
      plusStep();
      return;
    }
    if (key === "PageDown") {
      event.preventDefault();
      minusStep(true);
      return;
    }
    if (key === "PageUp") {
      event.preventDefault();
      plusStep(true);
      return;
    }
    if (key === "Home") {
      event.preventDefault();
      setMin();
      return;
    }
    if (key === "End") {
      event.preventDefault();
      setMax();
    }
  }

  onTuneBarKeyDown(event) {
    this.onBarKeyDown(event, {
      minusStep: (large = false) => this.stepTuning(large ? -10 : -2),
      plusStep: (large = false) => this.stepTuning(large ? 10 : 2),
      setMin: () => this.setTuningValue(0),
      setMax: () => this.setTuningValue(100)
    });
  }

  onVolBarKeyDown(event) {
    this.onBarKeyDown(event, {
      minusStep: (large = false) => this.stepVolume(large ? -10 : -5),
      plusStep: (large = false) => this.stepVolume(large ? 10 : 5),
      setMin: () => this.setVolumePercent(0),
      setMax: () => this.setVolumePercent(100)
    });
  }

  setActiveStation(index, { snapToCenter = false, retune = false, allowFailover = false } = {}) {
    if (index < 0 || index >= this.liveStations.length) {
      return;
    }

    this.activeStationIndex = index;
    const station = this.liveStations[index];

    this.setStationLine(this.formatStationLine(station));
    this.renderChannelLine();

    if (snapToCenter) {
      this.tuning = this.getStationCenter(index);
      this.renderFrequency();
      this.renderControlBars();
    }

    if (retune) {
      this.queueRetune({ allowFailover });
    }
  }

  queueRetune({ allowFailover = false } = {}) {
    if (this.retuneTimer) {
      clearTimeout(this.retuneTimer);
    }

    this.retuneTimer = setTimeout(() => {
      this.startLiveStream({ allowFailover });
    }, 140);
  }

  async setupAudioGraph() {
    if (this.audioGraphAttempted) {
      return;
    }
    this.audioGraphAttempted = true;

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      return;
    }

    try {
      this.audioContext = new Ctx();
      this.mediaSource = this.audioContext.createMediaElementSource(this.graphAudio);
      this.preGain = this.audioContext.createGain();
      this.limiter = this.audioContext.createDynamicsCompressor();
      this.postGain = this.audioContext.createGain();

      this.preGain.gain.value = 1;
      this.limiter.threshold.value = -8;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.12;
      this.postGain.gain.value = 0;

      this.mediaSource.connect(this.preGain);
      this.preGain.connect(this.limiter);
      this.limiter.connect(this.postGain);
      this.postGain.connect(this.audioContext.destination);

      this.graphAudio.volume = 1;
      this.useAudioGraph = true;
    } catch {
      this.useAudioGraph = false;
      this.mediaSource = null;
      this.preGain = null;
      this.limiter = null;
      this.postGain = null;
      if (this.audioContext) {
        try {
          await this.audioContext.close();
        } catch {
          // ignore close errors on failed setup
        }
      }
      this.audioContext = null;
    }
  }

  canProcessInAudioGraph(url) {
    try {
      const parsed = new URL(url, window.location.href);
      return parsed.origin === window.location.origin;
    } catch {
      return false;
    }
  }

  resetAudioElement(audioEl) {
    audioEl.pause();
    audioEl.removeAttribute("src");
    audioEl.load();
  }

  applyOutputLevel(level, { immediate = false } = {}) {
    const clamped = Math.max(0, Math.min(1, level));

    if (this.useAudioGraph && this.postGain && this.audioContext) {
      const now = this.audioContext.currentTime;
      if (immediate) {
        this.postGain.gain.setValueAtTime(clamped, now);
      } else {
        this.postGain.gain.setTargetAtTime(clamped, now, 0.08);
      }
      this.graphAudio.volume = 1;
      this.rawAudio.volume = 0;
      return;
    }

    this.rawAudio.volume = clamped;
    this.graphAudio.volume = 0;
  }

  async togglePower() {
    if (this.isOn) {
      this.powerOff();
      return;
    }

    await this.powerOn();
  }

  async powerOn() {
    this.isOn = true;
    this.radioEl.classList.add("on");
    this.powerButton.textContent = "[OFF]";
    this.powerButton.setAttribute("aria-pressed", "true");

    this.startTelemetryTimer();

    if (this.activeStationIndex < 0 && this.liveStations.length) {
      this.setActiveStation(0, { snapToCenter: true, retune: false });
    }

    await this.startLiveStream({ allowFailover: true });
    this.updateSignalAndMix();
  }

  powerOff() {
    this.isOn = false;
    this.isLivePlaying = false;
    this.radioEl.classList.remove("on");
    this.powerButton.textContent = "[ON]";
    this.powerButton.setAttribute("aria-pressed", "false");

    this.stopTelemetryTimer();
    this.stopLiveStream();
    this.applyOutputLevel(0, { immediate: true });

    this.renderStatus("OFF");
    this.renderNoiseLine();
  }

  startTelemetryTimer() {
    this.stopTelemetryTimer();
    this.telemetryTimer = setInterval(() => {
      this.renderNoiseLine();
    }, 220);
  }

  stopTelemetryTimer() {
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
  }

  updateSignalAndMix() {
    const center = this.getStationCenter(this.activeStationIndex);
    const distance = Math.abs(this.tuning - center);

    this.signalQuality = Math.max(0, 1 - distance / 14);
    this.renderNoiseLine();

    const baseLevel = this.isOn && this.isLivePlaying ? 0.22 + this.signalQuality * 0.78 : 0;
    this.applyOutputLevel(baseLevel * this.userVolume);

    if (!this.isOn) {
      this.renderStatus("OFF");
      return;
    }

    if (this.isLivePlaying) {
      if (this.signalQuality > 0.75) {
        this.renderStatus("CLEAR");
      } else if (this.signalQuality > 0.35) {
        this.renderStatus("FADE");
      } else {
        this.renderStatus("WEAK");
      }
      return;
    }

    if (this.activeStationIndex >= 0) {
      this.renderStatus("UNAVAILABLE");
    } else {
      this.renderStatus("NO CH");
    }
  }

  async loadLiveStations() {
    if (this.loadingStations) {
      return;
    }

    this.loadingStations = true;
    this.scanButton.disabled = true;

    if (this.isOn) {
      this.renderStatus("SCAN");
    }

    let stations = [];

    try {
      stations = await this.fetchLiveStations();
    } catch {
      stations = [];
    }

    this.liveStations = stations;
    this.stationCenters = this.liveStations.map((_, index) => {
      if (this.liveStations.length <= 1) {
        return 50;
      }
      return (index * 100) / (this.liveStations.length - 1);
    });

    if (!this.liveStations.length) {
      this.activeStationIndex = -1;
      this.setStationLine("NONE");
      this.renderChannelLine();
      if (this.isOn) {
        this.renderStatus("NO CH");
      }
      this.scanButton.disabled = false;
      this.loadingStations = false;
      return;
    }

    let nextIndex = this.activeStationIndex;
    if (nextIndex < 0 || nextIndex >= this.liveStations.length) {
      nextIndex = 0;
    }

    this.scanButton.disabled = false;
    this.loadingStations = false;

    this.setActiveStation(nextIndex, {
      snapToCenter: true,
      retune: this.isOn,
      allowFailover: true
    });
  }

  shuffleStations(stations) {
    const arr = [...stations];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  buildUclaMeditationUrl(fileName) {
    return `https://d1cy5zxxhbcbkk.cloudfront.net/guided-meditations/${fileName}`;
  }

  buildLocalMeditationUrl(fileName) {
    const base = String(this.localAudioBase || "/audio/meditations").replace(/\/+$/, "");
    return `${base}/${encodeURIComponent(fileName)}`;
  }

  getStationFileName(station) {
    if (station.fileName) {
      return station.fileName;
    }
    if (!station.url) {
      return "";
    }
    try {
      const parsed = new URL(station.url, window.location.href);
      const parts = parsed.pathname.split("/");
      return decodeURIComponent(parts[parts.length - 1] || "");
    } catch {
      return "";
    }
  }

  getPlaybackCandidates(station) {
    const candidates = [];
    const fileName = this.getStationFileName(station);
    if (fileName) {
      candidates.push(this.buildLocalMeditationUrl(fileName));
    }
    if (station.url) {
      candidates.push(station.url);
    }
    return [...new Set(candidates)];
  }

  async localFileExists(fileName) {
    if (!fileName) {
      return false;
    }
    if (this.localFileAvailability.has(fileName)) {
      return this.localFileAvailability.get(fileName);
    }

    const localUrl = this.buildLocalMeditationUrl(fileName);
    let exists = false;
    try {
      const response = await fetch(localUrl, { method: "HEAD", cache: "no-store" });
      exists = response.ok;
    } catch {
      exists = false;
    }

    this.localFileAvailability.set(fileName, exists);
    return exists;
  }

  async fetchLiveStations() {
    const catalog = this.getMeditationCatalog();
    return this.selectDiverseStations(this.shuffleStations(catalog), 14);
  }

  getMeditationCatalog() {
    return [
      {
        name: "Body Scan Meditation",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("Body-Scan-Meditation.mp3")
      },
      {
        name: "Breathing Meditation",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("01_Breathing_Meditation.mp3")
      },
      {
        name: "Body Scan for Sleep",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("Body-Scan-for-Sleep.mp3")
      },
      {
        name: "3 Minute Breathing",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("3-Minute-Breathing-Meditation.mp3")
      },
      {
        name: "Walking Meditation",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("Walking-Meditation.mp3")
      },
      {
        name: "Loving Kindness",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("Loving-Kindness-Meditation.mp3")
      },
      {
        name: "Working with Difficulties",
        country: "United States",
        countryCode: "US",
        language: "English",
        url: this.buildUclaMeditationUrl("Meditation-for-Working-with-Difficulties.mp3")
      },
      {
        name: "Respiracion Corta",
        country: "Spain",
        countryCode: "ES",
        language: "Spanish",
        url: this.buildUclaMeditationUrl("short-meditation-espanol.mp3")
      },
      {
        name: "Respirar Sonido Cuerpo",
        country: "Spain",
        countryCode: "ES",
        language: "Spanish",
        url: this.buildUclaMeditationUrl("Spanish-breathsoundbody.mp3")
      },
      {
        name: "Escaneo Corporal",
        country: "Spain",
        countryCode: "ES",
        language: "Spanish",
        url: this.buildUclaMeditationUrl("Spanish-body-scan.mp3")
      },
      {
        name: "Escaneo para Dormir",
        country: "Spain",
        countryCode: "ES",
        language: "Spanish",
        url: this.buildUclaMeditationUrl("Spanish-body-scan-for-sleep.mp3")
      },
      {
        name: "Meditacion Sentada",
        country: "Spain",
        countryCode: "ES",
        language: "Spanish",
        url: this.buildUclaMeditationUrl("Spanish-sitting.mp3")
      },
      {
        name: "Meditation de la Respiration",
        country: "France",
        countryCode: "FR",
        language: "French",
        url: this.buildUclaMeditationUrl("1.Meditation-de-la-Respiration.mp3")
      },
      {
        name: "Meditation Assise",
        country: "France",
        countryCode: "FR",
        language: "French",
        url: this.buildUclaMeditationUrl("2.Meditation-assise.mp3")
      },
      {
        name: "Meditation Scan Corporel",
        country: "France",
        countryCode: "FR",
        language: "French",
        url: this.buildUclaMeditationUrl("6.Meditation-du-Scan-Corporel.mp3")
      },
      {
        name: "Meditation Sommeil",
        country: "France",
        countryCode: "FR",
        language: "French",
        url: this.buildUclaMeditationUrl("7.Meditation-du-Scanner-Corporel-pour-dormir.mp3")
      },
      {
        name: "Meditation Bienveillance",
        country: "France",
        countryCode: "FR",
        language: "French",
        url: this.buildUclaMeditationUrl("8.Meditation-de-Bienveillance.mp3")
      },
      {
        name: "Hindi Breathing",
        country: "India",
        countryCode: "IN",
        language: "Hindi",
        url: this.buildUclaMeditationUrl("Hindi-breathing.mp3")
      },
      {
        name: "Hindi Body Scan",
        country: "India",
        countryCode: "IN",
        language: "Hindi",
        url: this.buildUclaMeditationUrl("Hindi-bodyscan.mp3")
      },
      {
        name: "Hindi Sitting",
        country: "India",
        countryCode: "IN",
        language: "Hindi",
        url: this.buildUclaMeditationUrl("Hindi-sitting-meditation.mp3")
      },
      {
        name: "Hindi Sleep Body Scan",
        country: "India",
        countryCode: "IN",
        language: "Hindi",
        url: this.buildUclaMeditationUrl("Hindi-bodyscanforsleep.mp3")
      },
      {
        name: "Hindi Loving Kindness",
        country: "India",
        countryCode: "IN",
        language: "Hindi",
        url: this.buildUclaMeditationUrl("Hindi-Lovingkindness.mp3")
      },
      {
        name: "Vietnamese Breathing",
        country: "Vietnam",
        countryCode: "VN",
        language: "Vietnamese",
        url: this.buildUclaMeditationUrl("Vietnamese-breathing.mp3")
      },
      {
        name: "Vietnamese Body Scan",
        country: "Vietnam",
        countryCode: "VN",
        language: "Vietnamese",
        url: this.buildUclaMeditationUrl("Vietnamese-body-scan.mp3")
      },
      {
        name: "Vietnamese Body Scan Sleep",
        country: "Vietnam",
        countryCode: "VN",
        language: "Vietnamese",
        url: this.buildUclaMeditationUrl("Vietnamese-body-scan-for-sleep.mp3")
      },
      {
        name: "Vietnamese Sitting Meditation",
        country: "Vietnam",
        countryCode: "VN",
        language: "Vietnamese",
        url: this.buildUclaMeditationUrl("Vietnamese-sitting-meditation.mp3")
      },
      {
        name: "Vietnamese Loving Kindness",
        country: "Vietnam",
        countryCode: "VN",
        language: "Vietnamese",
        url: this.buildUclaMeditationUrl("Vietnamese-lovingkindness.mp3")
      }
    ];
  }

  async startLiveStream({ allowFailover = false } = {}) {
    if (!this.isOn || !this.liveStations.length || this.activeStationIndex < 0) {
      return false;
    }

    const total = this.liveStations.length;
    const attempts = allowFailover ? total : 1;
    let index = this.activeStationIndex;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const station = this.liveStations[index];
      if (!station || !station.url) {
        break;
      }

      this.renderStatus("TUNE");
      this.setStationLine(this.formatStationLine(station));

      const fileName = this.getStationFileName(station);
      const localCandidate = fileName ? this.buildLocalMeditationUrl(fileName) : "";
      const canUseLocal = fileName ? await this.localFileExists(fileName) : false;
      const candidates = this.getPlaybackCandidates(station).filter((url) => {
        if (!localCandidate) {
          return true;
        }
        if (url === localCandidate) {
          return canUseLocal;
        }
        return true;
      });

      for (const candidateUrl of candidates) {
        try {
          const wantsGraph = this.canProcessInAudioGraph(candidateUrl);
          this.useAudioGraph = false;

          if (wantsGraph) {
            await this.setupAudioGraph();
            if (this.audioContext && this.audioContext.state === "suspended") {
              await this.audioContext.resume();
            }
            this.useAudioGraph = Boolean(this.postGain && this.audioContext);
          }

          const targetAudio = this.useAudioGraph ? this.graphAudio : this.rawAudio;
          const idleAudio = this.useAudioGraph ? this.rawAudio : this.graphAudio;

          this.resetAudioElement(idleAudio);
          this.resetAudioElement(targetAudio);

          this.activeAudio = targetAudio;
          targetAudio.src = candidateUrl;
          await targetAudio.play();

          this.isLivePlaying = true;
          this.activeStationIndex = index;
          this.renderChannelLine();
          this.updateSignalAndMix();
          return true;
        } catch {
          this.isLivePlaying = false;
          this.activeAudio = null;
          continue;
        }
      }

      if (attempt === attempts - 1) {
        break;
      }
      index = (index + 1) % total;
    }

    this.isLivePlaying = false;
    this.resetAudioElement(this.rawAudio);
    this.resetAudioElement(this.graphAudio);
    this.activeAudio = null;
    this.useAudioGraph = false;
    this.renderStatus("UNAVAILABLE");
    return false;
  }

  stopLiveStream() {
    this.isLivePlaying = false;
    this.useAudioGraph = false;
    this.activeAudio = null;
    this.applyOutputLevel(0, { immediate: true });
    this.resetAudioElement(this.rawAudio);
    this.resetAudioElement(this.graphAudio);
  }

  onStreamPlaying(event) {
    if (event && event.target && this.activeAudio && event.target !== this.activeAudio) {
      return;
    }
    this.isLivePlaying = true;
    this.updateSignalAndMix();
  }

  onStreamEnded(event) {
    if (event && event.target && this.activeAudio && event.target !== this.activeAudio) {
      return;
    }
    this.isLivePlaying = false;
    if (!this.isOn || !this.liveStations.length) {
      return;
    }

    const nextIndex = (this.activeStationIndex + 1) % this.liveStations.length;
    this.setActiveStation(nextIndex, {
      snapToCenter: true,
      retune: true,
      allowFailover: true
    });
  }

  onStreamError(event) {
    if (event && event.target && this.activeAudio && event.target !== this.activeAudio) {
      return;
    }
    this.isLivePlaying = false;
    if (this.isOn) {
      this.renderStatus("UNAVAILABLE");
    }
  }

  scanStations() {
    this.loadLiveStations();
  }
}

customElements.define("old-radio", OldRadio);
