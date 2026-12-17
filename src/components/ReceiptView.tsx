import type { StoreSettings, Transaction } from '../types';
import { formatDateTime, formatRupiah } from '../utils/format';

interface ReceiptViewProps {
  transaction: Transaction;
  settings: StoreSettings;
}

export function buildWhatsAppReceiptText(
  trx: Transaction,
  settings: StoreSettings
): string {
  const lines: string[] = [
    `*${settings.storeName}*`,
    settings.address,
    `Telp/WA: ${settings.phone}`,
    '--------------------------------',
    `No. Nota: ${trx.invoiceNo}`,
    `Tanggal : ${formatDateTime(trx.createdAt)}`,
    `Kasir   : ${trx.cashierName}`,
    `Pembeli : ${trx.customerName}`,
    '--------------------------------',
  ];

  for (const item of trx.items) {
    const netUnit = Math.max(0, item.unitPrice - item.discountPerUnit);
    lines.push(`${item.name} (Uk. ${item.size}${item.color ? `, ${item.color}` : ''})`);
    lines.push(`  ${item.qty} x ${formatRupiah(netUnit)} = ${formatRupiah(item.subtotal)}`);
  }

  lines.push('--------------------------------');
  lines.push(`Subtotal : ${formatRupiah(trx.subtotal)}`);
  if (trx.orderDiscount > 0) {
    lines.push(`Diskon   : -${formatRupiah(trx.orderDiscount)}`);
  }
  lines.push(`*TOTAL   : ${formatRupiah(trx.total)}*`);
  lines.push(`Bayar (${trx.paymentMethod}): ${formatRupiah(trx.paidAmount)}`);
  if (trx.changeAmount > 0) {
    lines.push(`Kembali  : ${formatRupiah(trx.changeAmount)}`);
  }
  lines.push('--------------------------------');
  lines.push(settings.receiptFooter);
  return lines.join('\n');
}

export function ReceiptView({ transaction, settings }: ReceiptViewProps) {
  return (
    <div className="receipt-paper">
      <div className="receipt-center">
        <div style={{ fontWeight: 800, fontSize: '1.05em' }}>
          {settings.storeName}
        </div>
        {settings.tagline ? (
          <div style={{ fontSize: '0.85em' }}>{settings.tagline}</div>
        ) : null}
        <div style={{ fontSize: '0.85em' }}>{settings.address}</div>
        <div style={{ fontSize: '0.85em' }}>Telp/WA: {settings.phone}</div>
      </div>

      <hr className="receipt-divider" />

      <div className="receipt-row">
        <span>No. Nota</span>
        <strong>{transaction.invoiceNo}</strong>
      </div>
      <div className="receipt-row">
        <span>Tanggal</span>
        <span>{formatDateTime(transaction.createdAt)}</span>
      </div>
      <div className="receipt-row">
        <span>Kasir</span>
        <span>{transaction.cashierName}</span>
      </div>
      <div className="receipt-row">
        <span>Pembeli</span>
        <span>{transaction.customerName}</span>
      </div>
      {transaction.status !== 'Selesai' ? (
        <div className="receipt-row">
          <span>Status</span>
          <strong>{transaction.status}</strong>
        </div>
      ) : null}

      <hr className="receipt-divider" />

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        {transaction.items.map((item, idx) => {
          const netUnit = Math.max(0, item.unitPrice - item.discountPerUnit);
          return (
            <div key={`${item.productId}-${item.size}-${idx}`}>
              <div style={{ fontWeight: 700 }}>
                {item.name} (Uk. {item.size})
              </div>
              <div className="receipt-row">
                <span>
                  {item.qty} x {formatRupiah(netUnit)}
                  {item.discountPerUnit > 0
                    ? ` (diskon ${formatRupiah(item.discountPerUnit)})`
                    : ''}
                </span>
                <span className="tabular-nums">{formatRupiah(item.subtotal)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <hr className="receipt-divider" />

      <div className="receipt-row">
        <span>Subtotal</span>
        <span className="tabular-nums">{formatRupiah(transaction.subtotal)}</span>
      </div>
      {transaction.orderDiscount > 0 ? (
        <div className="receipt-row">
          <span>Diskon Nota</span>
          <span className="tabular-nums">-{formatRupiah(transaction.orderDiscount)}</span>
        </div>
      ) : null}
      <div className="receipt-row" style={{ fontWeight: 800, fontSize: '1.08em', marginTop: '0.2rem' }}>
        <span>TOTAL</span>
        <span className="tabular-nums">{formatRupiah(transaction.total)}</span>
      </div>
      <div className="receipt-row">
        <span>Bayar ({transaction.paymentMethod})</span>
        <span className="tabular-nums">{formatRupiah(transaction.paidAmount)}</span>
      </div>
      {transaction.changeAmount > 0 ? (
        <div className="receipt-row">
          <span>Kembalian</span>
          <span className="tabular-nums">{formatRupiah(transaction.changeAmount)}</span>
        </div>
      ) : null}

      {transaction.note ? (
        <>
          <hr className="receipt-divider" />
          <div style={{ fontSize: '0.85em' }}>Catatan: {transaction.note}</div>
        </>
      ) : null}

      <hr className="receipt-divider" />
      <div className="receipt-center" style={{ fontSize: '0.84em' }}>
        {settings.receiptFooter}
      </div>
    </div>
  );
}
