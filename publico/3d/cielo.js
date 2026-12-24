import {
  BackSide, BufferGeometry, Color, Float32BufferAttribute, Group, HalfFloatType, LinearFilter, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderTarget,
} from './tres.js';
import { ruido } from './recorrido.js';

export const LUNA = new Vector3(-.42, .5, -.76).normalize();

const RUIDO = `
float azar(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y); }`;

// La aurora es cara de calcular: se pinta aparte, en chico, y el cielo la lee como una imagen.
function crearAurora(capas) {
  const lienzo = new WebGLRenderTarget(960, 256, { type: HalfFloatType, wrapS: RepeatWrapping, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const material = new ShaderMaterial({
    depthTest: false, depthWrite: false, defines: { CAPAS: capas }, uniforms: { reloj: { value: 0 } },
    vertexShader: 'varying vec2 lugar; void main(){ lugar = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 lugar; uniform float reloj; ${RUIDO}
      void main(){
        float a = (lugar.x - .5) * 6.283185, y = lugar.y * lugar.y;
        vec3 d = vec3(vec2(cos(a), sin(a)) * sqrt(1. - y * y), y);
        vec3 suma = vec3(0.);
        for (int i = 0; i < CAPAS; i++){
          float k = (float(i) + .5) / float(CAPAS);
          vec2 p = d.xy / (d.z + .1) * (1. + k * .5);
          float dobla = ruido(p * .5 + vec2(reloj * .02, 3.)) * 5. + ruido(p * 1.5 - reloj * .03) * 1.1;
          float cinta = pow(1. - abs(sin(p.x * .8 + p.y * .35 + dobla)), 6.);
          float rayo = .5 + .8 * ruido(vec2(p.x * 7. + dobla * 2., reloj * .25));
          vec3 tono = mix(vec3(.1, 1., .5), mix(vec3(.1, .62, 1.), vec3(1., .2, .8), smoothstep(.35, .9, k)), smoothstep(.12, .6, k));
          suma += tono * cinta * rayo * exp(-k * 2.1);
        }
        gl_FragColor = vec4(suma / float(CAPAS) * 3.9, 1.);
      }`,
  });
  const escena = new Scene();
  const cuadro = new Mesh(new PlaneGeometry(2, 2), material);
  cuadro.frustumCulled = false;
  escena.add(cuadro);
  const camara = new PerspectiveCamera();
  return {
    textura: lienzo.texture,
    pintar(render, reloj) {
      material.uniforms.reloj.value = reloj;
      render.setRenderTarget(lienzo);
      render.render(escena, camara);
      render.setRenderTarget(null);
    },
  };
}

export function crearCielo({ capas = 20 } = {}) {
  const grupo = new Group();
  const aurora = crearAurora(capas);
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { reloj: { value: 0 }, luna: { value: LUNA }, fiesta: { value: 0 }, aurora: { value: aurora.textura } },
    vertexShader: 'varying vec3 rumbo; void main(){ rumbo = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 rumbo; uniform float reloj, fiesta; uniform vec3 luna; uniform sampler2D aurora; ${RUIDO}
      void main(){
        vec3 d = normalize(rumbo);
        float y = max(d.y, 0.);
        vec3 c = mix(vec3(.075, .125, .36), vec3(.018, .036, .165), smoothstep(0., .32, y));
        c = mix(c, vec3(.008, .014, .075), smoothstep(.25, .95, y));
        c += vec3(.32, .16, .34) * exp(-y * 13.) * .42;
        vec2 q = d.xz / (1. + d.y) * 210.;
        vec2 celda = floor(q);
        float suerte = azar(celda);
        float punto = smoothstep(.42, .0, length(fract(q) - .5 - (vec2(azar(celda + 7.), azar(celda + 3.)) - .5) * .5));
        c += vec3(.85, .92, 1.) * punto * step(.955, suerte) * (.6 + .4 * sin(reloj * 2. + suerte * 900.)) * smoothstep(.03, .22, y) * 1.25;
        if (d.y > .015) c += texture2D(aurora, vec2(atan(d.z, d.x) / 6.283185 + .5, sqrt(d.y))).rgb * smoothstep(.015, .2, d.y) * (1. - smoothstep(.62, 1., d.y)) * (.72 + fiesta * .4);
        float cerca = dot(d, luna);
        vec3 disco = vec3(1., .96, .84) * (1.05 - .2 * ruido(d.xy * 60.) - .12 * ruido(d.xy * 130.));
        c = mix(c, disco * 1.5, smoothstep(.99892, .99906, cerca));
        c += vec3(.55, .66, 1.) * (pow(max(cerca, 0.), 900.) * .5 + pow(max(cerca, 0.), 60.) * .16);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const domo = new Mesh(new SphereGeometry(900, 48, 32), material);
  domo.renderOrder = -10;
  domo.frustumCulled = false;
  grupo.add(domo);

  // Tres cordilleras nevadas que se pierden en la bruma.
  [[820, 175, 0x1a2866, 0x5674cf, 1.3], [640, 112, 0x14205a, 0x4562bd, 5.1], [470, 58, 0x101a4c, 0x3350a4, 8.7]].forEach(([radio, alto, base, nieve, semilla], n) => {
    const puntos = [], colores = [], caras = [];
    const [abajo, arriba] = [new Color(base), new Color(nieve)];
    const vueltas = 340, pisos = 9;
    for (let i = 0; i <= vueltas; i++) {
      const a = (i / vueltas) * Math.PI * 2;
      const x = Math.cos(a), z = Math.sin(a);
      const pico = alto * (.2 + .75 * (1 - Math.abs(ruido(x * 7 + semilla, z * 7) * 2 - 1)) * (.35 + ruido(x * 2.6 + semilla, z * 2.6 + 7)) + .2 * (1 - Math.abs(ruido(x * 23 + semilla, z * 23) * 2 - 1)) + .06 * ruido(i * .8, semilla));
      for (let k = 0; k <= pisos; k++) {
        const y = k / pisos;
        const corre = (ruido(i * .9 + semilla, k * 3.1) - .5) * 30 * (1 - y);
        puntos.push(x * (radio + corre), -14 + pico * y, z * (radio + corre));
        const nevado = Math.min(1, Math.max(0, (y - .22 + (ruido(i * .55, k * .9 + semilla) - .5) * 1.1) * 1.6));
        const c = abajo.clone().lerp(arriba, nevado * (.35 + .65 * ruido(i * .33 + 3, k * .5)));
        colores.push(c.r, c.g, c.b);
        if (i && k) { const p = i * (pisos + 1) + k; caras.push(p, p - 1, p - pisos - 1, p - 1, p - pisos - 2, p - pisos - 1); }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(puntos, 3));
    g.setAttribute('color', new Float32BufferAttribute(colores, 3));
    g.setIndex(caras);
    const cadena = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, fog: false, side: BackSide, depthWrite: false }));
    cadena.material.side = 2;
    cadena.renderOrder = -9 + n;
    cadena.frustumCulled = false;
    grupo.add(cadena);
  });
  return { grupo, material, aurora };
}
