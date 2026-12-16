/**
 * Unit Tests for Custom Dinasari Pay Mobile Checkout (Zero Razorpay UI)
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, fireEvent } from '@testing-library/react-native';

import {
  validateLuhn,
  detectCardNetwork,
  formatCardNumber,
  formatExpiry,
  isValidExpiry,
  isValidUtr,
} from '../src/utils/cardValidator';

jest.mock('../src/services/api/paymentService', () => ({
  paymentService: {
    getSupportedBanks: jest.fn(() => Promise.resolve({ success: true, banks: [] })),
    createDinasariOrder: jest.fn(() =>
      Promise.resolve({
        success: true,
        data: {
          order: { id: 'ord-1', orderCode: 'DIN_ORD_1234', amount: 510 },
          serverSignature: 'sig-123',
        },
      })
    ),
    initiateDinasariOrder: jest.fn(() =>
      Promise.resolve({
        success: true,
        data: { challenge: { network: 'Visa', last4: '1111', hint: 'Enter OTP 1234' } },
      })
    ),
    verifyDinasariOrder: jest.fn(() => Promise.resolve({ success: true, data: { payment: { transactionId: 'DIN_TXN_1' } } })),
    makePayment: jest.fn(() => Promise.resolve({ success: true })),
  },
}));

describe('Dinasari Pay Custom In-App Checkout', () => {
  test('1. cardValidator validates Luhn, network detection, expiry, formatting, and UTR', () => {
    expect(validateLuhn('4111111111111111')).toBe(true);
    expect(validateLuhn('4111111111111112')).toBe(false);
    expect(detectCardNetwork('4111111111111111')).toBe('Visa');
    expect(detectCardNetwork('5500000000000004')).toBe('Mastercard');
    expect(detectCardNetwork('6070940000000001')).toBe('RuPay');
    expect(formatCardNumber('4111222233334444')).toBe('4111 2222 3333 4444');
    expect(formatExpiry('1229')).toBe('12/29');
    expect(isValidExpiry('12/29')).toBe(true);
    expect(isValidExpiry('01/20')).toBe(false);
    expect(isValidUtr('432198765432')).toBe(true);
    expect(isValidUtr('123')).toBe(false);
  });

  test('2. PaymentScreen contains zero Razorpay WebView / checkout.js branding', () => {
    const src = fs.readFileSync(
      path.join(__dirname, '../src/screens/farmer/PaymentScreen.js'),
      'utf8'
    );
    expect(src).not.toContain('checkout.razorpay.com');
    expect(src).not.toContain('react-native-webview');
    expect(src).not.toContain('new Razorpay');
  });

  test('3. PaymentScreen shows ₹10/worker commission, ₹5/worker group leader share, and only Pay Cash & Pay with UPI', () => {
    const PaymentScreen = require('../src/screens/farmer/PaymentScreen').default;
    const route = {
      params: {
        job: { id: 'job-1', payPerDay: 500, workersNeeded: 3, durationDays: 2, workType: 'Harvesting', workerType: 'group', farmerId: 'f-1' },
        workers: [{ id: 'w1', name: 'Assigned Workers' }],
      },
    };
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };
    const { getByText, getByPlaceholderText, queryByText, getAllByText } = render(
      <PaymentScreen navigation={navigation} route={route} />
    );

    // 3 workers * 500/day * 2 days = 3000 wages + 30 commission (10/worker) = 3030 total
    // Group leader receives 15 (5/worker) from commission -> 3015 worker + leader payout
    expect(getByText('Commission (₹10 × 3 workers)')).toBeTruthy();
    expect(getByText('₹30')).toBeTruthy();
    expect(getByText('↳ Group Leader Share (₹5 × 3)')).toBeTruthy();
    expect(getByText('₹3015')).toBeTruthy();
    expect(getAllByText('₹3030').length).toBeGreaterThan(0);

    // Move to method step
    fireEvent.press(getByText('PROCEED TO PAY ₹3030'));
    expect(getByText('Pay Cash')).toBeTruthy();
    expect(getByText('Pay with UPI')).toBeTruthy();
    expect(queryByText('Debit/Credit Card')).toBeNull();
    expect(queryByText('Net Banking')).toBeNull();
    expect(getByText('Direct Cash Payment')).toBeTruthy();

    // Switch to UPI
    fireEvent.press(getByText('Pay with UPI'));
    expect(getByText('SCAN OR OPEN UPI APP')).toBeTruthy();
    expect(getByPlaceholderText(/432198765432/i)).toBeTruthy();
  });

  test('4. PaymentScreen shows exact booking.totalAmount for machinery and ₹10/worker without leader share for individual jobs', () => {
    const PaymentScreen = require('../src/screens/farmer/PaymentScreen').default;
    const navigation = { navigate: jest.fn(), goBack: jest.fn() };

    const machineryRoute = {
      params: {
        isMachinery: true,
        booking: {
          id: 'bkg-1',
          totalAmount: 4800,
          slot: 'Morning',
          machinery: { name: 'John Deere Tractor', ownerId: 'o-1', owner: { name: 'Raju', phone: '9876543210' } },
        },
      },
    };
    const { getAllByText } = render(
      <PaymentScreen navigation={navigation} route={machineryRoute} />
    );
    expect(getAllByText('₹4800').length).toBeGreaterThan(0);

    const individualRoute = {
      params: {
        job: { id: 'job-2', payPerDay: 500, workersNeeded: 1, durationDays: 1, workType: 'Sowing', workerType: 'individual', farmerId: 'f-1' },
        worker: { id: 'w-2', name: 'Suresh', phone: '9000000002' },
      },
    };
    const indView = render(
      <PaymentScreen navigation={navigation} route={individualRoute} />
    );
    expect(indView.getByText('Commission (₹10 × 1 worker)')).toBeTruthy();
    expect(indView.getByText('₹10')).toBeTruthy();
    expect(indView.queryByText(/Group Leader Share/)).toBeNull();
    expect(indView.getAllByText('₹510').length).toBeGreaterThan(0);
  });
});
