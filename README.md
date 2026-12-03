# LiteTube

<p align="center"><strong>YouTube, más ligero y sin API key.</strong></p>

LiteTube es una interfaz ligera construida con HTML, CSS y JavaScript sin frameworks. Permite buscar vídeos mediante instancias públicas comunitarias de Invidious, reproducirlos con el reproductor oficial de YouTube y guardar listas localmente.

> LiteTube es independiente y no está afiliado a YouTube ni a Google. La disponibilidad de las instancias públicas puede cambiar.

## Funciones

- Búsqueda sin API key mediante instancias públicas de Invidious, con reintento automático entre varias instancias.
- Reproducción embebida de YouTube y apertura directa mediante URL o ID de vídeo.
- Tendencias regionales; región configurable en Ajustes.
- Listas locales de Ver más tarde, Favoritos, historial y cola de reproducción.
- Búsquedas populares, paginación y ordenación por fecha o título.
- Tema claro/oscuro/sistema, diseño adaptable, animaciones y soporte para movimiento reducido.
- Compartir enlaces, contador de listas y atajos de teclado (`/` para enfocar búsqueda).
- Sin dependencias UI, analítica ni credenciales guardadas.

## Búsqueda sin API key

La aplicación consulta el endpoint público compatible con Invidious en instancias comunitarias. No requiere credenciales ni configura una clave. Al ser servicios de terceros, cualquiera de las instancias puede cambiar de dominio, estar temporalmente caída, limitar peticiones o no permitir solicitudes desde el navegador (CORS). Si la búsqueda no está disponible, LiteTube muestra un aviso y aún puedes reproducir pegando un enlace de YouTube o un ID de 11 caracteres. Las listas, preferencias e historial se almacenan en el almacenamiento local de tu navegador.

## Ejecutar localmente

```sh
python3 -m http.server 8000
```

Abre <http://localhost:8000>.

## GitHub Pages

Configura Pages en **Settings → Pages** y elige **GitHub Actions** como fuente. El workflow del repositorio publica la aplicación.

## Privacidad y atribución

LiteTube no recopila analítica. La búsqueda envía el término consultado a una instancia pública de Invidious y la reproducción conecta con YouTube. Los datos guardados localmente no se sincronizan entre dispositivos. YouTube y los vídeos pertenecen a sus respectivos titulares.
