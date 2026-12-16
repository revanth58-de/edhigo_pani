export const DEFAULT_BANKS = [
  { code: 'SBIN', name: 'State Bank of India', short: 'SBI', color: '#1D4ED8' },
  { code: 'HDFC', name: 'HDFC Bank', short: 'HDFC', color: '#1E3A8A' },
  { code: 'ICIC', name: 'ICICI Bank', short: 'ICICI', color: '#C2410C' },
  { code: 'UTIB', name: 'Axis Bank', short: 'Axis', color: '#9D174D' },
  { code: 'KKBK', name: 'Kotak Mahindra Bank', short: 'Kotak', color: '#DC2626' },
  { code: 'UBIN', name: 'Union Bank of India', short: 'Union', color: '#0369A1' },
  { code: 'PUNB', name: 'Punjab National Bank', short: 'PNB', color: '#991B1B' },
  { code: 'CNRB', name: 'Canara Bank', short: 'Canara', color: '#0284C7' },
];

export const validateLuhn = (rawDigits) => {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = parseInt(digits[i], 10);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
};

export const detectCardNetwork = (rawDigits) => {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RuPay';
  return 'Card';
};

export const formatCardNumber = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
};

export const formatExpiry = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
};

export const isValidExpiry = (expiryStr) => {
  const [mmStr, yyStr] = String(expiryStr || '').split('/');
  const mm = parseInt(mmStr, 10);
  const yy = parseInt(yyStr, 10);
  if (!mm || mm < 1 || mm > 12 || isNaN(yy) || (yyStr || '').length < 2) return false;
  const fullYear = yy < 100 ? 2000 + yy : yy;
  const now = new Date();
  return !(fullYear < now.getFullYear() || (fullYear === now.getFullYear() && mm < now.getMonth() + 1));
};

export const isValidUtr = (utr) => {
  if (!utr || typeof utr !== 'string') return false;
  return /^[A-Za-z0-9_-]{8,32}$/.test(utr.trim());
};
