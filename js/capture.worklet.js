// Recopie le micro, échantillon par échantillon, avec l'heure exacte de l'horloge audio.
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.bloc = new Float32Array(2048); this.n = 0; }
  process([entree]) {
    const d = entree[0];
    if (!this.n) this.debut = currentFrame;
    if (d) this.bloc.set(d, this.n); // micro pas encore prêt : on garde du silence, sans perdre le fil du temps
    this.n += 128;
    if (this.n === this.bloc.length) {
      this.port.postMessage({ debut: this.debut, bloc: this.bloc }, [this.bloc.buffer]);
      this.bloc = new Float32Array(2048); this.n = 0;
    }
    return true;
  }
}
registerProcessor('capture', Capture);
