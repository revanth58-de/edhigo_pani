/**
 * sandboxProvider.js — In-app Card & NetBanking simulator (zero external PG UI)
 * Allows full Luhn + 3DS OTP checkout UX testing without live PG keys.
 */
const crypto = require('crypto');

const SUPPORTED_BANKS = [
  { code: 'SBIN', name: 'State Bank of India', short: 'SBI', color: '#1D4ED8' },
  { code: 'HDFC', name: 'HDFC Bank', short: 'HDFC', color: '#1E3A8A' },
  { code: 'ICIC', name: 'ICICI Bank', short: 'ICICI', color: '#C2410C' },
  { code: 'UTIB', name: 'Axis Bank', short: 'Axis', color: '#9D174D' },
  { code: 'KKBK', name: 'Kotak Mahindra Bank', short: 'Kotak', color: '#DC2626' },
  { code: 'UBIN', name: 'Union Bank of India', short: 'Union', color: '#0369A1' },
  { code: 'PUNB', name: 'Punjab National Bank', short: 'PNB', color: '#991B1B' },
  { code: 'CNRB', name: 'Canara Bank', short: 'Canara', color: '#0284C7' },
];

const validateLuhn = (rawDigits) => {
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

const detectCardNetwork = (rawDigits) => {
  const digits = String(rawDigits || '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RuPay';
  return 'Card';
};

const initiateCardChallenge = ({ cardNumber, expiry, cardHolder, orderCode }) => {
  const digits = String(cardNumber || '').replace(/\D/g, '');
  if (!validateLuhn(digits)) {
    throw new Error('Invalid card number. Please check the digits and try again.');
  }
  const [mmStr, yyStr] = String(expiry || '').split('/');
  const mm = parseInt(mmStr, 10);
  const yy = parseInt(yyStr, 10);
  if (!mm || mm < 1 || mm > 12 || isNaN(yy)) {
    throw new Error('Invalid card expiry date (expected MM/YY).');
  }
  const fullYear = yy < 100 ? 2000 + yy : yy;
  const now = new Date();
  if (fullYear < now.getFullYear() || (fullYear === now.getFullYear() && mm < now.getMonth() + 1)) {
    throw new Error('This card has expired.');
  }

  return {
    provider: 'sandbox',
    challengeType: 'in_app_otp',
    challengeId: `CHG_${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
    network: detectCardNetwork(digits),
    last4: digits.slice(-4),
    cardHolder: (cardHolder || 'Cardholder').trim(),
    orderCode,
    hint: 'Enter bank OTP 1234 to authorize (0000 to test decline).',
  };
};

const initiateNetBankingChallenge = ({ bankCode, orderCode }) => {
  const bank = SUPPORTED_BANKS.find((b) => b.code === bankCode);
  if (!bank) {
    throw new Error('Unsupported bank selected.');
  }
  return {
    provider: 'sandbox',
    challengeType: 'in_app_otp',
    challengeId: `NB_${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
    bankCode: bank.code,
    bankName: bank.name,
    orderCode,
    hint: `Enter ${bank.short} NetBanking OTP 1234 to authorize (0000 to test decline).`,
  };
};

const verifySandboxOtp = (otp) => {
  const code = String(otp || '').trim();
  if (!code || code === '0000') {
    return { valid: false, reason: 'Transaction declined by issuing bank (test decline).' };
  }
  if (code !== '1234') {
    return { valid: false, reason: 'Incorrect bank OTP. Use 1234 in Dinasari sandbox mode.' };
  }
  return { valid: true, providerPaymentId: `DIN_SBX_${Date.now()}` };
};

module.exports = {
  name: 'sandbox',
  SUPPORTED_BANKS,
  validateLuhn,
  detectCardNetwork,
  initiateCardChallenge,
  initiateNetBankingChallenge,
  verifySandboxOtp,
};
