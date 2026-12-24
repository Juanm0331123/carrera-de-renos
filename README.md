# Carrera de renos

**Autor:** Juan Miguel León Gómez

Una carrera de renos en 3D para jugar en familia o con el equipo de trabajo. Cada persona escoge su reno desde el celular o el computador, y la carrera se transmite en la pantalla del **host** con narrador, varias cámaras y foto de llegada. Nadie instala nada.

![La carrera en la pantalla del host, con posiciones, público y tren](docs/carrera.png)

- Ocho renos: Aguinaldo, Villancico, Buñuelo, Pesebre, Tutaina, Canelazo, Chispitas y Natilla.
- Pura suerte: el orden de llegada se sortea antes de correr, y todos los renos tienen la misma probabilidad.
- Se juega por puntos o con boletas. El pozo se calcula y se reparte solo.
- Cada persona ve la carrera detrás de su reno y lo anima con un botón.
- Hasta 40 personas, carreras de 30, 45 o 60 segundos.
- Sin cuentas, sin anuncios y sin paquetes de npm por instalar. En la red de la casa funciona aunque no haya internet.

## Empezar

1. Instala [Node.js](https://nodejs.org/es/download) 20 o superior en el computador que hará de host.
2. Descarga el proyecto:

   ```bash
   git clone https://github.com/Juanm0331123/carrera-de-renos.git
   cd carrera-de-renos
   ```

   Sin Git: botón **Code**, **Download ZIP**, y descomprime la carpeta.
3. Enciéndelo:

   | Sistema | Cómo |
   |---|---|
   | Windows | Doble clic en `iniciar.bat` |
   | Mac | `npm start` |
   | Linux | `./iniciar.sh` o `npm start` |

Se abre `http://localhost:2414/host`, la pantalla del host. El host también puede correr en otra ventana, con `http://localhost:2414`.

Falta un paso: **abrir la ruta para que los demás entren**.

## Abrir la ruta para los demás

Recién encendido, el juego puede estar visible solo para tu computador, porque el cortafuegos suele bloquear a los demás equipos. Quien haga de host, o el agente que le ayude, debe abrir el puerto **2414** según desde dónde vayan a jugar.

### Opción 1: todos en la misma red

Es la recomendada: todos conectados al mismo Wi-Fi o al mismo router que el host.

**Windows.** La primera vez aparece un aviso del cortafuegos: marca **Redes privadas** y permite el acceso. Si no apareció, abre PowerShell como administrador:

```powershell
New-NetFirewallRule -DisplayName "Carrera de renos" -Direction Inbound -Protocol TCP -LocalPort 2414 -Action Allow -Profile Private -RemoteAddress LocalSubnet
```

**Mac.** Si pregunta si `node` puede aceptar conexiones entrantes, elige **Permitir**.

**Linux.** Cambia `192.168.1.0/24` por tu red:

```bash
sudo ufw allow proto tcp from 192.168.1.0/24 to any port 2414    # Ubuntu, Debian y otros con ufw
sudo firewall-cmd --add-port=2414/tcp                            # Fedora y otros con firewalld, hasta reiniciar
```

Después, cada persona escanea el QR de la pantalla del host o escribe la dirección que aparece debajo, por ejemplo `http://192.168.1.10:2414`. Si el computador está en varias redes, la pantalla muestra una dirección por cada una.

### Opción 2: por internet

Sirve cuando alguien está en otra casa. Hace falta una dirección pública que llegue a tu computador, y lo más sencillo es un túnel. Con [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) solo el host instala algo:

1. Instala [Tailscale](https://tailscale.com/download) e inicia sesión.
2. Abre el túnel. La primera vez muestra un enlace para activar Funnel:

   ```bash
   tailscale funnel 2414
   ```

3. Copia la dirección que entrega, parecida a `https://mi-pc.mi-red.ts.net`, y enciende el juego con ella para que salga en el QR:

   ```bash
   RENOS_URL=https://mi-pc.mi-red.ts.net npm start            # Mac y Linux
   ```

   ```powershell
   $env:RENOS_URL="https://mi-pc.mi-red.ts.net"; npm start    # Windows, en PowerShell
   ```

### Opción 3: en un servidor de internet (Render)

Sirve cuando la reunión es en otra casa y no quieres depender de su red ni de tu computador. El juego queda en una dirección fija y el host entra a `/host` desde cualquier aparato con una clave.

1. Sube el proyecto a un repositorio de GitHub (un fork sirve).
2. En [Render](https://render.com), **New → Blueprint** y elige el repositorio. Usa `render.yaml`.
3. Render pide `RENOS_CLAVE_HOST`: escribe la clave del host. Sin ella el servidor no arranca.
4. Abre `https://<tu-servicio>.onrender.com/host`, escribe la clave y pon esa pantalla en el TV. El QR ya muestra la dirección pública.

En el plan gratis el servicio se duerme tras 15 minutos sin visitas y tarda cerca de un minuto en despertar: ábrelo un rato antes de jugar. Si se reinicia, la jornada empieza de nuevo y hay que volver a escribir la clave.

`RENOS_CLAVE_HOST` también funciona en la casa: con ella, cualquier aparato de la red puede abrir `/host` escribiendo la clave.

También se puede redirigir el puerto TCP 2414 desde el router hacia el computador del host. Esa conexión va sin cifrar, y algunos proveedores de internet no la permiten.

Los túneles rápidos de Cloudflare (`trycloudflare.com`) no sirven aquí: [no admiten la conexión en vivo](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) (SSE) que usa el juego.

### Seguridad

- La pantalla del host solo funciona en el computador del host, también si hay un túnel, salvo para quien escriba `RENOS_CLAVE_HOST` si está puesta.
- Cualquiera que tenga el enlace puede entrar a jugar. Compártelo solo con tu grupo.
- No configures el túnel para que cambie el encabezado `Host` a `localhost`.
- Abre el puerto solo a tu red, no a todo internet, si van a jugar en la misma casa.

### Cerrar la ruta al terminar

```powershell
Remove-NetFirewallRule -DisplayName "Carrera de renos"         # Windows
```

```bash
sudo ufw delete allow proto tcp from 192.168.1.0/24 to any port 2414
sudo firewall-cmd --remove-port=2414/tcp
tailscale funnel reset
```

### Si alguien no puede entrar

| Qué pasa | Qué revisar |
|---|---|
| Abre en el host, pero en ningún otro equipo | El cortafuegos del host. En Windows, que la red esté como **Privada** y que no haya una regla que bloquee **Node.js** porque se canceló el aviso. |
| Unos entran y otros no | Que todos estén en la misma red. Las redes de invitados suelen aislar los equipos. |
| El host tiene varias direcciones | Probar la otra. Cada una llega a una red distinta. |
| Equipos en redes distintas de una oficina | El router debe permitir el paso entre ellas. Si no, comparte un Wi-Fi desde el computador del host. |
| «Ya hay alguien que se llama…» | En la pantalla del host, tocar ese nombre y elegir **Pasar a otro aparato**. |

### Lista para quien lo configura, persona o agente

1. `node --version` muestra 20 o superior.
2. `npm test` termina sin fallas.
3. `npm start` imprime la dirección del host y las de los jugadores.
4. `http://localhost:2414/` responde 200 en el computador del host.
5. El cortafuegos permite TCP 2414 solo desde la red que va a jugar.
6. Otro equipo abre la dirección de los jugadores. Probarlo desde el mismo host no basta.
7. Abrirlo a internet necesita el permiso del dueño del computador.
8. La carpeta `datos/` tiene los nombres de quienes juegan: no se publica.

## Cómo se juega

1. Cada persona entra, escribe su nombre y escoge un reno. Varias personas pueden ir con el mismo.
2. Si quieren pozo, el host escribe el **valor de la boleta** y marca **Pagó** a cada quien. Sin valor, se juega por puntos.
3. El host presiona **¡Que corran!**

<p align="center"><img src="docs/celular.png" alt="Elección del reno y carrera en el celular" width="620"></p>

Gana el primer reno en llegar que tenga boletas, y su gente se reparte el pozo:

![Podio con la llegada, el pozo repartido y la tabla de la jornada](docs/podio.png)

Las reglas completas están en [REGLAS.md](REGLAS.md).

La jornada se guarda en `datos/jornada.json`: si el computador se reinicia, sigue donde iba, incluso a mitad de una carrera. **Reiniciar todo** borra personas, pagos y puntos.

## Si se ve lento

El juego mide su propia fluidez y baja el detalle solo: menos sombras, menos nieve, menos brillo. En un equipo sin aceleración gráfica muestra el recorrido por carriles, y se juega igual.

Para volver a probar con todo el detalle, borra los datos del sitio en el navegador y recarga.

## Ajustes

| Variable | Para qué | Si no se pone |
|---|---|---|
| `RENOS_URL` | Dirección pública que se muestra en el QR | En Render, `RENDER_EXTERNAL_URL`; si no, solo las direcciones de la red local |
| `RENOS_CLAVE_HOST` | Clave para abrir `/host` desde otro aparato o desde internet | Solo el computador del host abre `/host`; en Render es obligatoria |
| `RENOS_PUERTO` | Puerto del servidor | `2414` |
| `RENOS_DATOS` | Carpeta de la jornada, con `npm start` | `datos/` |

En Linux con systemd, `./iniciar.sh` deja el juego encendido como servicio:

```bash
systemctl --user stop carrera-de-renos       # apagar
journalctl --user -u carrera-de-renos -f     # ver los mensajes del servidor
```

Si tu computador necesita pasos propios de red, ponlos en `red.local.sh`: `iniciar.sh` lo ejecuta y Git lo ignora.

## Archivos

| Archivo | Contenido |
|---|---|
| `carrera.js` | Apuestas, sorteo, pozo y puntos |
| `servidor.js`, `red.js` | Servidor, conexión en vivo y direcciones de red |
| `publico/plan.js` | Trazado de la carrera: lo comparten el servidor y las pantallas |
| `publico/transmision.js` | Sucesos de la carrera y narrador |
| `publico/host.*`, `publico/jugador.*` | Pantallas del host y de cada persona |
| `publico/3d/` | Pista, renos, pueblo, cielo, nieve y cámaras |
| `publico/sonido.js`, `publico/voz/` | Efectos y música generados en el navegador; voz del narrador |
| `herramientas/tres.js` | Lista de piezas para volver a armar `publico/3d/tres.js` |
| `publico/entrar-host.html` | Pantalla de la clave del host |
| `render.yaml` | Despliegue en Render |
| `pruebas/` | Pruebas del sorteo, los pagos, la red y la clave del host |

Todas las pantallas reciben tres datos: semilla, orden de llegada y duración. Con eso dibujan la misma carrera sin enviar posiciones por la red.

## Licencias

El código tiene licencia [MIT](LICENSE). Lo que viene de otros autores conserva la suya:

- [three.js](https://threejs.org/) 0.188.0, empaquetado en `publico/3d/tres.js`: MIT.
- Reno animado: [Stag](https://poly.pizza/m/tQdzbZ1Cmw), de Quaternius: CC0 1.0.
- Pinos, casas, tren y muñecos: [Holiday Kit](https://kenney.nl/assets/holiday-kit), de Kenney: CC0 1.0.
- Tipografías Shrikhand y Archivo: SIL Open Font License 1.1, incluida en `publico/fuentes/`.
- Generador de QR (`qr.mjs`) de Kazuhiko Arase: MIT.
- Música: «Jingle Bells», de James Pierpont, y «We Wish You a Merry Christmas», tradicional, ambas de dominio público y tocadas por el navegador.
- Voz del narrador sintetizada con Chatterbox Multilingual, de Resemble AI: MIT.
- Timbre y acento a partir de [Crowdsourced high-quality Colombian Spanish speech data set](https://www.openslr.org/72/) (OpenSLR 72), de Google: CC BY-SA 4.0. Las grabaciones de `publico/voz/` se comparten con esa misma licencia.

## Autor

Juan Miguel León Gómez
