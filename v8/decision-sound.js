const motifs = {
  treasury: [1047,1568],
  influence: [392,587],
  favor: [330,494],
  resource: [523,659]
};

export class DecisionSound {
  constructor(enabled) {
    this.enabled=enabled;
  }

  async prime() {
    if(!this.enabled || typeof AudioContext==='undefined') return;
    try {
      this.context ||= new AudioContext();
      if(this.context.state==='suspended') await this.context.resume();
    } catch { /* Visual feedback remains available if sound is blocked. */ }
  }

  play(effects) {
    if(!this.enabled || this.context?.state!=='running') return;
    const context=this.context;
    effects.slice(0,3).forEach(({key,delta},index)=>{
      const motif=motifs[key] || motifs.resource;
      const notes=delta>0 ? motif : [motif[1]*.75,motif[0]*.75];
      notes.forEach((pitch,n)=>{
        const start=context.currentTime+index*.19+n*.075;
        const tone=context.createOscillator(), gain=context.createGain();
        tone.type=key==='treasury'?'sine':'triangle';
        tone.frequency.value=pitch;
        gain.gain.setValueAtTime(.001,start);
        gain.gain.exponentialRampToValueAtTime(.044,start+.012);
        gain.gain.exponentialRampToValueAtTime(.001,start+.12);
        tone.connect(gain).connect(context.destination);
        tone.start(start);tone.stop(start+.13);
        tone.onended=()=>{tone.disconnect();gain.disconnect();};
      });
    });
  }
}
