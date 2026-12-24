import { Matrix4, Vector3 } from './tres.js';

export const ANCHO = 8.8;
export const CARRIL = 2;
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const arriba = new Vector3(0, 1, 0);

const revuelto = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
export function ruido(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (revuelto(i, j) * (1 - u) + revuelto(i + 1, j) * u) * (1 - v) + (revuelto(i, j + 1) * (1 - u) + revuelto(i + 1, j + 1) * u) * v;
}

// La pista es una línea que ondula por el bosque. Todo se ubica con (s, u, h): cuánto se ha avanzado, qué tan al lado y qué tan alto.
export class Recorrido {
  constructor(largo) { this.largo = largo; }

  curva(s) { return suave(15, 110, s) * (1 - suave(this.largo - 130, this.largo - 45, s)); }

  centro(s, sale = new Vector3()) {
    const k = this.curva(s);
    return sale.set(k * (24 * Math.sin(s / 105) + 6 * Math.sin(s / 47 + 1.3)), k * (3.4 * Math.sin(s / 62 + .6) + 1.3 * Math.sin(s / 27)), -s);
  }

  marco(s) {
    const punto = this.centro(s);
    const avanza = this.centro(s + .5).sub(this.centro(s - .5)).normalize();
    const lado = new Vector3().crossVectors(avanza, arriba).normalize();
    return { punto, avanza, lado, techo: new Vector3().crossVectors(lado, avanza) };
  }

  // Altura del terreno sobre el centro de la pista.
  altura(s, u) {
    const a = Math.abs(u);
    if (a < ANCHO) return 0;
    const borde = .75 * suave(ANCHO, ANCHO + 1, a) * (.75 + .5 * ruido(s * .35, u));
    const via = u < 0 ? suave(13, 14.5, a) * (1 - suave(21, 24, a)) : 0;
    const loma = suave(12, 46, a) * (1.2 + 5 * ruido(s * .022, u * .03 + 9)) + suave(40, 150, a) * (8 + 26 * ruido(s * .009 + 4, u * .012));
    return (borde + loma) * (1 - via) + .7 * via;
  }

  sitio(s, u, h = 0, sale = new Vector3()) {
    const m = this.marco(s);
    return sale.copy(m.punto).addScaledVector(m.lado, u).add({ x: 0, y: h, z: 0 });
  }

  suelo(s, u, h = 0, sale) { return this.sitio(s, u, this.altura(s, u) + h, sale); }

  // Matriz para poner algo mirando hacia la meta; giro en radianes alrededor de lo vertical.
  matriz(s, u, h, giro = 0, escala = 1, sigueLoma = false) {
    const m = this.marco(s);
    const z = m.avanza.clone().negate();
    if (!sigueLoma) z.setY(0).normalize();
    const y = sigueLoma ? m.techo : arriba;
    const base = new Matrix4().makeBasis(m.lado, y, z).multiply(new Matrix4().makeRotationY(giro)).scale(Array.isArray(escala) ? new Vector3(...escala) : new Vector3(escala, escala, escala));
    return base.setPosition(this.sitio(s, u, h));
  }
}
