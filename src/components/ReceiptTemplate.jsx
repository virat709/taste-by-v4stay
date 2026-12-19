import { escapeHtml, normalizeImageUrl } from '../lib/utils';

export const printKitchenTicket = (order) => {
  if (!order) return false;
  const printWindow = window.open('', '_blank', 'width=380,height=500');
  if (!printWindow || printWindow.closed) return false;

  const orderId = escapeHtml((order.id || '').slice(-6).toUpperCase());
  const time = escapeHtml(
    order.createdAt?.toDate?.()?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) ||
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const targetLabel = order.source === 'hotel'
    ? `Room ${escapeHtml(order.roomNumber || '—')}`
    : `Table ${escapeHtml(order.tableNumber || '—')}`;

  const itemsHtml = (order.items || []).map(item => {
    const qty = Number(item.qty) || 0;
    const mods = item.modifiers?.length > 0
      ? `<div class="modifiers">&rarr; ${escapeHtml(item.modifiers.map(m => m.optionName).join(', '))}</div>`
      : '';
    return `
      <div class="item">
        <div class="qty">${qty}&times;</div>
        <div>
          <div class="item-name">${escapeHtml(item.name)}</div>
          ${mods}
        </div>
      </div>
    `;
  }).join('');

  const instructionsHtml = order.instructions
    ? `
      <div class="instructions">
        <div class="label">Special Instructions</div>
        ${escapeHtml(order.instructions)}
      </div>
    `
    : '';

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <title>Kitchen Ticket - ${orderId}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: 'Noto Sans', 'Segoe UI', Arial, sans-serif;
            font-size: 16px;
            padding: 16px;
            color: #000;
            background: #fff;
          }
          .header {
            text-align: center;
            border-bottom: 3px solid #000;
            padding-bottom: 12px;
            margin-bottom: 12px;
          }
          .kitchen-label {
            font-size: 13px;
            font-weight: bold;
            letter-spacing: 3px;
            text-transform: uppercase;
            color: #555;
          }
          .table-num {
            font-size: 40px;
            font-weight: 900;
            line-height: 1.1;
            margin: 4px 0;
          }
          .meta {
            font-size: 13px;
            color: #444;
            margin-top: 2px;
          }
          .items { margin: 12px 0; }
          .item {
            display: flex;
            gap: 10px;
            padding: 8px 0;
            border-bottom: 1px dashed #ccc;
            align-items: flex-start;
          }
          .item:last-child { border-bottom: none; }
          .qty {
            font-size: 22px;
            font-weight: 900;
            min-width: 38px;
            color: #000;
          }
          .item-name {
            font-size: 18px;
            font-weight: 700;
            line-height: 1.3;
          }
          .modifiers {
            font-size: 13px;
            color: #555;
            margin-top: 3px;
          }
          .instructions {
            margin-top: 12px;
            padding: 10px;
            border: 2px solid #000;
            border-radius: 4px;
            font-size: 14px;
            font-weight: 600;
            white-space: pre-wrap;
          }
          .instructions .label {
            font-size: 12px;
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-bottom: 4px;
            color: #555;
          }
          .footer {
            text-align: center;
            margin-top: 16px;
            font-size: 11px;
            color: #888;
            border-top: 1px dashed #ccc;
            padding-top: 10px;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="kitchen-label">Kitchen Ticket</div>
          <div class="table-num">${targetLabel}</div>
          <div class="meta">Order #${orderId} &nbsp;|&nbsp; ${time}</div>
        </div>
        <div class="items">${itemsHtml}</div>
        ${instructionsHtml}
        <div class="footer">Printed at ${escapeHtml(new Date().toLocaleTimeString())}</div>
      </body>
    </html>
  `;

  try {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
  } catch (e) {
    console.error('Kitchen print failed:', e);
    return false;
  }

  setTimeout(() => {
    try {
      printWindow.print();
      printWindow.close();
    } catch { /* window already closed */ }
  }, 400);

  return true;
};

export const printReceipt = (order, restaurant) => {
  if (!order) return false;
  const safeRestaurant = restaurant || {};
  const currency = escapeHtml(safeRestaurant.currency || '₹');
  const taxRate = Number(safeRestaurant.taxRate) || 0;
  const taxAmount = Number(order.taxAmount) || 0;
  const total = Number(order.total) || 0;
  const subtotal = order.subtotal != null ? (Number(order.subtotal) || 0) : Math.max(0, total - taxAmount);
  const time = escapeHtml(order.createdAt?.toDate?.()?.toLocaleString() || new Date().toLocaleString());
  const logoUrl = normalizeImageUrl(safeRestaurant.logo);

  const printWindow = window.open('', '_blank', 'width=400,height=600');
  if (!printWindow || printWindow.closed) return false;

  const orderId = escapeHtml((order.id || '').slice(-6).toUpperCase());
  const targetLabel = order.source === 'hotel'
    ? `Room: ${escapeHtml(order.roomNumber || '—')}`
    : `Table: ${escapeHtml(order.tableNumber || '—')}`;

  const itemsHtml = (order.items || []).map(item => {
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    const mods = item.modifiers?.length > 0
      ? ` (${escapeHtml(item.modifiers.map(m => m.optionName).join(', '))})`
      : '';
    return `
      <tr>
        <td>${qty}&times;</td>
        <td>${escapeHtml(item.name)}${mods}</td>
        <td class="right">${currency}${(price * qty).toFixed(2)}</td>
      </tr>
    `;
  }).join('');

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <title>Receipt - ${orderId}</title>
        <style>
          body {
            font-family: 'Noto Sans', 'Segoe UI', Arial, sans-serif;
            font-size: 14px;
            margin: 0;
            padding: 20px;
            color: #000;
            background: #fff;
          }
          .header { text-align: center; margin-bottom: 20px; }
          .header img { max-width: 100px; max-height: 100px; margin-bottom: 10px; object-fit: contain; }
          .header h1 { font-size: 18px; margin: 0 0 5px 0; }
          .header p { margin: 2px 0; font-size: 12px; }
          .divider { border-top: 1px dashed #000; margin: 15px 0; }
          .details { margin-bottom: 15px; font-size: 12px; line-height: 1.5; }
          table { width: 100%; border-collapse: collapse; }
          th, td { text-align: left; padding: 5px 0; }
          th { border-bottom: 1px dashed #000; }
          td.right, th.right { text-align: right; }
          .totals { margin-top: 15px; }
          .totals div { display: flex; justify-content: space-between; margin-bottom: 5px; }
          .totals .grand-total {
            font-weight: bold;
            font-size: 16px;
            border-top: 1px dashed #000;
            padding-top: 6px;
            margin-top: 6px;
          }
          .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #555; }
        </style>
      </head>
      <body>
        <div class="header">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" />` : ''}
          <h1>${escapeHtml(safeRestaurant.name || 'Restaurant')}</h1>
          ${safeRestaurant.phone ? `<p>Phone: ${escapeHtml(safeRestaurant.phone)}</p>` : ''}
          <p>${targetLabel}</p>
        </div>

        <div class="details">
          <div>Order ID: ${orderId}</div>
          <div>Date: ${time}</div>
          <div>Payment: ${escapeHtml(order.paymentMethod || 'Cash/Card')}</div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Qty</th>
              <th>Item</th>
              <th class="right">Amount</th>
            </tr>
          </thead>
          <tbody>${itemsHtml}</tbody>
        </table>

        <div class="divider"></div>

        <div class="totals">
          <div>
            <span>Subtotal</span>
            <span>${currency}${subtotal.toFixed(2)}</span>
          </div>
          ${taxAmount > 0 || taxRate > 0 ? `
          <div>
            <span>Tax${taxRate > 0 ? ` (${taxRate}%)` : ''}</span>
            <span>${currency}${taxAmount.toFixed(2)}</span>
          </div>
          ` : ''}
          <div class="grand-total">
            <span>Total</span>
            <span>${currency}${total.toFixed(2)}</span>
          </div>
        </div>

        ${order.instructions ? `
        <div style="margin-top: 10px; padding: 8px; background: #fff5f5; border: 1px solid #fecaca; border-radius: 4px; font-size: 12px; white-space: pre-wrap;">
          <strong>Instructions:</strong> ${escapeHtml(order.instructions)}
        </div>
        ` : ''}

        <div class="divider"></div>

        <div class="footer">
          <p>Thank you for dining with us!</p>
          <p>Powered by QResto</p>
        </div>
      </body>
    </html>
  `;

  try {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
  } catch (e) {
    console.error('Print failed:', e);
    return false;
  }

  setTimeout(() => {
    try {
      printWindow.print();
      printWindow.close();
    } catch { /* window already closed */ }
  }, 500);

  return true;
};
