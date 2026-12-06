# DataPro 3.0 — Sistema ERP y POS Administrativo

Aplicación web administrativa y Punto de Venta (POS) inspirada en el clásico sistema **DataPro de MS-DOS**, diseñada para operar **100% con teclado**, con respuesta instantánea, adaptabilidad multi-negocio y salida de impresión limpia en blanco y negro.

## Características principales

- **Estética MS-DOS clásica:** alto contraste, fuente monoespaciada, cero animaciones y navegación fluida por teclado (`F1`–`F10`, `Enter` entre campos, `Flechas`, `Re Pág`/`Av Pág`, `ESC`).
- **Activador de módulos y funciones (`[F10]`):** activa o desactiva módulos y reglas operativas al instante para adaptar el sistema a bodega, supermercado, ferretería, repuestos o comercio general.
- **Facturación rápida (POS) y Multi-Caja:** soporte para múltiples cajas con apertura/cierre/arqueo, moneda dual configurable, cálculo de IVA y pagos de contado o crédito.
- **Inventario universal:** códigos, categorías, unidades (`UND`, `KG`, `LT`, `CAJA`, `PAQ`, `MT`), costos, precios duales, stock mínimo y emisión de etiquetas (`[F6]`).
- **Compras, CxC, CxP y Gastos:** recepción de mercancía con actualización automática de stock/costos, control de cuentas por cobrar y pagar con abonos parciales/totales y control de egresos.
- **Libros Contables y Flujo de Caja:** Libro de Ventas, Libro de Compras y balance operativo filtrable por fecha e imprimible.
- **Etiquetas y Directorio:** cola de impresión con códigos de barra SVG y directorio unificado de clientes y proveedores.
- **Usuarios y Roles:** Administrador, Cajero/Vendedor y Almacenista.

## Acceso inicial por defecto

- **Administrador:** clave `1234`
- **Cajero/Vendedor:** clave `1`

## Instalación y ejecución local

```bash
npm install
npm run dev
```

Para generar el compilado de producción:

```bash
npm run build
```
