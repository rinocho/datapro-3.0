import React from 'react';
import { AppDatabase, PrintJob } from '../types';
import { formatMoney } from '../utils/format';

interface PrintAreaProps {
  job: PrintJob | null;
  db: AppDatabase;
}

function BarcodeSvg({ code }: { code: string }) {
  const chars = code.split('');
  const bars: number[] = [];
  chars.forEach((ch, idx) => {
    const v = ch.charCodeAt(0) + idx * 7;
    bars.push((v % 3) + 1, ((v >> 1) % 2) + 1, ((v >> 2) % 3) + 1, 1);
  });

  let x = 2;
  const rects: React.ReactNode[] = [];
  bars.forEach((w, i) => {
    if (i % 2 === 0) {
      rects.push(<rect key={i} x={x} y={0} width={w} height={28} fill="#000000" />);
    }
    x += w;
  });

  return (
    <svg
      width="100%"
      height="28"
      viewBox={`0 0 ${Math.max(x + 2, 40)} 28`}
      preserveAspectRatio="none"
      className="mx-auto block"
    >
      {rects}
    </svg>
  );
}

export const PrintArea: React.FC<PrintAreaProps> = ({ job, db }) => {
  if (!job) return <div id="print-root" />;

  const { config } = db;
  const dual = config.features.dualCurrency;
  const useTax = config.features.taxIva;

  if (job.type === 'invoice' && job.invoice) {
    const inv = job.invoice;
    const tpl =
      db.invoiceTemplates.find((t) => t.id === inv.templateId) ?? db.invoiceTemplates[0];
    const isTicket = tpl.widthMm <= 90;

    return (
      <div id="print-root">
        <div
          style={{
            width: `${tpl.widthMm}mm`,
            fontSize: `${tpl.fontSizePx}px`,
            fontFamily: 'Consolas, "Courier New", monospace',
            lineHeight: 1.25,
            margin: isTicket ? '0' : '0 auto',
            padding: '2mm',
            backgroundColor: '#ffffff',
            color: '#000000',
          }}
        >
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '4px' }}>
            <div style={{ fontWeight: 'bold', fontSize: `${tpl.fontSizePx + 2}px` }}>
              {tpl.headerTitle || config.companyName}
            </div>
            <div>RIF: {tpl.rif || config.rif}</div>
            <div>{tpl.address || config.address}</div>
            <div>TELF: {tpl.phone || config.phone}</div>
          </div>

          <div style={{ borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '4px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}>
              <span>DOC: #{inv.number}</span>
              <span>{inv.condition.toUpperCase()}</span>
            </div>
            <div>FECHA: {inv.date} {inv.time}</div>
            <div>CAJA: {inv.registerName} | CAJERO: {inv.cashierName}</div>
            <div>CLIENTE: {inv.clientName}</div>
            <div>RIF/CI: {inv.clientRif}</div>
            <div>PAGO: {inv.paymentMethod}</div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: `${tpl.fontSizePx}px` }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #000' }}>
                <th style={{ textAlign: 'left', padding: '2px 0' }}>CANT</th>
                <th style={{ textAlign: 'left', padding: '2px 0' }}>DESCRIPCION</th>
                <th style={{ textAlign: 'right', padding: '2px 0' }}>TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((line, idx) => (
                <tr key={idx} style={{ borderBottom: '1px dotted #999' }}>
                  <td style={{ verticalAlign: 'top', padding: '2px 4px 2px 0' }}>
                    {line.qty} {line.unit}
                  </td>
                  <td style={{ verticalAlign: 'top', padding: '2px 4px 2px 0' }}>
                    {tpl.showCode && <span>[{line.code}] </span>}
                    {tpl.showReference && line.reference && <span>({line.reference}) </span>}
                    {line.description}
                    <div style={{ fontSize: `${Math.max(tpl.fontSizePx - 2, 9)}px` }}>
                      P.U: {tpl.showUsd ? `${config.primaryCurrencySymbol}${formatMoney(line.unitPriceUsd)}` : ''}
                      {tpl.showUsd && tpl.showBs && dual ? ' / ' : ''}
                      {tpl.showBs && dual ? `${config.secondaryCurrencySymbol}${formatMoney(line.unitPriceUsd * inv.exchangeRate)}` : ''}
                      {line.discountPct > 0 ? ` (-${line.discountPct}%)` : ''}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', verticalAlign: 'top', padding: '2px 0' }}>
                    {tpl.showUsd && <div>{config.primaryCurrencySymbol}{formatMoney(line.subtotalUsd)}</div>}
                    {tpl.showBs && dual && (
                      <div>{config.secondaryCurrencySymbol}{formatMoney(line.subtotalUsd * inv.exchangeRate)}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ borderTop: '1px dashed #000', marginTop: '4px', paddingTop: '4px' }}>
            {useTax && tpl.showIva && (
              <>
                {inv.exemptUsd > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>EXENTO:</span>
                    <span>{config.primaryCurrencySymbol}{formatMoney(inv.exemptUsd)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>BASE IMPONIBLE:</span>
                  <span>{config.primaryCurrencySymbol}{formatMoney(inv.taxableBaseUsd)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>IVA ({inv.ivaRate}%):</span>
                  <span>{config.primaryCurrencySymbol}{formatMoney(inv.ivaUsd)}</span>
                </div>
              </>
            )}

            {tpl.showUsd && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: `${tpl.fontSizePx + 2}px`, marginTop: '2px' }}>
                <span>TOTAL {config.primaryCurrencySymbol}:</span>
                <span>{config.primaryCurrencySymbol}{formatMoney(inv.totalUsd)}</span>
              </div>
            )}

            {tpl.showBs && dual && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: `${tpl.fontSizePx + 1}px` }}>
                <span>TOTAL {config.secondaryCurrencySymbol}:</span>
                <span>{config.secondaryCurrencySymbol} {formatMoney(inv.totalBs)}</span>
              </div>
            )}

            {dual && (
              <div style={{ fontSize: `${Math.max(tpl.fontSizePx - 2, 9)}px`, marginTop: '2px' }}>
                TASA REF: {formatMoney(inv.exchangeRate)} {config.secondaryCurrencySymbol}/{config.primaryCurrencySymbol}
              </div>
            )}
          </div>

          <div style={{ textAlign: 'center', borderTop: '1px dashed #000', marginTop: '6px', paddingTop: '4px', fontSize: `${Math.max(tpl.fontSizePx - 1, 9)}px` }}>
            {tpl.footerText}
          </div>
        </div>
      </div>
    );
  }

  if (job.type === 'labels' && job.labelItems && job.labelTemplate) {
    const tpl = job.labelTemplate;
    const expanded: Array<{ product: (typeof job.labelItems)[0]['product']; key: string }> = [];
    job.labelItems.forEach((item, idx) => {
      for (let c = 0; c < item.copies; c++) {
        expanded.push({ product: item.product, key: `${idx}-${c}` });
      }
    });

    return (
      <div id="print-root">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3mm', padding: '2mm' }}>
          {expanded.map(({ product, key }) => (
            <div
              key={key}
              style={{
                width: `${tpl.widthMm}mm`,
                height: `${tpl.heightMm}mm`,
                border: '1px solid #000',
                padding: '2mm',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                fontSize: `${tpl.fontSizePx}px`,
                fontFamily: 'Consolas, "Courier New", monospace',
                overflow: 'hidden',
                pageBreakInside: 'avoid',
              }}
            >
              <div>
                {tpl.showDescription && (
                  <div style={{ fontWeight: 'bold', lineHeight: 1.1, maxHeight: '2.2em', overflow: 'hidden' }}>
                    {product.description}
                  </div>
                )}
                <div style={{ fontSize: `${Math.max(tpl.fontSizePx - 2, 8)}px`, marginTop: '1px' }}>
                  {tpl.showCode && <span>COD: {product.code} </span>}
                  {tpl.showReference && product.reference && <span>REF: {product.reference}</span>}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontWeight: 'bold' }}>
                {tpl.showPriceUsd && (
                  <span style={{ fontSize: `${tpl.fontSizePx + 3}px` }}>
                    {config.primaryCurrencySymbol}{formatMoney(product.priceUsd)}
                  </span>
                )}
                {tpl.showPriceBs && dual && (
                  <span style={{ fontSize: `${tpl.fontSizePx}px` }}>
                    {config.secondaryCurrencySymbol}{formatMoney(product.priceUsd * config.exchangeRate)}
                  </span>
                )}
              </div>

              {tpl.showBarcode && (
                <div>
                  <BarcodeSvg code={product.code} />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (job.type === 'sales_book') {
    const from = job.dateFrom ?? '0000-00-00';
    const to = job.dateTo ?? '9999-12-31';
    const list = db.invoices.filter((i) => i.date >= from && i.date <= to);
    const totalUsd = list.reduce((s, i) => s + i.totalUsd, 0);
    const totalBs = list.reduce((s, i) => s + i.totalBs, 0);
    const totalIva = list.reduce((s, i) => s + i.ivaUsd, 0);

    return (
      <div id="print-root">
        <div style={{ fontFamily: 'Consolas, "Courier New", monospace', fontSize: '11px', padding: '5mm' }}>
          <h2 style={{ margin: 0 }}>{config.companyName} - LIBRO DE VENTAS</h2>
          <p style={{ margin: '2px 0 8px 0' }}>RIF: {config.rif} | PERIODO: {from} AL {to}</p>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #000' }}>
                <th style={{ textAlign: 'left', padding: '3px', borderRight: '1px solid #000' }}>FECHA</th>
                <th style={{ textAlign: 'left', padding: '3px', borderRight: '1px solid #000' }}>NRO DOC</th>
                <th style={{ textAlign: 'left', padding: '3px', borderRight: '1px solid #000' }}>RIF / CLIENTE</th>
                {useTax && <th style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>BASE</th>}
                {useTax && <th style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>IVA</th>}
                <th style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>TOTAL {config.primaryCurrencySymbol}</th>
                {dual && <th style={{ textAlign: 'right', padding: '3px' }}>TOTAL {config.secondaryCurrencySymbol}</th>}
              </tr>
            </thead>
            <tbody>
              {list.map((inv) => (
                <tr key={inv.id} style={{ borderBottom: '1px solid #ccc' }}>
                  <td style={{ padding: '3px', borderRight: '1px solid #000' }}>{inv.date}</td>
                  <td style={{ padding: '3px', borderRight: '1px solid #000' }}>{inv.number}</td>
                  <td style={{ padding: '3px', borderRight: '1px solid #000' }}>{inv.clientRif} - {inv.clientName}</td>
                  {useTax && <td style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>{formatMoney(inv.taxableBaseUsd)}</td>}
                  {useTax && <td style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>{formatMoney(inv.ivaUsd)}</td>}
                  <td style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>{formatMoney(inv.totalUsd)}</td>
                  {dual && <td style={{ textAlign: 'right', padding: '3px' }}>{formatMoney(inv.totalBs)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: '8px', fontWeight: 'bold', textAlign: 'right' }}>
            TOTAL FACTURAS: {list.length} | {useTax ? `IVA: ${config.primaryCurrencySymbol}${formatMoney(totalIva)} | ` : ''}TOTAL: {config.primaryCurrencySymbol}{formatMoney(totalUsd)}
            {dual ? ` (${config.secondaryCurrencySymbol} ${formatMoney(totalBs)})` : ''}
          </div>
        </div>
      </div>
    );
  }

  if (job.type === 'purchases_book') {
    const from = job.dateFrom ?? '0000-00-00';
    const to = job.dateTo ?? '9999-12-31';
    const list = db.purchases.filter((p) => p.date >= from && p.date <= to);
    const totalUsd = list.reduce((s, p) => s + p.totalUsd, 0);

    return (
      <div id="print-root">
        <div style={{ fontFamily: 'Consolas, "Courier New", monospace', fontSize: '11px', padding: '5mm' }}>
          <h2 style={{ margin: 0 }}>{config.companyName} - LIBRO DE COMPRAS</h2>
          <p style={{ margin: '2px 0 8px 0' }}>RIF: {config.rif} | PERIODO: {from} AL {to}</p>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #000' }}>
                <th style={{ textAlign: 'left', padding: '3px', borderRight: '1px solid #000' }}>FECHA</th>
                <th style={{ textAlign: 'left', padding: '3px', borderRight: '1px solid #000' }}>FACTURA PROV.</th>
                <th style={{ textAlign: 'left', padding: '3px', borderRight: '1px solid #000' }}>PROVEEDOR</th>
                {useTax && <th style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>BASE</th>}
                {useTax && <th style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>IVA</th>}
                <th style={{ textAlign: 'right', padding: '3px' }}>TOTAL {config.primaryCurrencySymbol}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((pur) => (
                <tr key={pur.id} style={{ borderBottom: '1px solid #ccc' }}>
                  <td style={{ padding: '3px', borderRight: '1px solid #000' }}>{pur.date}</td>
                  <td style={{ padding: '3px', borderRight: '1px solid #000' }}>{pur.supplierInvoice}</td>
                  <td style={{ padding: '3px', borderRight: '1px solid #000' }}>{pur.supplierRif} - {pur.supplierName}</td>
                  {useTax && <td style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>{formatMoney(pur.baseUsd)}</td>}
                  {useTax && <td style={{ textAlign: 'right', padding: '3px', borderRight: '1px solid #000' }}>{formatMoney(pur.ivaUsd)}</td>}
                  <td style={{ textAlign: 'right', padding: '3px' }}>{formatMoney(pur.totalUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: '8px', fontWeight: 'bold', textAlign: 'right' }}>
            TOTAL COMPRAS: {config.primaryCurrencySymbol}{formatMoney(totalUsd)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="print-root">
      <div style={{ fontFamily: 'Consolas, "Courier New", monospace', fontSize: '12px', padding: '6mm' }}>
        <h2>{config.companyName} - RESUMEN FINANCIERO</h2>
        <p>RIF: {config.rif} | FECHA EMISION: {new Date().toISOString().slice(0, 10)}</p>
        <hr />
        <p>TOTAL VENTAS: {config.primaryCurrencySymbol}{formatMoney(db.invoices.reduce((s, i) => s + i.totalUsd, 0))}</p>
        <p>TOTAL COMPRAS: {config.primaryCurrencySymbol}{formatMoney(db.purchases.reduce((s, p) => s + p.totalUsd, 0))}</p>
        <p>TOTAL GASTOS: {config.primaryCurrencySymbol}{formatMoney(db.expenses.reduce((s, e) => s + e.amountUsd, 0))}</p>
        <p>CUENTAS POR COBRAR PENDIENTES: {config.primaryCurrencySymbol}{formatMoney(db.cxc.reduce((s, c) => s + c.balanceUsd, 0))}</p>
        <p>CUENTAS POR PAGAR PENDIENTES: {config.primaryCurrencySymbol}{formatMoney(db.cxp.reduce((s, p) => s + p.balanceUsd, 0))}</p>
      </div>
    </div>
  );
};
