export class SoundEngine {
  private ac: AudioContext | null = null;
  private mg: GainNode | null = null;
  private eng: OscillatorNode | null = null;
  private engG: GainNode | null = null;
  private sqG: GainNode | null = null;
  private rotorG: GainNode | null = null;
  private rotorLfo: OscillatorNode | null = null;
  private nb: AudioBuffer | null = null;
  public muted = false;

  public init(): void {
    if (this.ac) {
      if (this.ac.state === 'suspended') {
        void this.ac.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ac = new AudioCtx();
      this.ac = ac;

      const mg = ac.createGain();
      mg.gain.value = this.muted ? 0 : 1;
      mg.connect(ac.destination);
      this.mg = mg;

      // Engine sawtooth + lowpass
      const eng = ac.createOscillator();
      eng.type = 'sawtooth';
      const engG = ac.createGain();
      engG.gain.value = 0.04;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      eng.connect(lp);
      lp.connect(engG);
      engG.connect(mg);
      eng.start();
      this.eng = eng;
      this.engG = engG;

      // White noise buffer (1 sec)
      const nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = nb.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = Math.random() * 2 - 1;
      }
      this.nb = nb;

      // Tire squeal loop
      const sq = ac.createBufferSource();
      sq.buffer = nb;
      sq.loop = true;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      bp.Q.value = 4;
      const sqG = ac.createGain();
      sqG.gain.value = 0;
      sq.connect(bp);
      bp.connect(sqG);
      sqG.connect(mg);
      sq.start();
      this.sqG = sqG;

      // Procedural helicopter rotor thrum (lowpass noise amplitude-modulated by ~16 Hz LFO)
      const rotorSrc = ac.createBufferSource();
      rotorSrc.buffer = nb;
      rotorSrc.loop = true;
      const rotorFilter = ac.createBiquadFilter();
      rotorFilter.type = 'lowpass';
      rotorFilter.frequency.value = 220;
      rotorFilter.Q.value = 1.8;

      const rotorPulse = ac.createGain();
      rotorPulse.gain.value = 0.55;

      const lfo = ac.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = 15.5;
      const lfoDepth = ac.createGain();
      lfoDepth.gain.value = 0.45;
      lfo.connect(lfoDepth);
      lfoDepth.connect(rotorPulse.gain);
      lfo.start();
      this.rotorLfo = lfo;

      const rotorG = ac.createGain();
      rotorG.gain.value = 0;
      rotorSrc.connect(rotorFilter);
      rotorFilter.connect(rotorPulse);
      rotorPulse.connect(rotorG);
      rotorG.connect(mg);
      rotorSrc.start();
      this.rotorG = rotorG;
    } catch {
      // AudioContext unavailable or blocked
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.mg && this.ac) {
      this.mg.gain.setTargetAtTime(m ? 0 : 1, this.ac.currentTime, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public update(params: {
    velocity: number;
    active: boolean;
    gas: boolean;
    boost: boolean;
    skid: boolean;
    heliIntensity: number; // 0..1 when helicopter is active in sky
  }): void {
    if (!this.ac || !this.eng || !this.engG || !this.sqG) return;
    const t = this.ac.currentTime;
    const gear = Math.min(6, 1 + Math.floor(params.velocity / 40));
    const rp = (params.velocity % 40) / 40;
    this.eng.frequency.setTargetAtTime(
      55 + rp * 90 + gear * 14 + (params.boost ? 30 : 0),
      t,
      0.05
    );
    this.engG.gain.setTargetAtTime(
      params.active ? 0.04 + 0.03 * (params.gas ? 1 : 0) : 0.01,
      t,
      0.1
    );
    this.sqG.gain.setTargetAtTime(params.skid ? 0.12 : 0, t, 0.05);

    if (this.rotorG && this.rotorLfo) {
      const h = Math.max(0, Math.min(1, params.heliIntensity));
      this.rotorG.gain.setTargetAtTime(h * 0.14, t, 0.08);
      this.rotorLfo.frequency.setTargetAtTime(14 + h * 4, t, 0.1);
    }
  }

  public thump(): void {
    if (!this.ac || !this.nb || !this.mg || this.muted) return;
    const b = this.ac.createBufferSource();
    const fl = this.ac.createBiquadFilter();
    const gn = this.ac.createGain();
    b.buffer = this.nb;
    fl.type = 'lowpass';
    fl.frequency.value = 500;
    gn.gain.setValueAtTime(0.5, this.ac.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, this.ac.currentTime + 0.4);
    b.connect(fl);
    fl.connect(gn);
    gn.connect(this.mg);
    b.start();
  }

  public heliAlert(): void {
    if (!this.ac || !this.mg || this.muted) return;
    const t = this.ac.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = this.ac.createOscillator();
      const gn = this.ac.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(620, t + i * 0.18);
      osc.frequency.setValueAtTime(880, t + i * 0.18 + 0.08);
      gn.gain.setValueAtTime(0.09, t + i * 0.18);
      gn.gain.exponentialRampToValueAtTime(0.001, t + i * 0.18 + 0.16);
      osc.connect(gn);
      gn.connect(this.mg);
      osc.start(t + i * 0.18);
      osc.stop(t + i * 0.18 + 0.17);
    }
  }

  public bombDrop(): void {
    if (!this.ac || !this.mg || this.muted) return;
    const t = this.ac.currentTime;
    const osc = this.ac.createOscillator();
    const gn = this.ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.55);
    gn.gain.setValueAtTime(0.07, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    osc.connect(gn);
    gn.connect(this.mg);
    osc.start(t);
    osc.stop(t + 0.6);
  }

  public bombExplode(nearPlayer: boolean): void {
    if (!this.ac || !this.nb || !this.mg || this.muted) return;
    const t = this.ac.currentTime;
    const vol = nearPlayer ? 0.65 : 0.28;

    // Noise burst
    const src = this.ac.createBufferSource();
    src.buffer = this.nb;
    const lp = this.ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(nearPlayer ? 1200 : 700, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 0.55);
    const gn = this.ac.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    src.connect(lp);
    lp.connect(gn);
    gn.connect(this.mg);
    src.start(t);
    src.stop(t + 0.62);

    // Sub punch
    const sub = this.ac.createOscillator();
    const subG = this.ac.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(140, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + 0.35);
    subG.gain.setValueAtTime(vol * 0.85, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    sub.connect(subG);
    subG.connect(this.mg);
    sub.start(t);
    sub.stop(t + 0.38);
  }
}
