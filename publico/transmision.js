import { PRESENTACION, aCarrera, avance, ordenEn, trazar } from '/plan.js';
import { RENOS } from '/renos.js';

// Lo que dice cada grabación, para los subtítulos.
const FRASES = {
  aguinaldo: { punta: '¡Aguinaldo va de primero!', viene: '¡Ahí viene Aguinaldo, imparable!', gana: '¡Ganó Aguinaldo! ¡Qué carrera, señoras y señores!' },
  villancico: { punta: '¡Y pasa adelante Villancico!', viene: '¡Miren cómo sube Villancico!', gana: '¡Ganó Villancico! ¡Qué llegada tan espectacular!' },
  bunuelo: { punta: '¡Buñuelo toma la punta!', viene: '¡Ojo, que viene Buñuelo volando!', gana: '¡Ganó Buñuelo! ¡Qué carrera, señoras y señores!' },
  pesebre: { punta: '¡Pesebre toma la punta!', viene: '¡Ojo, que viene Pesebre volando!', gana: '¡Ganó Pesebre! ¡Qué carrera, señoras y señores!' },
  tutaina: { punta: '¡Se adelanta Tutaina!', viene: '¡Tutaina aprieta el paso!', gana: '¡Ganó Tutaina! ¡Qué llegada tan espectacular!' },
  canelazo: { punta: '¡Canelazo va de primero!', viene: '¡Ahí viene Canelazo, imparable!', gana: '¡Ganó Canelazo! ¡Qué carrera, señoras y señores!' },
  chispitas: { punta: '¡Se adelanta Chispitas!', viene: '¡Chispitas aprieta el paso!', gana: '¡Ganó Chispitas! ¡Qué llegada tan espectacular!' },
  natilla: { punta: '¡Natilla toma la punta!', viene: '¡Ojo, que viene Natilla volando!', gana: '¡Ganó Natilla! ¡Qué llegada tan espectacular!' },
};

// Sigue la carrera con el reloj y avisa lo que va pasando. No depende del 3D: también sirve en equipos que no lo abren.
export class Transmision {
  constructor({ alPaso = () => {}, alSuceso = () => {} }) { Object.assign(this, { alPaso, alSuceso }); }

  seguir(datos, lleva) {
    const inicio = performance.now() - lleva;
    if (this.plan?.semilla === datos.semilla) {
      if (Math.abs(inicio - this.inicio) > 200) this.inicio = inicio;
      return;
    }
    this.parar();
    this.plan = trazar(datos);
    this.inicio = inicio;
    this.antes = null;
    this.reloj = setInterval(() => this.paso(), 100);
    this.paso();
  }

  parar() {
    clearInterval(this.reloj);
    this.plan = null;
  }

  paso() {
    const { plan } = this;
    const real = (performance.now() - this.inicio) / 1000 - PRESENTACION;
    const t = aCarrera(plan, real);
    const orden = ordenEn(plan, Math.max(0, t));
    const punta = avance(plan, orden[0], t);
    const ahora = { real, t, orden, punta, plan };
    const antes = this.antes;
    this.antes = ahora;
    this.alPaso(ahora);
    // Quien entra tarde o vuelve de otra pestaña no recibe de golpe lo que ya pasó.
    if (!antes || real - antes.real > 1.5) return;
    const cruza = (en, de = 'real') => antes[de] < en && ahora[de] >= en;
    for (const n of [3, 2, 1]) if (cruza(-n)) this.alSuceso('cuenta', n);
    if (cruza(-PRESENTACION + .4)) this.alSuceso('presenta');
    if (cruza(0)) this.alSuceso('arranca');
    if (cruza(plan.largo / 2, 'punta')) this.alSuceso('mitad');
    if (cruza(plan.duracion - 6)) this.alSuceso('recta');
    if (cruza(plan.lenta.desde)) this.alSuceso('lenta', plan.total - plan.duracion);
    plan.orden.forEach((reno, i) => { if (cruza(plan.llegadas[reno], 't')) this.alSuceso('llega', reno, i + 1); });
    if (t > 2.5 && t < plan.duracion - .8 && antes.orden[0] !== orden[0]) this.alSuceso('puntero', orden[0]);
  }
}

// Decide qué contar y cuándo, para que el narrador no se pise ni se quede callado.
export class Narrador {
  constructor(decir) {
    this.decir = decir;
    this.nuevo();
  }

  nuevo() { Object.assign(this, { libre: 0, pendiente: null, historia: [], grito: false, parejo: false, dichos: new Map() }); }

  contar(clave, texto, { urge = false, silencio = .7 } = {}) {
    const ahora = performance.now() / 1000;
    if (!urge && ahora < this.libre) return false;
    this.libre = ahora + texto.length * .062 + .5 + silencio;
    this.dichos.set(clave, ahora);
    this.decir(clave, texto);
    return true;
  }

  reciente(clave, segundos) { return performance.now() / 1000 - (this.dichos.get(clave) ?? -999) < segundos; }

  suceso(que, a, b, plan) {
    const clave = RENOS[a]?.clave;
    if (que === 'presenta') this.contar('cierre', '¡Se cierran las apuestas! Los renos ya están en la línea de salida.', { urge: true });
    if (que === 'cuenta' && a === 3) this.contar('marcas', '¡En sus marcas! ¡Listos!', { urge: true, silencio: 0 });
    if (que === 'arranca') this.contar('ya', '¡Arrancaron!', { urge: true, silencio: 1.4 });
    if (que === 'mitad') this.contar('mitad', '¡Ya van por la mitad de la carrera!', { urge: performance.now() / 1000 > this.libre - .9 });
    if (que === 'recta') this.contar('recta', '¡Última recta, señoras y señores! ¡Se viene la llegada!', { urge: true, silencio: 4 });
    // Si el narrador está hablando, el cambio de puntero espera su turno.
    if (que === 'puntero' && !this.reciente(`punta-${clave}`, 9) && !this.contar(`punta-${clave}`, FRASES[clave].punta)) this.pendiente = a;
    if (que === 'llega' && b === 1) {
      const pelito = plan.llegadas[plan.orden[1]] - plan.llegadas[a] < .17;
      this.contar(`gana-${clave}`, FRASES[clave].gana, { urge: true, silencio: 0 });
      if (pelito) setTimeout(() => this.contar('foto', '¡No lo puedo creer! ¡Ganó por un pelito!', { urge: true }), 4200);
    }
  }

  // Entre suceso y suceso mira quién sube, quién afloja y si van parejos.
  paso({ real, t, orden, plan }) {
    this.historia = [...this.historia.filter((h) => h.real > real - 3), { real, orden }];
    if (t < 4 || t > plan.duracion - 7 || performance.now() / 1000 < this.libre) return;
    const espera = this.pendiente;
    this.pendiente = null;
    if (espera === orden[0]) { this.contar(`punta-${RENOS[espera].clave}`, FRASES[RENOS[espera].clave].punta); return; }
    const antes = this.historia[0].orden;
    const cambio = orden.map((reno, i) => ({ reno, sube: antes.indexOf(reno) - i })).sort((a, b) => b.sube - a.sube);
    const viene = cambio[0];
    const cae = cambio.at(-1);
    const sitios = orden.map((r) => avance(plan, r, t));
    if (viene.sube >= 2 && viene.reno !== orden[0] && !this.reciente(`viene-${RENOS[viene.reno].clave}`, 14)) this.contar(`viene-${RENOS[viene.reno].clave}`, FRASES[RENOS[viene.reno].clave].viene);
    else if (cae.sube <= -3 && !this.reciente('resbala', 40)) this.contar('resbala', '¡Uy, casi se resbala!');
    else if (!this.parejo && t > 8 && sitios[0] - sitios.at(-1) < 9) this.parejo = this.contar('parejo', '¡Van todos pegaditos! ¡Cualquiera puede ganar!');
    else if (!this.grito && t > plan.duracion * .28) this.grito = this.contar('gritos', '¡Griten, animen, que los renos los oyen!');
  }
}
