import { createSocket } from 'node:dgram';
import { execFile } from 'node:child_process';
import { BlockList } from 'node:net';
import { networkInterfaces } from 'node:os';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);

const VIRTUALES = /^(docker|br-|bridge|veth|virbr|tailscale|u?tun|tap|wg|vmnet|vEthernet|VirtualBox|VMware|awdl|llw)/i;

export const ipsPropias = () => new Set(Object.values(networkInterfaces()).flat().map((d) => d.address));

export const esEstePC = (direccion = '') => ipsPropias().has(direccion.replace(/^::ffff:/, ''));

// Un connect por UDP no envía nada: solo pregunta por qué red saldría.
const ipDeSalida = () => new Promise((resolver) => {
  const enchufe = createSocket('udp4');
  enchufe.on('error', () => { enchufe.close(); resolver(null); });
  enchufe.connect(53, '192.0.2.1', () => {
    const { address } = enchufe.address();
    enchufe.close();
    resolver(address);
  });
});

const nombreDelWifi = async (interfaz) => {
  try {
    const { stdout } = await ejecutar('nmcli', ['-g', 'GENERAL.CONNECTION', 'device', 'show', interfaz], { timeout: 2000 });
    return stdout.trim();
  } catch {
    return '';
  }
};

const rutasDelPC = async () => {
  try {
    const { stdout } = await ejecutar('ip', ['-j', '-4', 'route'], { timeout: 2000 });
    return JSON.parse(stdout);
  } catch {
    return [];
  }
};

const contiene = (cidr, ip) => {
  const [red, bits] = cidr.split('/');
  const lista = new BlockList();
  lista.addSubnet(red, Number(bits));
  return lista.check(ip);
};

// 192.168.1.0/24 → «192.168.1»; 172.20.0.0/21 → «172.20».
const tramo = (cidr) => {
  const [red, bits] = cidr.split('/');
  return red.split('.').slice(0, Math.max(1, Math.floor(bits / 8))).join('.');
};

// Un PC puede tener varias direcciones en el mismo cable, y cada una llega a redes distintas.
export function tramosDe(cidr, rutas) {
  const conRuta = rutas.filter((r) => r.gateway && r.dst.includes('/') && contiene(cidr, r.gateway));
  return [...new Set([...conRuta.map((r) => tramo(r.dst)), tramo(cidr)])];
}

export async function direcciones(puerto) {
  const [salida, rutas] = await Promise.all([ipDeSalida(), rutasDelPC()]);
  const lista = [];
  for (const [interfaz, datos] of Object.entries(networkInterfaces())) {
    if (VIRTUALES.test(interfaz)) continue;
    for (const { family, address, cidr, internal } of datos) {
      if (family !== 'IPv4' || internal || address.startsWith('169.254.')) continue;
      const wifi = /^wl/.test(interfaz) ? await nombreDelWifi(interfaz) : '';
      const tramos = tramosDe(cidr, rutas);
      lista.push({
        nombre: wifi ? `Wi-Fi «${wifi}»` : `Red ${tramos[0]}`,
        url: `http://${address}:${puerto}`,
        principal: address === salida,
        wifi: Boolean(wifi),
      });
    }
  }
  return lista.sort((a, b) => b.principal - a.principal || a.wifi - b.wifi);
}
