# Prueba en la misma red

## Equipo que ejecuta el backend

1. Obtén su IP LAN con `ipconfig`; por ejemplo, `192.168.1.68`.
2. Arranca Docker Compose permitiendo conexiones externas al Gateway:

   ```powershell
   $env:GATEWAY_BIND_HOST = "0.0.0.0"
   $env:CORS_ORIGINS = "http://192.168.1.68:5500"
   docker compose -f ..\..\GameTracker\compose.yaml up --build
   ```

3. Si Windows Firewall pregunta, permite el puerto TCP `8080` en la red
   privada. También debe estar accesible el puerto donde se sirve el cliente.

## Equipo cliente

Sirve el frontend, por ejemplo con:

```powershell
python -m http.server 5500
```

Luego abre:

```text
http://192.168.1.68:5500
```

El `config.js` detecta que no es `localhost` y usa automáticamente
`http://192.168.1.68:8080` como Gateway. Si el Gateway está en otro equipo,
define antes de cargar los módulos:

```html
<script>
  globalThis.__GAMETRACKER_API_BASE__ = "http://192.168.1.68:8080";
</script>
```

No abras `index.html` con doble clic (`file://`); usa un servidor HTTP.
