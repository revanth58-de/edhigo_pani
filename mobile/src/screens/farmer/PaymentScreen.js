import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Alert,
  Linking,
  Platform,
  Dimensions,
  Animated,
  Easing,
  TextInput,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import CustomLoader from '../../components/CustomLoader';
import QRCode from 'react-native-qrcode-svg';
import { paymentService } from '../../services/api/paymentService';
import { jobService } from '../../services/api/jobService';
import { colors } from '../../theme/colors';
import { useTranslation } from '../../i18n';
import useAuthStore from '../../store/authStore';
import * as Speech from 'expo-speech';
import { LinearGradient } from 'expo-linear-gradient';
import BottomNavBar from '../../components/BottomNavBar';
import { formatWorkType, formatUserName } from '../../utils/formatHelper';
import alertSoundService from '../../services/alertSoundService';
import { isValidUtr } from '../../utils/cardValidator';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Premium individual Confetti particle rendering component
const ConfettiParticle = ({ p }) => {
  const fallAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.delay(p.delay),
        Animated.timing(fallAnim, {
          toValue: 1,
          duration: p.duration,
          easing: Easing.bezier(0.25, 0.1, 0.25, 1),
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, []);

  const translateY = fallAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-20, SCREEN_HEIGHT + 20],
  });

  const rotate = fallAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', `${Math.random() * 360 + 360}deg`],
  });

  return (
    <Animated.View
      style={[
        styles.confettiParticle,
        {
          left: p.left,
          width: p.size,
          height: p.size,
          borderRadius: p.size / 2,
          backgroundColor: p.color,
          transform: [{ translateY }, { rotate }],
        },
      ]}
    />
  );
};

// Premium local Confetti particle generator for premium success UI
const ConfettiRain = () => {
  const particles = useMemo(() => {
    return Array.from({ length: 25 }).map((_, i) => ({
      id: i,
      left: Math.random() * SCREEN_WIDTH,
      delay: Math.random() * 2000,
      size: Math.random() * 8 + 6,
      color: ['#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#EC4899', '#8B5CF6'][i % 6],
      duration: Math.random() * 2000 + 1500,
    }));
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {particles.map((p) => (
        <ConfettiParticle key={p.id} p={p} />
      ))}
    </View>
  );
};

const PaymentScreen = ({ navigation, route }) => {
  const { job: initialJob, jobId, booking, isMachinery, workers, worker, isNewHire } = route?.params || {};
  const { t } = useTranslation();
  const { user, language } = useAuthStore();

  const [job, setJob] = useState(initialJob || null);
  // Multi-step states: 'summary' | 'method' | 'processing' | 'success' | 'failed'
  const [step, setStep] = useState('summary'); 
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'upi'
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Dinasari Pay direct checkout states (Cash & UPI only — escrow removed)
  const [activeOrder, setActiveOrder] = useState(null);
  const [orderSignature, setOrderSignature] = useState(null);
  const [utrInput, setUtrInput] = useState('');
  const [upiLaunched, setUpiLaunched] = useState(false);
  const [confirmedTxnId, setConfirmedTxnId] = useState(null);
  const idempotencyKey = useMemo(() => `DIN_${Date.now()}_${Math.floor(Math.random() * 10000)}`, []);

  const targetJobId = jobId || initialJob?.id || initialJob?.jobId;
  useEffect(() => {
    if (!isMachinery && targetJobId && (!job || job.payPerDay == null)) {
      if (jobService?.getJob) {
        jobService.getJob(targetJobId).then((res) => {
          const loaded = res?.data?.job || res?.data?.data || res?.data;
          if (res?.success && loaded?.id) {
            setJob(loaded);
          }
        }).catch(() => {});
      }
    }
  }, [targetJobId, isMachinery]);

  // Support either single `worker` or multiple `workers`, filtering out synthetic placeholder IDs
  const rawWorkerList = workers || (worker ? [worker] : []);
  let workerList = rawWorkerList.filter((w) => w && w.id !== 'w1');
  
  if (isMachinery && booking) {
    workerList = [{
      id: booking.machinery?.ownerId || booking.machinery?.owner?.id || 'owner',
      name: booking.machinery?.owner?.name || booking.ownerName || 'Machinery Owner',
      phone: booking.machinery?.owner?.phone || '',
      photoUrl: null,
      ratingAvg: booking.machinery?.owner?.ratingAvg || 4.8,
    }];
  } else if (workerList.length === 0 && Array.isArray(job?.applications)) {
    workerList = job.applications
      .filter((a) => a.status === 'accepted')
      .map((a) => a.worker || (a.workerId ? { id: a.workerId, name: 'Worker' } : null))
      .filter(Boolean);
  } else if (workerList.length === 0 && job?.worker) {
    workerList = [job.worker];
  } else if (workerList.length === 0 && job?.workerId) {
    workerList = [{
      id: job.workerId,
      name: job.workerName || 'Worker',
      phone: job.workerPhone || '',
      photoUrl: job.workerPhotoUrl || null,
      ratingAvg: job.workerRatingAvg || 4.8,
    }];
  }

  const isGroupJob = job?.workerType === 'group';
  const workerCount = isGroupJob
    ? Math.max(1, Number(job?.workersNeeded) || workerList.length || 1)
    : Math.max(1, workerList.length || Number(job?.workersNeeded) || 1);
  const durationDays = Math.max(1, Number(job?.durationDays) || 1);
  const baseDailyWage = Number(job?.payPerDay ?? job?.wagePerDay) || 500;
  const machineryTotal = Number(booking?.totalAmount ?? booking?.totalPrice ?? booking?.price ?? job?.payPerDay) || 0;

  const COMMISSION_PER_WORKER = 10;
  const LEADER_SHARE_PER_WORKER = 5;

  const workerWages = isMachinery
    ? machineryTotal
    : Math.round(baseDailyWage * workerCount * durationDays * 100) / 100;
  const computedCommission = isMachinery ? 0 : COMMISSION_PER_WORKER * workerCount;
  const computedLeaderCommission = (!isMachinery && isGroupJob)
    ? LEADER_SHARE_PER_WORKER * workerCount
    : 0;
  const computedTotal = Math.round((workerWages + computedCommission) * 100) / 100;

  const orderMeta = activeOrder?.metadata && typeof activeOrder.metadata === 'object' ? activeOrder.metadata : {};
  const totalCommission = orderMeta.totalCommission != null ? Number(orderMeta.totalCommission) : computedCommission;
  const leaderCommission = orderMeta.leaderCommission != null ? Number(orderMeta.leaderCommission) : computedLeaderCommission;
  const platformNetCommission = Math.max(0, totalCommission - leaderCommission);
  const totalAmount = activeOrder?.amount != null ? Number(activeOrder.amount) : computedTotal;
  const workerEarning = isMachinery
    ? totalAmount
    : Math.round((workerWages + leaderCommission) * 100) / 100;

  const currentWorker = workerList[0] || {};
  const recipientPhone = currentWorker.phone || job?.workerPhone || booking?.machinery?.owner?.phone || '';
  const cleanPhone = String(recipientPhone).replace(/^\+91|^91/, '').trim();
  const recipientUpiId = activeOrder?.metadata?.recipientUpiId || currentWorker.upiId || (cleanPhone ? `${cleanPhone}@upi` : 'dinasari@upi');
  const recipientName = activeOrder?.metadata?.recipientName || currentWorker.name || job?.workerName || booking?.machinery?.owner?.name || 'Worker';
  const transactionId = useMemo(() => `TXN${Date.now()}${Math.floor(Math.random() * 1000)}`, []);

  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const checkAnim = useRef(new Animated.Value(0)).current;

  // Processing animation pulse
  useEffect(() => {
    if (step === 'processing') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }
  }, [step]);

  // Success anim checkmark
  useEffect(() => {
    if (step === 'success') {
      Animated.spring(checkAnim, {
        toValue: 1,
        tension: 50,
        friction: 4,
        useNativeDriver: true,
      }).start();
    }
  }, [step]);

  const handleVoiceGuidance = () => {
    const textToSpeak = language === 'te'
      ? `మొత్తం రూ. ${totalAmount} చెల్లించండి. దయచేసి మీ చెల్లింపు పద్ధతిని ఎంచుకోండి.`
      : language === 'hi'
        ? `कुल भुगतान रुपये ${totalAmount} है। कृपया अपनी भुगतान विधि चुनें।`
        : `Total payment is ${totalAmount} rupees. Please select your payment method to pay securely.`;

    Speech.speak(textToSpeak, { language: language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN' });
  };

  const ensureDinasariOrder = async () => {
    if (activeOrder) return { order: activeOrder, serverSignature: orderSignature };
    if (!paymentService.createDinasariOrder || (!job?.id && !booking?.id)) {
      return null;
    }
    const res = await paymentService.createDinasariOrder({
      jobId: isMachinery ? undefined : job?.id,
      bookingId: isMachinery ? booking?.id : undefined,
      idempotencyKey,
      directPayment: true,
    });
    if (res.success && res.data?.order) {
      setActiveOrder(res.data.order);
      setOrderSignature(res.data.serverSignature || null);
      return { order: res.data.order, serverSignature: res.data.serverSignature };
    }
    throw new Error(res.message || 'Could not initialize payment order');
  };

  const handleProceedToMethods = async () => {
    setStep('method');
    try {
      await ensureDinasariOrder();
    } catch (_) {
      // Non-fatal here; retried on Pay action
    }
  };

  const handleLaunchUpiApp = async () => {
    const orderRef = activeOrder?.orderCode || transactionId;
    const query = `pa=${encodeURIComponent(recipientUpiId)}&pn=${encodeURIComponent(recipientName)}&am=${Number(totalAmount).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Dinasari Work Payment')}&tr=${encodeURIComponent(orderRef)}`;
    const upiUrl = `upi://pay?${query}`;

    let opened = false;
    try {
      const canOpen = await Linking.canOpenURL(upiUrl);
      if (canOpen) {
        await Linking.openURL(upiUrl);
        opened = true;
      }
    } catch (_) {}

    setUpiLaunched(true);
    if (!opened) {
      Alert.alert(
        'Scan QR or Enter UTR',
        `Pay ₹${totalAmount} to ${recipientUpiId} in any UPI app, then enter the 12-digit UTR below to confirm.`
      );
    }
  };

  const completeOrderSuccess = (txnId) => {
    setConfirmedTxnId(txnId || transactionId);
    alertSoundService.playJobAcceptedAlert({
      workerName: recipientName,
      workType: job?.workType || 'Payment',
      jobId: job?.id || booking?.id,
    });
    setStep('success');
  };

  const handlePayment = async () => {
    const isUPI = paymentMethod === 'upi';

    if (isUPI && !isValidUtr(utrInput)) {
      Alert.alert(
        'Enter UPI Reference (UTR)',
        'After paying via UPI QR or UPI app, enter the 12-digit UTR / Reference number to confirm.'
      );
      return;
    }

    setStep('processing');
    setLoading(true);

    try {
      // Fallback for mocked legacy test environments where createDinasariOrder is not defined
      if (!paymentService.createDinasariOrder) {
        const legacyPayload = isMachinery
          ? { bookingId: booking?.id, amount: totalAmount, method: paymentMethod, transactionId: paymentMethod === 'cash' ? undefined : (utrInput.trim() || transactionId) }
          : { jobId: job?.id, amount: totalAmount, method: paymentMethod, transactionId: paymentMethod === 'cash' ? undefined : (utrInput.trim() || transactionId) };
        const response = await paymentService.makePayment(legacyPayload);
        if (response.success || response.data) {
          completeOrderSuccess(utrInput.trim() || transactionId);
        } else {
          setErrorMessage(response.message || 'Payment failed');
          setStep('failed');
        }
        return;
      }

      const orderBundle = await ensureDinasariOrder();
      const orderObj = orderBundle?.order;
      const sig = orderBundle?.serverSignature;
      if (!orderObj) {
        throw new Error('Could not initialize payment order');
      }

      const initResp = await paymentService.initiateDinasariOrder(orderObj.id, {
        method: paymentMethod,
      });

      if (!initResp.success) {
        setErrorMessage(initResp.message || 'Could not initiate payment method');
        setStep('failed');
        return;
      }

      const verifyResp = await paymentService.verifyDinasariOrder(orderObj.id, {
        utr: isUPI ? utrInput.trim() : undefined,
        serverSignature: sig,
        method: paymentMethod,
        completeJob: !isNewHire,
      });

      if (verifyResp.success) {
        completeOrderSuccess(verifyResp.data?.payment?.transactionId || utrInput.trim() || orderObj.orderCode);
      } else {
        setErrorMessage(verifyResp.message || 'Payment verification failed');
        setStep('failed');
      }
    } catch (error) {
      console.error('Payment Error:', error);
      setErrorMessage(error.message || 'Failed to record payment. Please retry.');
      setStep('failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={['#FDFBF7', '#FFFBF0', '#FFF7E6']} 
      style={styles.container}
    >
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Header (Hidden in processing, success and failure screens for premium immersive view) */}
      {['summary', 'method'].includes(step) && (
        <View style={styles.header}>
          <TouchableOpacity 
            onPress={() => step === 'method' ? setStep('summary') : navigation.goBack()} 
            style={styles.headerIcon}
          >
            <MaterialIcons name="arrow-back-ios" size={24} color="#131811" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {step === 'summary' ? 'PAYMENT SUMMARY' : 'PAYMENT METHOD'}
          </Text>
          <TouchableOpacity onPress={handleVoiceGuidance} style={styles.voiceIcon}>
            <MaterialIcons name="record-voice-over" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
      )}

      {/* ── STEP 1: PAYMENT SUMMARY SCREEN ── */}
      {step === 'summary' && (
        <ScrollView style={styles.content} contentContainerStyle={styles.summaryScroll} showsVerticalScrollIndicator={false}>
          {/* Worker Profile Card */}
          <View style={styles.workerCard}>
            <View style={styles.workerAvatarContainer}>
              <MaterialIcons name={workerCount > 1 ? "groups" : "account-circle"} size={60} color="#CBD5E1" />
              <View style={styles.ratingBadge}>
                <MaterialIcons name="star" size={12} color="#F59E0B" />
                <Text style={styles.ratingText}>{currentWorker.ratingAvg || '4.8'}</Text>
              </View>
            </View>
            <View style={styles.workerDetails}>
              <Text style={styles.workerName}>
                {workerCount > 1
                  ? `${formatUserName(currentWorker.name, 'Worker')} + ${workerCount - 1} ${t('common.workers') || 'Workers'}`
                  : formatUserName(currentWorker.name, 'Worker')}
              </Text>
              <Text style={styles.workerRole}>
                {isMachinery
                  ? (booking?.machinery?.name?.toUpperCase() || 'MACHINERY OWNER')
                  : formatWorkType(job?.workType, language)}
              </Text>
              <Text style={styles.workerLoc}>📍 {isMachinery ? (booking?.address || 'Farm') : (job?.farmAddress || 'Rural Farm')}</Text>
            </View>
          </View>

          {/* Pricing Breakup */}
          <View style={styles.breakupCard}>
            <Text style={styles.breakupTitle}>Fare Breakdown</Text>
            
            {isMachinery ? (
              <>
                <View style={styles.breakupRow}>
                  <Text style={styles.breakupLabel}>Machinery Rent Price</Text>
                  <Text style={styles.breakupValue}>₹{totalAmount}</Text>
                </View>
                {booking?.slot ? (
                  <View style={styles.breakupRow}>
                    <Text style={styles.breakupLabel}>Booked Slot</Text>
                    <Text style={styles.breakupValue}>{booking.slot}</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <View style={styles.breakupRow}>
                  <Text style={styles.breakupLabel}>Daily Wage</Text>
                  <Text style={styles.breakupValue}>₹{baseDailyWage} / day</Text>
                </View>

                <View style={styles.breakupRow}>
                  <Text style={styles.breakupLabel}>Total Workers</Text>
                  <Text style={styles.breakupValue}>{workerCount} worker{workerCount > 1 ? 's' : ''}</Text>
                </View>

                {durationDays > 1 && (
                  <View style={styles.breakupRow}>
                    <Text style={styles.breakupLabel}>Duration (రోజులు)</Text>
                    <Text style={styles.breakupValue}>{durationDays} Days</Text>
                  </View>
                )}
              </>
            )}

            {!isMachinery && (
              <>
                <View style={styles.breakupRow}>
                  <Text style={styles.breakupLabel}>Worker Wages</Text>
                  <Text style={styles.breakupValue}>₹{workerWages}</Text>
                </View>

                <View style={styles.breakupRow}>
                  <Text style={styles.breakupLabel}>
                    Commission (₹10 × {workerCount} worker{workerCount > 1 ? 's' : ''})
                  </Text>
                  <Text style={styles.breakupValue}>₹{totalCommission}</Text>
                </View>

                {leaderCommission > 0 && (
                  <View style={styles.breakupRow}>
                    <Text style={styles.breakupLabel}>
                      ↳ Group Leader Share (₹5 × {workerCount})
                    </Text>
                    <Text style={[styles.breakupValue, { color: '#15803D' }]}>₹{leaderCommission}</Text>
                  </View>
                )}

                {leaderCommission > 0 && (
                  <View style={styles.breakupRow}>
                    <Text style={styles.breakupLabel}>
                      ↳ Platform Fee (₹5 × {workerCount})
                    </Text>
                    <Text style={styles.breakupValue}>₹{platformNetCommission}</Text>
                  </View>
                )}
              </>
            )}

            <View style={styles.breakupRow}>
              <Text style={styles.breakupLabel}>
                {isMachinery ? 'Owner Payout' : (leaderCommission > 0 ? 'Worker + Leader Payout' : 'Total worker earnings')}
              </Text>
              <Text style={styles.breakupValue}>₹{workerEarning}</Text>
            </View>

            <View style={styles.divider} />

            <View style={[styles.breakupRow, { marginTop: 8 }]}>
              <Text style={styles.totalLabel}>Total Amount</Text>
              <Text style={styles.totalValue}>₹{totalAmount}</Text>
            </View>

            {/* Direct Payment Note */}
            <View style={styles.trustBadgeWrap}>
              <MaterialIcons name="payments" size={16} color="#15803D" />
              <Text style={styles.trustNote}>
                Direct payment via Cash or UPI to {isMachinery ? 'machinery owner' : 'worker'}.
              </Text>
            </View>
          </View>

          {/* Pay Button */}
          <TouchableOpacity
            style={styles.actionButtonWrap}
            onPress={handleProceedToMethods}
            activeOpacity={0.9}
          >
            <LinearGradient
              colors={colors.primaryGradient}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={styles.actionButton}
            >
              <Text style={styles.actionButtonText}>PROCEED TO PAY ₹{totalAmount}</Text>
              <MaterialIcons name="arrow-forward" size={24} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* ── STEP 2: PAYMENT METHOD SELECTION (Cash & UPI Only) ── */}
      {step === 'method' && (
        <ScrollView style={styles.content} contentContainerStyle={styles.methodScroll} showsVerticalScrollIndicator={false}>
          
          <View style={styles.amountIndicator}>
            <Text style={styles.payingText}>Total Payable</Text>
            <Text style={styles.payingVal}>₹{totalAmount}</Text>
          </View>

          <Text style={styles.selectMethodTitle}>Select Payment Method</Text>

          <View style={styles.methodGrid}>
            {[
              { id: 'cash', label: 'Pay Cash', icon: 'payments', color: '#10B981' },
              { id: 'upi', label: 'Pay with UPI', icon: 'qr-code-2', color: '#6366F1' },
            ].map((m) => {
              const isSelected = paymentMethod === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[
                    styles.methodGridCard,
                    isSelected && styles.methodGridCardSelected,
                  ]}
                  onPress={() => setPaymentMethod(m.id)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.methodCircle, { backgroundColor: `${m.color}15` }, isSelected && { backgroundColor: m.color }]}>
                    <MaterialIcons name={m.icon} size={24} color={isSelected ? '#FFFFFF' : m.color} />
                  </View>
                  <Text style={[styles.methodGridLabel, isSelected && styles.methodGridLabelSelected]}>{m.label}</Text>
                  {isSelected && (
                    <View style={styles.checkIndicator}>
                      <MaterialIcons name="check-circle" size={20} color={colors.primary} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Cash Payment Panel */}
          {paymentMethod === 'cash' && (
            <View style={styles.customPanelCard}>
              <View style={styles.panelHeaderRow}>
                <Text style={styles.panelTitle}>Direct Cash Payment</Text>
                <View style={styles.networkPill}>
                  <Text style={styles.networkPillText}>CASH</Text>
                </View>
              </View>
              <Text style={styles.qrInstruction}>
                Hand over ₹{totalAmount} in cash directly to {recipientName}, then tap Confirm Cash Payment below.
              </Text>
            </View>
          )}

          {/* Custom UPI QR + Intent + UTR Verification */}
          {paymentMethod === 'upi' && (
            <View style={styles.qrSection}>
              <View style={styles.qrCard}>
                <View style={styles.qrBoxWrap}>
                  <QRCode
                    value={`upi://pay?pa=${encodeURIComponent(recipientUpiId)}&pn=${encodeURIComponent(recipientName)}&am=${Number(totalAmount).toFixed(2)}&cu=INR&tr=${encodeURIComponent(activeOrder?.orderCode || transactionId)}`}
                    size={140}
                  />
                </View>
                <Text style={styles.qrLabel}>SCAN OR OPEN UPI APP</Text>
                <Text style={styles.qrInstruction}>
                  Pay ₹{totalAmount} to {recipientUpiId} via any UPI app, then enter your 12-digit UTR below.
                </Text>

                <TouchableOpacity style={styles.launchUpiBtn} onPress={handleLaunchUpiApp} activeOpacity={0.85}>
                  <MaterialIcons name="open-in-new" size={18} color="#FFFFFF" />
                  <Text style={styles.launchUpiText}>
                    {upiLaunched ? 'Re-open UPI App' : 'Open UPI App'}
                  </Text>
                </TouchableOpacity>

                <Text style={styles.utrFieldLabel}>UPI Reference / 12-Digit UTR Number</Text>
                <TextInput
                  style={styles.customInput}
                  placeholder="e.g. 432198765432"
                  placeholderTextColor="#9CA3AF"
                  value={utrInput}
                  onChangeText={setUtrInput}
                  autoCapitalize="characters"
                />
                {activeOrder?.orderCode ? (
                  <Text style={styles.transactionId}>ORDER: {activeOrder.orderCode}</Text>
                ) : (
                  <Text style={styles.transactionId}>TXID: {transactionId}</Text>
                )}
              </View>
            </View>
          )}

          {/* Pay Button */}
          <TouchableOpacity
            style={[styles.actionButtonWrap, { marginTop: 32 }]}
            onPress={handlePayment}
            activeOpacity={0.9}
          >
            <LinearGradient
              colors={colors.primaryGradient}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={styles.actionButton}
            >
              <Text style={styles.actionButtonText}>
                {paymentMethod === 'cash'
                  ? `CONFIRM CASH PAYMENT ₹${totalAmount}`
                  : `VERIFY & PAY ₹${totalAmount}`}
              </Text>
              <MaterialIcons name="arrow-forward" size={24} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* ── STEP 3: PAYMENT PROCESSING SCREEN ── */}
      {step === 'processing' && (
        <View style={styles.fullScreenCenter}>
          <Animated.View style={[styles.pulseCircle, { transform: [{ scale: pulseAnim }] }]}>
            <View style={styles.pulseInnerCircle}>
              <MaterialIcons name="lock" size={48} color="#FFFFFF" />
            </View>
          </Animated.View>
          <View style={{ marginTop: 40 }}>
            <CustomLoader size={48} color={colors.primary} />
          </View>
          <Text style={styles.processingText}>Recording Payment</Text>
          <Text style={styles.processingSub}>Confirming your payment details. Do not go back or close the app.</Text>

          <View style={styles.processingMiniSummary}>
            <Text style={styles.miniLabel}>Total Amount</Text>
            <Text style={styles.miniVal}>₹{totalAmount}</Text>
            <Text style={styles.miniWorker}>
              {formatUserName(currentWorker.name, 'Worker')} • {isMachinery ? (booking?.machinery?.name || 'Machinery') : formatWorkType(job?.workType, language)}
            </Text>
          </View>
        </View>
      )}

      {/* ── STEP 4: PAYMENT SUCCESS SCREEN ── */}
      {step === 'success' && (
        <View style={styles.fullScreenCenter}>
          <ConfettiRain />

          <Animated.View style={[styles.successIconCircle, { transform: [{ scale: checkAnim }] }]}>
            <MaterialIcons name="check" size={56} color="#FFFFFF" />
          </Animated.View>

          <Text style={styles.successTitle}>Payment Successful</Text>
          <Text style={styles.successSub}>Thank you! Your transaction was processed securely.</Text>

          {/* Receipt details */}
          <View style={styles.receiptContainer}>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Transaction ID</Text>
              <Text style={styles.receiptVal}>{confirmedTxnId || transactionId}</Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Paid Amount</Text>
              <Text style={[styles.receiptVal, { color: '#16A34A', fontWeight: '900' }]}>₹{totalAmount}</Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Payment Method</Text>
              <Text style={styles.receiptVal}>{paymentMethod === 'cash' ? 'Cash' : 'UPI'}</Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Paid To</Text>
              <Text style={styles.receiptVal}>
                {workerCount > 1
                  ? `${formatUserName(currentWorker.name, 'Worker')} + ${workerCount - 1} workers`
                  : formatUserName(currentWorker.name, 'Worker')}
              </Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Booking ID</Text>
              <Text style={styles.receiptVal}>
                {isMachinery
                  ? `BKG-${booking?.id?.slice(-6)?.toUpperCase() || '628811'}`
                  : `JOB-${job?.id?.slice(-6)?.toUpperCase() || '628811'}`}
              </Text>
            </View>
            <View style={styles.receiptRow}>
              <Text style={styles.receiptLabel}>Date & Time</Text>
              <Text style={styles.receiptVal}>
                {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} • {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          </View>

          {/* Direct actions */}
          <View style={styles.successActions}>
            <TouchableOpacity
              style={styles.receiptActionButton}
              onPress={() => navigation.navigate('FarmerHome')}
              activeOpacity={0.8}
            >
              <MaterialIcons name="home" size={20} color={colors.primary} />
              <Text style={styles.receiptActionButtonText}>Back to Home</Text>
            </TouchableOpacity>

            {isNewHire ? (
              <TouchableOpacity
                style={[styles.receiptActionButton, styles.receiptActionButtonPrimary]}
                onPress={() => navigation.navigate('RequestAccepted', { job })}
                activeOpacity={0.8}
              >
                <Text style={styles.receiptActionButtonTextPrimary}>Track Job</Text>
                <MaterialIcons name="navigation" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.receiptActionButton, styles.receiptActionButtonPrimary]}
                onPress={() => navigation.navigate('RateWorker', { job, booking, isMachinery, workers: workerList })}
                activeOpacity={0.8}
              >
                <Text style={styles.receiptActionButtonTextPrimary}>Rate Worker</Text>
                <MaterialIcons name="star" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* ── STEP 5: PAYMENT FAILED SCREEN ── */}
      {step === 'failed' && (
        <View style={styles.fullScreenCenter}>
          <View style={styles.failIconCircle}>
            <MaterialIcons name="error-outline" size={56} color="#FFFFFF" />
          </View>

          <Text style={styles.failedTitle}>Payment Failed</Text>
          <Text style={styles.failedSub}>{errorMessage || 'We were unable to process your transaction. Please try again.'}</Text>

          <View style={styles.failedSupportCard}>
            <MaterialIcons name="info" size={20} color="#EF4444" style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.supportReasonTitle}>Possible Reasons:</Text>
              <Text style={styles.supportReasonItem}>• Insufficient balance in linked account.</Text>
              <Text style={styles.supportReasonItem}>• Bank server timeout or poor network.</Text>
              <Text style={styles.supportReasonItem}>• Invalid transaction limits set on card.</Text>
            </View>
          </View>

          <View style={styles.failedActions}>
            <TouchableOpacity
              style={styles.failBtnOutline}
              onPress={() => Alert.alert('Support Helpline', 'Connect with Dinasari support at support@dinasari.com')}
              activeOpacity={0.8}
            >
              <MaterialIcons name="support-agent" size={20} color="#1F2937" />
              <Text style={styles.failBtnOutlineText}>Contact Support</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.failBtnPrimary}
              onPress={() => setStep('method')}
              activeOpacity={0.8}
            >
              <MaterialIcons name="refresh" size={20} color="#FFFFFF" />
              <Text style={styles.failBtnPrimaryText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      {['summary', 'method'].includes(step) && (
        <BottomNavBar role="farmer" activeTab="Bookings" />
      )}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: Platform.OS === 'ios' ? 44 : Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 8 : 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#131811',
    flex: 1,
    textAlign: 'center',
    letterSpacing: 2,
  },
  headerIcon: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  voiceIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  content: {
    flex: 1,
  },
  summaryScroll: {
    padding: 16,
    paddingBottom: 120,
  },
  methodScroll: {
    padding: 16,
    paddingBottom: 140,
  },

  // Worker Profile Card
  workerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.04,
    shadowRadius: 16,
    elevation: 6,
    marginBottom: 20,
  },
  workerAvatarContainer: {
    position: 'relative',
  },
  ratingBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  ratingText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#131811',
  },
  workerDetails: {
    flex: 1,
  },
  workerName: {
    fontSize: 18,
    fontWeight: '900',
    color: '#131811',
  },
  workerRole: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6b7280',
    letterSpacing: 1,
    marginTop: 2,
  },
  workerLoc: {
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 4,
  },

  // Breakup Card
  breakupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.05,
    shadowRadius: 24,
    elevation: 8,
    marginBottom: 28,
  },
  breakupTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1F2937',
    marginBottom: 16,
    letterSpacing: 0.5,
  },
  breakupRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  breakupLabel: {
    fontSize: 13,
    color: '#6B7280',
    fontWeight: '600',
  },
  breakupValue: {
    fontSize: 14,
    color: '#1F2937',
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 12,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '900',
    color: '#111827',
  },
  totalValue: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.primary,
  },
  trustBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F0FDF4',
    padding: 14,
    borderRadius: 16,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  trustNote: {
    fontSize: 11,
    color: '#15803D',
    fontWeight: '700',
    flex: 1,
    lineHeight: 16,
  },

  // Action Button
  actionButtonWrap: {
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  actionButton: {
    flexDirection: 'row',
    height: 64,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1,
  },

  // Method Screen
  amountIndicator: {
    alignItems: 'center',
    marginVertical: 24,
  },
  payingText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#9CA3AF',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  payingVal: {
    fontSize: 48,
    fontWeight: '900',
    color: '#111827',
    letterSpacing: -1,
  },
  selectMethodTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1F2937',
    marginBottom: 16,
    letterSpacing: 0.5,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  methodGridCard: {
    width: (SCREEN_WIDTH - 44) / 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.04,
    shadowRadius: 16,
    elevation: 4,
    position: 'relative',
  },
  methodGridCardSelected: {
    borderColor: colors.primary,
    backgroundColor: `${colors.primary}05`,
  },
  methodCircle: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  methodGridLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6B7280',
    textAlign: 'center',
  },
  methodGridLabelSelected: {
    color: '#111827',
    fontWeight: '800',
  },
  checkIndicator: {
    position: 'absolute',
    top: 8,
    right: 8,
  },

  // QR
  qrSection: {
    marginTop: 24,
  },
  qrCard: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 6,
  },
  qrLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: '#9CA3AF',
    letterSpacing: 2,
    marginBottom: 16,
  },
  qrContainer: {
    padding: 12,
    backgroundColor: 'white',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  transactionId: {
    fontSize: 10,
    fontWeight: '700',
    color: '#D1D5DB',
    marginTop: 16,
    textTransform: 'uppercase',
  },
  qrInstruction: {
    fontSize: 14,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
    marginBottom: 8,
  },

  // Processing
  fullScreenCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  pulseCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: `${colors.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseInnerCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  processingText: {
    fontSize: 22,
    fontWeight: '900',
    color: '#111827',
    marginTop: 32,
    textAlign: 'center',
  },
  processingSub: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 12,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
  },
  processingMiniSummary: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    marginTop: 40,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
  },
  miniLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#9CA3AF',
    textTransform: 'uppercase',
  },
  miniVal: {
    fontSize: 28,
    fontWeight: '900',
    color: '#111827',
    marginVertical: 4,
  },
  miniWorker: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },

  // Confetti
  confettiParticle: {
    position: 'absolute',
    top: -20,
  },

  // Success
  successIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#10B981',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 10,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#111827',
    marginTop: 28,
  },
  successSub: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  receiptContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    width: '100%',
    marginTop: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.04,
    shadowRadius: 20,
    elevation: 4,
    gap: 12,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  receiptLabel: {
    fontSize: 12,
    color: '#9CA3AF',
    fontWeight: '700',
  },
  receiptVal: {
    fontSize: 13,
    color: '#1F2937',
    fontWeight: '800',
  },
  successActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 36,
    width: '100%',
  },
  receiptActionButton: {
    flex: 1,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  receiptActionButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  receiptActionButtonPrimary: {
    backgroundColor: colors.primary,
    borderWidth: 0,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 6,
  },
  receiptActionButtonTextPrimary: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  // Failed
  failIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 10,
  },
  failedTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#111827',
    marginTop: 28,
  },
  failedSub: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 18,
  },
  failedSupportCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: 20,
    padding: 16,
    width: '100%',
    marginTop: 28,
    flexDirection: 'row',
    gap: 12,
  },
  supportReasonTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#991B1B',
    marginBottom: 6,
  },
  supportReasonItem: {
    fontSize: 11,
    color: '#B91C1C',
    fontWeight: '600',
    lineHeight: 16,
  },
  failedActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 36,
    width: '100%',
  },
  failBtnOutline: {
    flex: 1,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  failBtnOutlineText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1F2937',
  },
  failBtnPrimary: {
    flex: 1,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 6,
  },
  failBtnPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  qrBoxWrap: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 14,
  },
  launchUpiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 14,
    marginBottom: 14,
  },
  launchUpiText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  utrFieldLabel: {
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 6,
    marginTop: 8,
  },
  customInput: {
    width: '100%',
    backgroundColor: '#F9FAFB',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  customPanelCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  panelHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#111827',
  },
  networkPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  networkPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  cardRowSplit: {
    flexDirection: 'row',
    gap: 12,
  },
  bankGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  bankChip: {
    width: '48%',
    backgroundColor: '#F9FAFB',
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 12,
  },
  bankChipActive: {
    borderColor: colors.primary,
    backgroundColor: '#F0FDF4',
  },
  bankShort: {
    fontSize: 13,
    fontWeight: '900',
    color: '#111827',
  },
  bankFull: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
  },
  otpBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  otpCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  otpBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  otpTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#111827',
    textAlign: 'center',
  },
  otpSub: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 6,
    textAlign: 'center',
  },
  otpHint: {
    fontSize: 12,
    color: '#15803D',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  otpInput: {
    width: '100%',
    marginTop: 16,
    backgroundColor: '#F9FAFB',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: 14,
    padding: 14,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 6,
    color: '#111827',
  },
  otpActionRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 18,
  },
  otpCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
  },
  otpCancelText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#374151',
  },
  otpConfirmBtn: {
    flex: 1.5,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  otpConfirmText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});

export default PaymentScreen;
