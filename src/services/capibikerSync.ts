import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  AppDatabase,
  Invoice,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseLine,
  ThirdParty,
  WebOrder,
} from '../types';

export const DEFAULT_SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://gsbqehyjrlbjypmfcsad.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_QSPKtuvXUEsZQQoVBju01w_xhMn9W5i';
export const DEFAULT_R2_PUBLIC_URL =
  import.meta.env.VITE_R2_PUBLIC_URL || 'https://pub-5f6f58dadb034907ab52f2fda882d049.r2.dev';
export const DEFAULT_CATALOG_URL = 'https://capi-biker-1-0.pages.dev/';

let client: SupabaseClient | null = null;

export function getCapiBikerClient(): SupabaseClient {
  if (!client) {
    client = createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY);
  }
  return client;
}

export function getProductImageUrl(
  imageKey?: string,
  r2Base?: string,
  cacheBuster?: number
): string {
  const key = String(imageKey || '').trim();
  if (!key) return '';
  if (/^https?:\/\//i.test(key)) {
    return cacheBuster ? `${key}?v=${cacheBuster}` : key;
  }
  const base = String(r2Base || DEFAULT_R2_PUBLIC_URL).replace(/\/+$/, '');
  const url = `${base}/${key.replace(/^\/+/, '')}`;
  return cacheBuster ? `${url}?v=${cacheBuster}` : url;
}

interface SbProductRow {
  id: number;
  codigo: string;
  nombre: string;
  modelo: string;
  marca: string;
  costo: number | string;
  lista_d: number | string;
  venta_m: number | string;
  venta_d: number | string;
  stock: number;
  ubicacion: string | null;
  imagen: string;
  activo: boolean;
}

interface SbClientRow {
  id: string;
  doc: string;
  name: string;
  phone: string;
  direccion: string;
}

interface SbVentaRow {
  id: number;
  factura: string;
  fecha: string;
  cedula: string;
  monto: number | string;
  nombre: string;
  telefono: string;
  direccion: string;
  metodo_pago: string;
  delivery: number | string;
  subtotal: number | string;
  descuento: number | string;
}

interface SbVentaDetalleRow {
  id: number;
  factura: string;
  codigo: string;
  nombre: string;
  unidad: number;
  precio: number | string;
  venta_d: number | string | null;
}

interface SbCompraRow {
  id: number;
  proveedor: string;
  factura: string;
  fecha: string;
  marca: string;
  monto: number | string;
  estado: string;
  pagado: boolean;
  metodo_pago: string;
}

interface SbCompraDetalleRow {
  id: number;
  compra_id: number | null;
  fecha: string;
  factura: string;
  codigo: string;
  nombre: string;
  unidad: number;
  costo: number | string;
  lista_d: number | string | null;
  venta_m: number | string | null;
  venta_d: number | string | null;
  estado: string;
  pagado: boolean;
}

interface SbOrderRow {
  id: string;
  doc: string;
  customer_name: string;
  phone: string;
  total: number | string;
  status: string;
  created_at: string;
  order_items?: Array<{
    id: string;
    product_id: number | null;
    codigo: string | null;
    name: string;
    price: number | string;
    qty: number;
  }>;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function mapMethod(raw: string): PaymentMethod {
  const s = (raw || '').toLowerCase();
  if (s.includes('bs')) return 'Efectivo Bs';
  if (s.includes('movil')) return 'Pago Movil';
  if (s.includes('punto')) return 'Punto de Venta';
  if (s.includes('transf')) return 'Transferencia';
  if (s.includes('zelle') || s.includes('binance')) return 'Zelle';
  if (s.includes('cred')) return 'Credito';
  return 'Efectivo USD';
}

export interface CapiBikerSyncResult {
  products: Product[];
  clients: ThirdParty[];
  invoices: Invoice[];
  purchases: Purchase[];
  webOrders: WebOrder[];
}

/**
 * Lee unicamente las tablas de CapiBiker 1.0 (products, clients, ventas, compras, orders).
 * Nunca accede ni modifica tablas de catalogtwom_* ni de otros proyectos.
 */
export async function fetchAllFromCapiBiker(currentDb: AppDatabase): Promise<CapiBikerSyncResult> {
  const sb = getCapiBikerClient();

  const [prodRes, cliRes, venRes, venDetRes, comRes, comDetRes, ordRes] = await Promise.all([
    sb.from('products').select('*').order('nombre').limit(2000),
    sb.from('clients').select('*').order('name').limit(1000),
    sb.from('ventas').select('*').order('id', { ascending: false }).limit(300),
    sb.from('ventas_detalle').select('*').order('id', { ascending: false }).limit(2000),
    sb.from('compras').select('*').order('id', { ascending: false }).limit(300),
    sb.from('compras_detalle').select('*').order('id', { ascending: false }).limit(2000),
    sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(200),
  ]);

  if (prodRes.error) throw new Error(`Error leyendo productos: ${prodRes.error.message}`);
  if (cliRes.error) throw new Error(`Error leyendo clientes: ${cliRes.error.message}`);

  const products: Product[] = ((prodRes.data || []) as SbProductRow[]).map((r) => {
    const retail = num(r.venta_d) || num(r.venta_m) || num(r.lista_d);
    return {
      id: `sb-p-${r.id}`,
      remoteId: r.id,
      code: (r.codigo || '').trim(),
      reference: (r.marca || '').trim(),
      model: (r.modelo || '').trim(),
      category: (r.modelo || r.marca || 'Repuestos').trim(),
      location: (r.ubicacion || '').trim(),
      unit: 'UND',
      description: (r.nombre || r.codigo || '').trim(),
      costUsd: num(r.costo),
      listPriceUsd: num(r.lista_d),
      wholesalePriceUsd: num(r.venta_m),
      priceUsd: retail,
      taxExempt: false,
      stock: Number(r.stock) || 0,
      minStock: 3,
      imageKey: (r.imagen || '').trim(),
      active: r.activo !== false,
    };
  });

  const clients: ThirdParty[] = ((cliRes.data || []) as SbClientRow[]).map((c) => ({
    id: `sb-c-${c.id}`,
    remoteId: c.id,
    type: 'Cliente',
    rif: (c.doc || '').trim(),
    name: (c.name || '').trim(),
    phone: (c.phone || '').trim(),
    address: (c.direccion || '').trim(),
    creditLimitUsd: 200,
  }));

  const ventaDetRows = (venDetRes.data || []) as SbVentaDetalleRow[];
  const invoices: Invoice[] = ((venRes.data || []) as SbVentaRow[]).map((v) => {
    const totalUsd = num(v.monto);
    const ivaFactor = currentDb.config.features.taxIva ? currentDb.config.ivaRate / 100 : 0;
    const base = ivaFactor > 0 ? totalUsd / (1 + ivaFactor) : totalUsd;
    const iva = totalUsd - base;
    const dets = ventaDetRows.filter((d) => String(d.factura || '') === String(v.factura || ''));
    const iso = v.fecha ? String(v.fecha) : new Date().toISOString();
    return {
      id: `sb-v-${v.id}`,
      number: String(v.factura || v.id),
      date: iso.slice(0, 10),
      time: iso.slice(11, 19) || '12:00:00',
      registerId: currentDb.config.activeRegisterId,
      registerName: 'CAJA 01',
      cashierName: 'CAPIBIKER',
      clientId: '',
      clientRif: v.cedula || 'V-00000000-0',
      clientName: v.nombre || 'CONSUMIDOR FINAL',
      condition: (v.metodo_pago || '').toLowerCase().includes('cred') ? 'Credito' : 'Contado',
      paymentMethod: mapMethod(v.metodo_pago),
      exchangeRate: currentDb.config.exchangeRate,
      ivaRate: currentDb.config.ivaRate,
      exemptUsd: 0,
      taxableBaseUsd: Number(base.toFixed(2)),
      ivaUsd: Number(iva.toFixed(2)),
      totalUsd,
      totalBs: Number((totalUsd * currentDb.config.exchangeRate).toFixed(2)),
      templateId: currentDb.invoiceTemplates[0]?.id ?? 'tpl-80mm',
      lines: dets.map((d) => {
        const unitPrice = num(d.precio) || num(d.venta_d);
        return {
          productId: '',
          code: d.codigo || '',
          reference: '',
          description: d.nombre || d.codigo || '',
          unit: 'UND',
          qty: Number(d.unidad) || 1,
          unitPriceUsd: unitPrice,
          discountPct: 0,
          taxExempt: false,
          subtotalUsd: Number((unitPrice * (Number(d.unidad) || 1)).toFixed(2)),
        };
      }),
    };
  });

  const compraDetRows = (comDetRes.data || []) as SbCompraDetalleRow[];
  const purchases: Purchase[] = ((comRes.data || []) as SbCompraRow[]).map((c) => {
    const dets = compraDetRows.filter(
      (d) =>
        d.compra_id === c.id ||
        String(d.factura || '').trim().toLowerCase() ===
          `${(c.proveedor || '').trim().toLowerCase()}${c.factura ? ' ' + c.factura.trim().toLowerCase() : ''}`
    );
    const lines: PurchaseLine[] = dets.map((d) => {
      const qty = Number(d.unidad) || 0;
      const costUsd = num(d.costo);
      return {
        productId: '',
        code: d.codigo || '',
        description: d.nombre || d.codigo || '',
        qty,
        costUsd,
        listPriceUsd: d.lista_d !== null ? num(d.lista_d) : undefined,
        wholesalePriceUsd: d.venta_m !== null ? num(d.venta_m) : undefined,
        retailPriceUsd: d.venta_d !== null ? num(d.venta_d) : undefined,
        subtotalUsd: Number((qty * costUsd).toFixed(2)),
      };
    });
    const totalUsd = num(c.monto) || lines.reduce((s, l) => s + l.subtotalUsd, 0);
    const iso = c.fecha ? String(c.fecha) : new Date().toISOString();
    return {
      id: `sb-pur-${c.id}`,
      remoteId: c.id,
      supplierInvoice: (c.factura || '').trim() || `S/N-${c.id}`,
      date: iso.slice(0, 10),
      supplierId: '',
      supplierRif: c.proveedor || 'PROVEEDOR',
      supplierName: c.proveedor || c.marca || 'PROVEEDOR',
      condition: c.pagado ? 'Contado' : 'Credito',
      paid: Boolean(c.pagado),
      paymentMethod: c.metodo_pago || '',
      status: c.estado === 'procesada' ? 'procesada' : 'borrador',
      exchangeRate: currentDb.config.exchangeRate,
      ivaRate: 0,
      baseUsd: totalUsd,
      ivaUsd: 0,
      totalUsd,
      totalBs: Number((totalUsd * currentDb.config.exchangeRate).toFixed(2)),
      lines,
    };
  });

  const webOrders: WebOrder[] = ((ordRes.data || []) as SbOrderRow[]).map((o) => ({
    id: o.id,
    doc: o.doc || '',
    customerName: o.customer_name || '',
    phone: o.phone || '',
    totalUsd: num(o.total),
    status: o.status || 'pendiente',
    createdAt: o.created_at || '',
    items: (o.order_items || []).map((it) => ({
      id: it.id,
      productId: it.product_id ?? undefined,
      code: it.codigo || '',
      name: it.name || '',
      priceUsd: num(it.price),
      qty: Number(it.qty) || 1,
    })),
  }));

  return { products, clients, invoices, purchases, webOrders };
}

export async function saveProductToSupabase(product: Product): Promise<Product> {
  const sb = getCapiBikerClient();
  const payload = {
    codigo: product.code.trim().toUpperCase(),
    nombre: product.description.trim().toUpperCase(),
    modelo: (product.model ?? '').trim().toUpperCase(),
    marca: (product.reference ?? '').trim().toUpperCase(),
    ubicacion: (product.location ?? '').trim().toUpperCase() || null,
    costo: Number(product.costUsd) || 0,
    lista_d: Number(product.listPriceUsd ?? product.costUsd) || 0,
    venta_m: Number(product.wholesalePriceUsd ?? product.priceUsd) || 0,
    venta_d: Number(product.priceUsd) || 0,
    stock: Math.max(0, Math.round(Number(product.stock) || 0)),
    imagen: (product.imageKey ?? '').trim(),
    activo: product.active !== false,
    updated_at: new Date().toISOString(),
  };

  if (product.remoteId) {
    const { data, error } = await sb
      .from('products')
      .update(payload)
      .eq('id', product.remoteId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { ...product, remoteId: (data as SbProductRow).id, code: payload.codigo };
  }

  const { data, error } = await sb
    .from('products')
    .upsert(payload, { onConflict: 'codigo' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  const row = data as SbProductRow;
  return {
    ...product,
    id: `sb-p-${row.id}`,
    remoteId: row.id,
    code: row.codigo,
  };
}

export async function deleteProductFromSupabase(product: Product): Promise<void> {
  const sb = getCapiBikerClient();
  if (product.remoteId) {
    const { error } = await sb.from('products').delete().eq('id', product.remoteId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await sb.from('products').delete().eq('codigo', product.code.trim().toUpperCase());
  if (error) throw new Error(error.message);
}

export async function adjustProductStockInSupabase(product: Product, newStock: number): Promise<void> {
  const sb = getCapiBikerClient();
  const rounded = Math.max(0, Math.round(newStock));
  const query = product.remoteId
    ? sb.from('products').update({ stock: rounded, updated_at: new Date().toISOString() }).eq('id', product.remoteId)
    : sb.from('products').update({ stock: rounded, updated_at: new Date().toISOString() }).eq('codigo', product.code);
  const { error } = await query;
  if (error) throw new Error(error.message);
}

async function compressImageToBase64(file: File): Promise<{ contenido_base64: string; content_type: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Imagen invalida'));
    el.src = dataUrl;
  });

  const maxSide = 1200;
  let w = img.width;
  let h = img.height;
  if (w > maxSide || h > maxSide) {
    if (w >= h) {
      h = Math.round((h * maxSide) / w);
      w = maxSide;
    } else {
      w = Math.round((w * maxSide) / h);
      h = maxSide;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Error creando lienzo de imagen');
  ctx.drawImage(img, 0, 0, w, h);

  const mime = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const outUrl = canvas.toDataURL(mime, 0.86);
  const base64 = outUrl.split(',')[1] || '';
  return { contenido_base64: base64, content_type: mime };
}

/**
 * Sube la foto al bucket R2 de CapiBiker usando la Edge Function `subir-foto`
 * (las credenciales R2 viven exclusivamente en Supabase Edge Functions).
 */
export async function uploadProductPhotoToR2(codigo: string, file: File): Promise<string> {
  const sb = getCapiBikerClient();
  const cleanCode = codigo.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]{0,39}$/.test(cleanCode)) {
    throw new Error('Codigo invalido para subir foto (use solo letras, numeros, puntos o guiones)');
  }
  const { contenido_base64, content_type } = await compressImageToBase64(file);
  const { data, error } = await sb.functions.invoke('subir-foto', {
    body: { codigo: cleanCode, contenido_base64, content_type },
  });
  if (error) throw new Error(error.message || 'Error subiendo foto a R2');
  const parsed = data as { ok?: boolean; clave?: string; error?: string } | null;
  if (!parsed?.ok || !parsed.clave) {
    throw new Error(parsed?.error || 'Respuesta invalida de subir-foto');
  }
  await sb
    .from('products')
    .update({ imagen: parsed.clave, updated_at: new Date().toISOString() })
    .eq('codigo', cleanCode);

  return parsed.clave;
}

export async function saveClientToSupabase(party: ThirdParty): Promise<ThirdParty> {
  if (party.type !== 'Cliente') return party;
  const sb = getCapiBikerClient();
  const payload = {
    doc: party.rif.trim().toUpperCase(),
    name: party.name.trim(),
    phone: (party.phone || '').trim(),
    direccion: (party.address || '').trim(),
  };
  const { data, error } = await sb
    .from('clients')
    .upsert(payload, { onConflict: 'doc' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  const row = data as SbClientRow;
  return {
    ...party,
    id: `sb-c-${row.id}`,
    remoteId: row.id,
    rif: row.doc,
    name: row.name,
    phone: row.phone,
    address: row.direccion,
  };
}

export async function createSaleInSupabase(params: {
  clientRif: string;
  clientName: string;
  clientPhone?: string;
  clientAddress?: string;
  paymentMethod: string;
  subtotalUsd: number;
  discountUsd?: number;
  items: Array<{
    code: string;
    description: string;
    qty: number;
    unitPriceUsd: number;
    listPriceUsd?: number;
    wholesalePriceUsd?: number;
  }>;
}): Promise<{ factura: string }> {
  const sb = getCapiBikerClient();
  const { data, error } = await sb.rpc('crear_venta', {
    p_cedula: params.clientRif.trim(),
    p_nombre: params.clientName.trim(),
    p_telefono: (params.clientPhone || '').trim(),
    p_direccion: (params.clientAddress || '').trim(),
    p_metodo: params.paymentMethod,
    p_delivery: 0,
    p_subtotal: Number(params.subtotalUsd.toFixed(2)),
    p_descuento: Number((params.discountUsd || 0).toFixed(2)),
    p_items: params.items.map((it) => ({
      codigo: it.code,
      nombre: it.description,
      unidad: Math.max(1, Math.round(it.qty)),
      precio: Number(it.unitPriceUsd.toFixed(2)),
      lista_d: it.listPriceUsd ?? null,
      venta_m: it.wholesalePriceUsd ?? null,
      venta_d: Number(it.unitPriceUsd.toFixed(2)),
    })),
  });
  if (error) throw new Error(error.message);
  const res = data as { ok?: boolean; factura?: string };
  return { factura: res?.factura || '' };
}

export async function registerPurchaseInSupabase(params: {
  supplierName: string;
  invoiceNumber: string;
  date: string;
  paidImmediately: boolean;
  lines: PurchaseLine[];
}): Promise<void> {
  const sb = getCapiBikerClient();
  const prov = params.supplierName.trim().split(/\s+/)[0].toUpperCase();
  const nro = params.invoiceNumber.trim().toUpperCase();
  const isoDate = params.date ? new Date(`${params.date}T12:00:00`).toISOString() : new Date().toISOString();

  const { error } = await sb.rpc('registrar_compra', {
    p_proveedor: prov,
    p_nro: nro,
    p_fecha: isoDate,
    p_lineas: params.lines.map((l) => ({
      codigo: l.code.trim().toUpperCase(),
      nombre: l.description.trim().toUpperCase(),
      unidad: Math.max(1, Math.round(l.qty)),
      costo: Number(l.costUsd.toFixed(2)),
      lista_d: l.listPriceUsd ?? null,
      venta_m: l.wholesalePriceUsd ?? null,
      venta_d: l.retailPriceUsd ?? null,
    })),
  });
  if (error) throw new Error(error.message);

  if (params.paidImmediately) {
    const { error: payErr } = await sb.rpc('marcar_compra_pagada', {
      p_proveedor: prov,
      p_nro: nro,
      p_dia: params.date,
      p_pagado: true,
      p_metodo: 'efectivo',
    });
    if (payErr) throw new Error(payErr.message);
  }
}

export async function updateDraftPurchaseInSupabase(params: {
  remoteId: number;
  supplierName: string;
  invoiceNumber: string;
  date: string;
  lines: PurchaseLine[];
}): Promise<{ supplierToken: string; cleanInvoice: string }> {
  const sb = getCapiBikerClient();
  if (params.lines.length === 0) {
    throw new Error('La factura debe tener al menos un renglon');
  }

  const { data: header, error: headErr } = await sb
    .from('compras')
    .select('id, estado, pagado')
    .eq('id', params.remoteId)
    .single();
  if (headErr) throw new Error(headErr.message);
  if (header?.pagado || header?.estado === 'procesada') {
    throw new Error('Esta factura ya fue procesada y no se puede editar');
  }

  const prov = params.supplierName.trim().split(/\s+/)[0].toUpperCase();
  const rawInv = params.invoiceNumber.trim().toUpperCase();
  const cleanNro = rawInv.startsWith('S/N-') ? '' : rawInv;
  const vFactura = cleanNro ? `${prov} ${cleanNro}` : prov;
  const isoDate = params.date ? new Date(`${params.date}T12:00:00`).toISOString() : new Date().toISOString();
  const monto = Number(
    params.lines
      .reduce((sum, l) => sum + Math.max(1, Math.round(l.qty)) * Math.max(0, l.costUsd), 0)
      .toFixed(2)
  );

  // Reemplazar unicamente lineas en estado borrador asociadas a esta compra
  const { error: delErr } = await sb
    .from('compras_detalle')
    .delete()
    .eq('compra_id', params.remoteId)
    .eq('estado', 'borrador');
  if (delErr) throw new Error(delErr.message);

  const detailRows = params.lines.map((l) => ({
    compra_id: params.remoteId,
    fecha: isoDate,
    factura: vFactura,
    codigo: l.code.trim().toUpperCase(),
    nombre: l.description.trim().toUpperCase(),
    unidad: Math.max(1, Math.round(l.qty)),
    costo: Number(Math.max(0, l.costUsd).toFixed(2)),
    lista_d: l.listPriceUsd ?? null,
    venta_m: l.wholesalePriceUsd ?? null,
    venta_d: l.retailPriceUsd ?? null,
    estado: 'borrador',
    pagado: false,
    metodo_pago: '',
  }));

  const { error: insErr } = await sb.from('compras_detalle').insert(detailRows);
  if (insErr) throw new Error(insErr.message);

  const { error: updErr } = await sb
    .from('compras')
    .update({
      proveedor: prov,
      factura: cleanNro,
      fecha: isoDate,
      monto,
      estado: 'borrador',
      pagado: false,
      metodo_pago: '',
    })
    .eq('id', params.remoteId);
  if (updErr) throw new Error(updErr.message);

  return { supplierToken: prov, cleanInvoice: cleanNro };
}

export async function markPurchasePaidInSupabase(params: {
  supplierName: string;
  invoiceNumber: string;
  date: string;
  method: string;
}): Promise<void> {
  const sb = getCapiBikerClient();
  const cleanNro = params.invoiceNumber.startsWith('S/N-') ? '' : params.invoiceNumber.trim();
  const { error } = await sb.rpc('marcar_compra_pagada', {
    p_proveedor: params.supplierName.trim(),
    p_nro: cleanNro,
    p_dia: params.date,
    p_pagado: true,
    p_metodo: params.method.toLowerCase(),
  });
  if (error) throw new Error(error.message);
}

export async function updateWebOrderStatusInSupabase(orderId: string, status: string): Promise<void> {
  const sb = getCapiBikerClient();
  const { error } = await sb.from('orders').update({ status }).eq('id', orderId);
  if (error) throw new Error(error.message);
}
