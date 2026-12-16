/**
 * upiProvider.js — Direct UPI Intent, QR, Collect, and UTR validation
 */

const buildUpiUri = ({
  pa,
  pn,
  am,
  tr,
  tn = 'Dinasari Work Payment',
  appScheme = 'upi',
}) => {
  const safePa = encodeURIComponent(pa || 'dinasari@upi');
  const safePn = encodeURIComponent(pn || 'Dinasari');
  const safeAm = Number(am || 0).toFixed(2);
  const safeTn = encodeURIComponent(tn);
  const safeTr = encodeURIComponent(tr || `DIN${Date.now()}`);

  const query = `pa=${safePa}&pn=${safePn}&am=${safeAm}&cu=INR&tn=${safeTn}&tr=${safeTr}`;

  const schemeMap = {
    gpay: `tez://upi/pay?${query}`,
    phonepe: `phonepe://pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
    upi: `upi://pay?${query}`,
    upi_qr: `upi://pay?${query}`,
    upi_collect: `upi://pay?${query}`,
    upi_intent: `upi://pay?${query}`,
  };

  return {
    upiUri: schemeMap[appScheme] || `upi://pay?${query}`,
    genericUri: `upi://pay?${query}`,
    qrPayload: `upi://pay?${query}`,
  };
};

const isValidUtr = (utr) => {
  if (!utr || typeof utr !== 'string') return false;
  const trimmed = utr.trim();
  // Standard Indian UTR / UPI Ref is 12 digits (or 8-24 alphanumeric for sandbox/TXN refs)
  return /^[A-Za-z0-9_-]{8,32}$/.test(trimmed);
};

module.exports = {
  name: 'dinasari_upi',
  buildUpiUri,
  isValidUtr,
};
