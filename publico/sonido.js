// Todo lo que suena se fabrica aquí con osciladores y ruido; solo la voz viene de archivos.
const azar = (a, b) => a + Math.random() * (b - a);
const tono = (n) => 440 * 2 ** ((n - 69) / 12);

// Cada carácter vale media figura; el punto alarga la nota anterior.
const NOTAS = { g: 55, a: 57, b: 59, C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71, c: 72, d: 74, e: 76, f: 77 };
const partitura = (texto) => [...texto.replace(/[\s|]/g, '')].map((x) => NOTAS[x] ?? 0);

// «Jingle Bells» (J. Pierpont, 1857), estrofa y coro, a paso de galope.
const CASCABELES = [partitura(`
  g.E.D.C.|g.....gg|g.E.D.C.|a.......|a.F.E.D.|b.......|G.G.F.D.|E.......
  g.E.D.C.|g.......|g.E.D.C.|a.....a.|a.F.E.D.|G.G.G.G.|A.G.F.D.|C...G...
  E.E.E...|E.E.E...|E.G.C..D|E.......|F.F.F..F|F.E.E.EE|E.D.D.E.|D...G...
  E.E.E...|E.E.E...|E.G.C..D|E.......|F.F.F..F|F.E.E.EE|G.G.F.D.|C.......`),
[...'CCCFFGGCCCCFFGGCCCCCFCDGCCCCFCGC']];
const ACORDES = { C: [48, 60, 64, 67], F: [53, 60, 65, 69], G: [55, 59, 62, 65], D: [50, 60, 62, 66] };

// «We Wish You a Merry Christmas», tradicional, como cajita de música. Seis medias figuras por compás.
const DESEAMOS = [partitura('c.cdcB|A.A.A.|d.dedc|B.G.G.|e.efed|c.A.GG|A.d.B.|c...G.'), [48, 53, 50, 55, 52, 53, 55, 48]];

export class Sonido {
  constructor({ efectos = true, voz = true, musica = true } = {}) {
    this.activos = { efectos, voz, musica };
    this.voces = new Map();
    this.quiereMusica = false;
    this.hablando = [];
  }

  activar() {
    this.preparar();
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this.quiereMusica) this.musica(true);
  }

  preparar(ctx) {
    if (this.ctx) return;
    this.ctx = ctx ?? new (window.AudioContext ?? window.webkitAudioContext)({ latencyHint: 'interactive' });
    const c = this.ctx;
    const limite = c.createDynamicsCompressor();
    limite.threshold.value = -10;
    limite.ratio.value = 12;
    limite.attack.value = .003;
    limite.release.value = .2;
    const salida = c.createGain();
    salida.gain.value = .86;
    limite.connect(salida).connect(c.destination);

    const bus = (volumen, destino = limite) => { const g = c.createGain(); g.gain.value = volumen; g.connect(destino); return g; };
    this.paso = bus(1);
    this.efectos = bus(this.activos.efectos ? .8 : 0, this.paso);
    this.canto = bus(this.activos.voz ? 1 : 0);
    this.fondo = bus(0);

    const sala = c.createConvolver();
    sala.buffer = this.fabricar(1.8, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 3.6), 2);
    this.eco = c.createGain();
    this.eco.gain.value = .22;
    this.eco.connect(sala);
    sala.connect(this.efectos);
    this.ecoFondo = c.createGain();
    this.ecoFondo.gain.value = .35;
    const salaFondo = c.createConvolver();
    salaFondo.buffer = sala.buffer;
    this.ecoFondo.connect(salaFondo);
    salaFondo.connect(this.fondo);

    const golpe = (modos, ruido) => (t) => modos.reduce((s, [f, a, d]) => s + a * Math.sin(6.2832 * f * t) * Math.exp(-t * d), 0)
      + (Math.random() * 2 - 1) * ruido * Math.exp(-t * 900);
    this.madera = this.fabricar(.16, golpe([[310, .7, 38], [742, .35, 60], [1490, .15, 110]], .25));
    this.chasquido = this.fabricar(.07, golpe([[1250, .5, 110], [2900, .35, 170], [5200, .15, 260]], .5));
    this.soplo = this.fabricar(1, () => Math.random() * 2 - 1);
    this.nieve = this.fabricar(.12, (t) => ((Math.random() * 2 - 1) * .5 + Math.sin(6.2832 * 92 * t) * .9) * Math.exp(-t * 42));
    this.sonajero = this.fabricar(.09, (t) => [4100, 5230, 6170, 7340].reduce((a, f, i) => a + Math.sin(6.2832 * f * t + i) * .22, 0) * Math.exp(-t * 48) + (Math.random() * 2 - 1) * .12 * Math.exp(-t * 70));
  }

  fabricar(segundos, onda, canales = 1) {
    const { sampleRate } = this.ctx;
    const buffer = this.ctx.createBuffer(canales, Math.ceil(segundos * sampleRate), sampleRate);
    for (let c = 0; c < canales; c++) {
      const datos = buffer.getChannelData(c);
      for (let i = 0; i < datos.length; i++) datos[i] = onda(i / sampleRate);
    }
    return buffer;
  }

  ajustar(cual, encendido) {
    this.activos[cual] = encendido;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (cual === 'efectos') this.efectos.gain.setTargetAtTime(encendido ? .8 : 0, t, .03);
    if (cual === 'voz') this.canto.gain.setTargetAtTime(encendido ? 1 : 0, t, .03);
    if (cual === 'musica') this.musica(this.quiereMusica);
  }

  get listo() { return this.ctx?.state === 'running'; }

  toca(buffer, { t = this.ctx.currentTime, volumen = 1, paso = 1, lado = 0, eco = false, destino = this.efectos } = {}) {
    const fuente = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    const p = this.ctx.createStereoPanner();
    fuente.buffer = buffer;
    fuente.playbackRate.value = paso;
    g.gain.value = volumen;
    p.pan.value = lado;
    fuente.connect(g).connect(p).connect(destino);
    if (eco) p.connect(this.eco);
    fuente.start(t);
    return fuente;
  }

  tono({ f, t, dura, volumen, tipo = 'sine', ataque = .004, destino = this.efectos, eco = this.eco, filtro }) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = tipo;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volumen, t + ataque);
    g.gain.exponentialRampToValueAtTime(.0001, t + dura);
    let salida = o;
    if (filtro) {
      const b = this.ctx.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.setValueAtTime(filtro * .4, t);
      b.frequency.linearRampToValueAtTime(filtro, t + ataque * 1.6);
      b.frequency.exponentialRampToValueAtTime(filtro * .35, t + dura);
      salida = o.connect(b);
    }
    salida.connect(g).connect(destino);
    if (eco) g.connect(eco);
    o.start(t);
    o.stop(t + dura + .05);
    return o;
  }

  vibrafono(f, t, volumen = .3, dura = 1.8, destino = this.efectos, eco = this.eco) {
    this.tono({ f, t, dura, volumen, destino, eco });
    this.tono({ f: f * 4, t, dura: dura * .35, volumen: volumen * .22, destino, eco });
    this.tono({ f: f * 9.2, t, dura: .09, volumen: volumen * .12, destino, eco });
  }

  metal(f, t, dura, volumen) {
    for (const desafina of [-4, 0, 5]) {
      this.tono({ f, t, dura, volumen: volumen / 3, tipo: 'sawtooth', ataque: .035, filtro: Math.min(5200, f * 6) }).detune.value = desafina;
    }
  }

  destello(t, volumen, dura) {
    const filtro = this.ctx.createBiquadFilter();
    filtro.type = 'highpass';
    filtro.frequency.value = 5200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volumen, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dura);
    const aire = this.ctx.createBufferSource();
    aire.buffer = this.soplo;
    aire.loop = true;
    aire.connect(filtro).connect(g).connect(this.efectos);
    aire.start(t);
    aire.stop(t + dura);
  }

  // Cascos sobre la nieve: ocho renos suenan a tropel sin llenar la mezcla.
  casco(lado = 0, cerca = 1) {
    if (!this.listo || this.ctx.currentTime < (this.otroCasco ?? 0)) return;
    this.otroCasco = this.ctx.currentTime + .042;
    this.toca(this.nieve, { volumen: .5 * cerca, paso: azar(.8, 1.35), lado });
    if (Math.random() < .45) this.toca(this.sonajero, { volumen: .16 * cerca, paso: azar(.9, 1.15), lado });
  }

  // El público: ruido con garganta. Sube con la carrera y con los gritos de la gente.
  tribuna(nivel) {
    if (!this.listo) return;
    if (!this.publico) {
      const g = this.ctx.createGain();
      g.gain.value = 0;
      for (const [f, q, v] of [[520, 1.6, .5], [1050, 2.2, .34], [2300, 2.6, .12]]) {
        const aire = this.ctx.createBufferSource();
        aire.buffer = this.soplo;
        aire.loop = true;
        aire.playbackRate.value = azar(.92, 1.08);
        const boca = this.ctx.createBiquadFilter();
        boca.type = 'bandpass';
        boca.frequency.value = f;
        boca.Q.value = q;
        const va = this.ctx.createGain();
        va.gain.value = v;
        const vaiven = this.ctx.createOscillator();
        const cuanto = this.ctx.createGain();
        vaiven.frequency.value = azar(.18, .5);
        cuanto.gain.value = v * .35;
        vaiven.connect(cuanto).connect(va.gain);
        vaiven.start();
        aire.connect(boca).connect(va).connect(g);
        aire.start(0, Math.random());
      }
      g.connect(this.efectos);
      this.publico = g;
    }
    this.publico.gain.setTargetAtTime(nivel, this.ctx.currentTime, .4);
  }

  // Clarín que llama a la pista.
  clarin() {
    if (!this.listo) return;
    const t = this.ctx.currentTime + .05;
    const p = .125;
    [[392, 0, 1], [523.25, 1, 1], [659.25, 2, 1], [783.99, 3, 2], [659.25, 5, 1], [783.99, 6, 3.4]].forEach(([f, n, d]) => { this.metal(f, t + n * p, d * p * 1.25, .4); this.metal(f * .75, t + n * p, d * p * 1.25, .16); });
  }

  cuenta(n) {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    if (n > 0) {
      this.vibrafono(523.25, t, .42, .5);
      this.tono({ f: 130.81, t, dura: .3, volumen: .5, tipo: 'triangle' });
      return;
    }
    this.vibrafono(1046.5, t, .34, 1.4);
    [523.25, 659.25, 783.99, 1046.5].forEach((f) => this.metal(f, t, .9, .12));
    this.destello(t, .2, .9);
    this.golpe();
  }

  golpe() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    this.tono({ f: 96, t, dura: .6, volumen: .66 }).frequency.exponentialRampToValueAtTime(42, t + .32);
    this.toca(this.madera, { volumen: .55, paso: .5, eco: true });
    this.destello(t, .12, .7);
  }

  // Al llegar a la meta todo se estira: baja el tono y late el corazón.
  lenta(segundos) {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    const o = this.tono({ f: 220, t, dura: segundos, volumen: .3, tipo: 'sawtooth', ataque: .05, filtro: 900 });
    o.frequency.exponentialRampToValueAtTime(46, t + .8);
    for (let i = 0; i < segundos / .62; i++) for (const d of [0, .17]) this.tono({ f: 62, t: t + .35 + i * .62 + d, dura: .22, volumen: d ? .55 : .85 }).frequency.exponentialRampToValueAtTime(38, t + .55 + i * .62 + d);
  }

  foto() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    this.toca(this.chasquido, { volumen: .6, paso: 1.4 });
    this.toca(this.chasquido, { t: t + .07, volumen: .45, paso: 1 });
    this.destello(t, .2, .5);
    this.golpe();
  }

  adelanta() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    [783.99, 1046.5, 1318.5].forEach((f, i) => this.vibrafono(f, t + i * .055, .16, .5));
  }

  pito() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    for (const [d, largo] of [[0, .28], [.4, .85]]) for (const f of [466.16, 554.37, 698.46]) this.tono({ f, t: t + d, dura: largo, volumen: .06, tipo: 'square', ataque: .05, filtro: 1800 });
  }

  caja() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    this.toca(this.chasquido, { volumen: .5, paso: .8 });
    [1318.5, 1760, 2093].forEach((f, i) => this.vibrafono(f, t + .04 + i * .05, .17, .9));
  }

  entra() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    this.toca(this.madera, { volumen: .4, paso: 1.5, eco: true });
    this.vibrafono(587.33, t + .05, .16, .8);
  }

  cohete() {
    if (!this.listo) return;
    const t = this.ctx.currentTime;
    this.tono({ f: azar(70, 95), t, dura: .45, volumen: .55 }).frequency.exponentialRampToValueAtTime(38, t + .4);
    this.destello(t, .13, .5);
    for (let i = 0; i < 9; i++) this.toca(this.chasquido, { t: t + azar(.1, .7), volumen: azar(.1, .28), paso: azar(1.2, 2), lado: azar(-.8, .8), eco: true });
  }

  fanfarria() {
    if (!this.listo) return 0;
    const t = this.ctx.currentTime + .03;
    const p = .15;
    [[392, 0, 1], [392, 1, 1], [493.88, 2, 1], [587.33, 3, 2], [493.88, 5, 1], [587.33, 6, 2.4]].forEach(([f, n, d]) => {
      this.metal(f, t + n * p, d * p * 1.5, .34);
      this.metal(f / 2, t + n * p, d * p * 1.5, .2);
    });
    [[261.63, 329.63, 392, 523.25], [293.66, 369.99, 440, 587.33], [293.66, 392, 493.88, 783.99]].forEach((acorde, i) => {
      const inicio = t + [9, 11, 13][i] * p;
      acorde.forEach((f) => this.metal(f, inicio, i === 2 ? 2 : .4, .2));
      this.tono({ f: [65.41, 73.42, 98][i], t: inicio, dura: i === 2 ? 1.6 : .5, volumen: .5 });
      this.toca(this.madera, { t: inicio, volumen: .5, paso: .45, eco: true });
    });
    [783.99, 987.77, 1174.66, 1567.98, 1975.53, 2349.32].forEach((f, i) => this.vibrafono(f, t + 13 * p + i * .075, .15, 1.6));
    const platillo = this.ctx.createBiquadFilter();
    platillo.type = 'highpass';
    platillo.frequency.value = 6000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(.0001, t + 8 * p);
    g.gain.exponentialRampToValueAtTime(.13, t + 13 * p);
    g.gain.exponentialRampToValueAtTime(.0001, t + 13 * p + 1.8);
    const aire = this.ctx.createBufferSource();
    aire.buffer = this.soplo;
    aire.loop = true;
    aire.connect(platillo).connect(g).connect(this.efectos);
    aire.start(t + 8 * p);
    aire.stop(t + 13 * p + 1.9);
    return 3;
  }

  async cargarVoz(clave) {
    if (!this.voces.has(clave)) {
      this.voces.set(clave, fetch(`/voz/${clave}.mp3`).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b))
        .catch(() => { this.voces.delete(clave); return null; }));
    }
    return this.voces.get(clave);
  }

  // Con despues, espera a que termine lo que se está diciendo; sin él, lo interrumpe.
  decir(clave, espera = 0, despues = false) {
    if (!this.listo) return;
    const pedido = this.ctx.currentTime;
    if (!despues) this.turno = (this.turno ?? 0) + 1;
    const { turno, fila } = this;
    this.fila = (async () => {
      const buffer = await this.cargarVoz(clave);
      if (despues) await fila;
      if (!buffer || turno !== this.turno) return;
      const desde = despues ? Math.max(this.hastaVoz ?? 0, pedido) : pedido;
      const t = Math.max(desde + espera, this.ctx.currentTime);
      if (!despues) {
        for (const voz of this.hablando) voz.stop(t);
        this.hablando = [];
      }
      this.hablando.push(this.toca(buffer, { t, volumen: 1.2, destino: this.canto }));
      this.hastaVoz = t + buffer.duration;
      if (this.activos.voz) {
        this.paso.gain.setTargetAtTime(.5, t, .06);
        this.paso.gain.setTargetAtTime(1, this.hastaVoz, .3);
      }
      if (this.sonando) {
        this.fondo.gain.setTargetAtTime(.12, t, .1);
        this.fondo.gain.setTargetAtTime(.42, this.hastaVoz, .5);
      }
    })();
  }

  // -- Villancicos tradicionales, de dominio público, tocados en vivo -------

  musica(quiere) {
    this.quiereMusica = quiere;
    if (!this.listo) return;
    const suena = quiere && this.activos.musica;
    const pieza = suena ? this.modo : null;
    if (pieza === this.pieza) return;
    this.pieza = pieza;
    const t = this.ctx.currentTime;
    this.fondo.gain.cancelScheduledValues(t);
    this.fondo.gain.setTargetAtTime(suena ? .42 : 0, t, suena ? .25 : .35);
    clearInterval(this.sonando);
    this.sonando = null;
    if (!suena) return;
    this.pulso = 0;
    this.siguiente = t + .1;
    this.sonando = setInterval(() => this.componer(), 200);
    this.componer();
  }

  // sala, carrera, final (la misma carrera, más arriba y más rápido) o silencio.
  ambiente(modo) {
    this.modo = modo;
    if (modo === 'final' && this.pieza === 'carrera') { this.pieza = 'final'; return; }
    this.musica(modo !== 'silencio');
  }

  componer() {
    while (this.siguiente < this.ctx.currentTime + .5) {
      if (this.pieza === 'sala') this.cajita(this.siguiente);
      else this.galope(this.siguiente);
    }
  }

  cajita(t) {
    const en = { destino: this.fondo, eco: this.ecoFondo };
    const [notas, bajos] = DESEAMOS;
    const n = this.pulso % notas.length;
    if (n % 6 === 0) this.tono({ f: tono(bajos[n / 6]), t, dura: 1.1, volumen: .34, tipo: 'triangle', ataque: .01, ...en });
    if (n % 6 === 2 || n % 6 === 4) for (const s of [16, 19]) this.vibrafono(tono(bajos[Math.floor(n / 6)] + s), t, .055, .5, this.fondo, this.ecoFondo);
    if (notas[n]) { this.vibrafono(tono(notas[n]), t, .2, 1.3, this.fondo, this.ecoFondo); this.vibrafono(tono(notas[n] + 12), t, .06, .7, this.fondo, this.ecoFondo); }
    if (n % 2 === 0) this.toca(this.sonajero, { t, volumen: .07, destino: this.fondo });
    this.pulso += 1;
    this.siguiente += .2;
  }

  galope(t) {
    const en = { destino: this.fondo, eco: this.ecoFondo };
    const [notas, acordes] = CASCABELES;
    const final = this.pieza === 'final';
    const sube = final ? 2 : 0;
    const n = this.pulso % notas.length;
    const [raiz, ...voces] = ACORDES[acordes[Math.floor(n / 8)]];
    const medio = n % 8;
    if (medio % 4 === 0) this.tono({ f: tono(raiz + sube + (medio === 4 ? -5 : 0)), t, dura: .26, volumen: .5, tipo: 'triangle', ataque: .006, ...en });
    if (medio % 4 === 2) for (const v of voces) this.tono({ f: tono(v + sube), t, dura: .13, volumen: .075, tipo: 'sawtooth', ataque: .008, filtro: 2400, ...en });
    this.toca(this.sonajero, { t, volumen: medio % 2 ? .13 : .26, destino: this.fondo });
    this.toca(this.madera, { t, volumen: [.34, .1, .2, .14][medio % 4], paso: [1, 1.7, 1.4, 1.8][medio % 4], destino: this.fondo });
    if (final && medio % 2 === 0) this.toca(this.nieve, { t, volumen: .4, paso: 1.2, destino: this.fondo });
    const nota = notas[n];
    if (nota) {
      this.vibrafono(tono(nota + sube + 12), t, .2, .55, this.fondo, this.ecoFondo);
      for (const d of [-5, 5]) this.tono({ f: tono(nota + sube), t, dura: .28, volumen: .1, tipo: 'sawtooth', ataque: .02, filtro: 3000, ...en }).detune.value = d;
    }
    this.pulso += 1;
    this.siguiente += final ? .128 : .15;
  }
}
