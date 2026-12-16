// Payment Service - uses shared apiClient for correct base URL and auth
import { paymentAPI, payAPI } from '../api';

export const paymentService = {
  // Make a payment
  makePayment: async (data) => {
    try {
      const response = await paymentAPI.makePayment({
        jobId: data.jobId,
        bookingId: data.bookingId,
        workerId: data.workerId,
        amount: data.amount,
        method: data.method, // 'cash' or 'upi'
        transactionId: data.transactionId,
      });
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Payment Error:', error);
      return {
        success: false,
        message: error.response?.data?.error || error.response?.data?.message || 'Payment failed',
      };
    }
  },

  // Confirm a UPI payment was received (marks pending UPI payments as completed)
  confirmPayment: async (jobId, upiRef) => {
    try {
      const response = await paymentAPI.confirmPayment(jobId, upiRef);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Confirm Payment Error:', error);
      return {
        success: false,
        message: error.response?.data?.error || 'Failed to confirm payment',
      };
    }
  },

  // Get payment history
  getPaymentHistory: async (userId) => {
    try {
      const response = await paymentAPI.getHistory(userId);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Get Payment History Error:', error);
      return { success: false, data: [] };
    }
  },

  // Get payment details
  getPaymentDetails: async (paymentId) => {
    try {
      const response = await paymentAPI.getDetails(paymentId);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Get Payment Details Error:', error);
      return { success: false, data: null };
    }
  },

  // Create a Razorpay Order
  createRazorpayOrder: async (data) => {
    try {
      const response = await paymentAPI.createRazorpayOrder(data);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Create Razorpay Order Error:', error);
      return {
        success: false,
        message: error.response?.data?.error || 'Failed to initialize gateway order',
      };
    }
  },

  // Verify Razorpay Payment Signature (legacy compatibility)
  verifyRazorpayPayment: async (data) => {
    try {
      const response = await paymentAPI.verifyRazorpayPayment(data);
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Verify Razorpay Payment Error:', error);
      return {
        success: false,
        message: error.response?.data?.error || 'Signature verification failed',
      };
    }
  },

  // ── Dinasari Pay (Custom In-App Checkout) ─────────────────────────────────
  getSupportedBanks: async () => {
    try {
      const response = await payAPI.getBanks();
      return { success: true, banks: response.data?.banks || [] };
    } catch {
      return { success: false, banks: [] };
    }
  },

  createDinasariOrder: async (data) => {
    try {
      const response = await payAPI.createOrder(data);
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.error || 'Could not create payment order',
      };
    }
  },

  initiateDinasariOrder: async (orderId, data) => {
    try {
      const response = await payAPI.initiateOrder(orderId, data);
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.error || 'Failed to initiate payment method',
      };
    }
  },

  verifyDinasariOrder: async (orderId, data) => {
    try {
      const response = await payAPI.verifyOrder(orderId, data);
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.error || 'Payment verification failed',
      };
    }
  },

  getDinasariOrderStatus: async (orderId) => {
    try {
      const response = await payAPI.getOrderStatus(orderId);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, message: error.response?.data?.error || 'Status lookup failed' };
    }
  },
};

