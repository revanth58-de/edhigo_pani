// Complete App Navigation Structure - All 32 Screens Wired
// Re-bundle trigger - force update 1
import React, { useEffect, useState } from 'react';
import { View, Platform, TouchableOpacity, Alert, Text } from 'react-native';
import CustomLoader from '../components/CustomLoader';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import useAuthStore from '../store/authStore';
import useConfigStore from '../store/configStore';
import { colors } from '../theme/colors';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { authAPI, groupAPI } from '../services/api';
import { socketService } from '../services/socketService';

import * as Notifications from 'expo-notifications';

const isExpoGo = Platform.OS !== 'web' && (
  Constants.appOwnership === 'expo' ||
  Constants.appOwnership === 'expo-go' ||
  Constants.executionEnvironment === 'storeClient'
);

// Ensure foreground notifications show a visual UI banner
// Wrapped in try/catch — expo-notifications native module isn't available on web
if (Platform.OS !== 'web' && !isExpoGo) {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });

    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('default', {
        name: 'Dinasari Notifications',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#2E7D32',
        sound: 'default',
        enableVibrate: true,
        showBadge: true,
      });
    }
  } catch (e) {
    console.warn('Notifications setup not available:', e.message);
  }
}

// Auth Screens
import SplashScreen from '../screens/auth/SplashScreen';
import LanguageSelectionScreen from '../screens/auth/LanguageSelectionScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import OTPScreen from '../screens/auth/OTPScreen';
import RoleSelectionScreen from '../screens/auth/RoleSelectionScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';

// Farmer Screens
import FarmerHomeScreen from '../screens/farmer/FarmerHomeScreen';
import FarmerProfileScreen from '../screens/farmer/FarmerProfileScreen';
import FarmerHistoryScreen from '../screens/farmer/FarmerHistoryScreen';
import SelectWorkersScreen from '../screens/farmer/SelectWorkersScreen';
import RequestSentScreen from '../screens/farmer/RequestSentScreen';
import RequestAcceptedScreen from '../screens/farmer/RequestAcceptedScreen';
import ArrivalAlertScreen from '../screens/farmer/ArrivalAlertScreen';
import QRAttendanceScreen from '../screens/farmer/QRAttendanceScreen';
import QRAttendanceOUTScreen from '../screens/farmer/QRAttendanceOUTScreen';
import WorkInProgressScreen from '../screens/farmer/WorkInProgressScreen';
import PaymentScreen from '../screens/farmer/PaymentScreen';
import RateWorkerScreen from '../screens/farmer/RateWorkerScreen';
import MachineryBookingScreen from '../screens/farmer/MachineryBookingScreen';
import CropWorkTypesScreen from '../screens/farmer/CropWorkTypesScreen';
import FarmerWorkerProfileScreen from '../screens/farmer/FarmerWorkerProfileScreen';

// Worker Screens
import WorkerHomeScreen from '../screens/worker/WorkerHomeScreen';
import JobOfferScreen from '../screens/worker/JobOfferScreen';
import NavigationScreen from '../screens/worker/NavigationScreen';
import QRScannerScreen from '../screens/worker/QRScannerScreen';
import AttendanceConfirmedScreen from '../screens/worker/AttendanceConfirmedScreen';
import WorkStatusScreen from '../screens/worker/WorkStatusScreen';
import WorkerStatusScreen from '../screens/worker/WorkerStatusScreen';
import RateFarmerScreen from '../screens/worker/RateFarmerScreen';
import WorkerProfileScreen from '../screens/worker/WorkerProfileScreen';
import JobCancelledScreen from '../screens/worker/JobCancelledScreen';
import WorkerBookingsScreen from '../screens/worker/WorkerBookingsScreen';
import WorkerMachineryScreen from '../screens/worker/WorkerMachineryScreen';
import EarningsDashboard from '../screens/worker/EarningsDashboard'; // F1
import EarningsHistoryScreen from '../screens/worker/EarningsHistoryScreen';
import SettlementStatusScreen from '../screens/worker/SettlementStatusScreen';
import WorkerPaymentDetailsScreen from '../screens/worker/WorkerPaymentDetailsScreen';

// Leader Screens
import LeaderHomeScreen from '../screens/leader/LeaderHomeScreen';
import LeaderProfileScreen from '../screens/leader/LeaderProfileScreen';
import GroupSetupScreen from '../screens/leader/GroupSetupScreen';
import GroupJobOfferScreen from '../screens/leader/GroupJobOfferScreen';
import GroupQRAttendanceScreen from '../screens/leader/GroupQRAttendanceScreen';
import GroupAttendanceConfirmedScreen from '../screens/leader/GroupAttendanceConfirmedScreen';
import RateFarmerLeaderScreen from '../screens/leader/RateFarmerLeaderScreen';
import GroupWorkStatusScreen from '../screens/leader/GroupWorkStatusScreen';
import ManageGroupScreen from '../screens/leader/ManageGroupScreen';
import AddMemberScreen from '../screens/leader/AddMemberScreen';
import GroupMapScreen from '../screens/leader/GroupMapScreen';
import GroupNavigationScreen from '../screens/leader/GroupNavigationScreen';
import GroupCallScreen from '../screens/leader/GroupCallScreen';
import GroupsScreen from '../screens/leader/GroupsScreen';
import GroupDetailScreen from '../screens/leader/GroupDetailScreen';
import GroupChatScreen from '../screens/leader/GroupChatScreen';

// Shared Screens
import LiveMapDiscoveryScreen from '../screens/shared/LiveMapDiscoveryScreen';
import LiveMapCallScreen from '../screens/shared/LiveMapCallScreen';
import NotificationsScreen from '../screens/shared/NotificationInboxScreen';
import WorkCategoriesScreen from '../screens/shared/WorkCategoriesScreen';
import AIChatbotScreen from '../screens/shared/AIChatbotScreen';
import DisputeScreen from '../screens/shared/DisputeScreen';
import DisputeHistoryScreen from '../screens/shared/DisputeHistoryScreen';
import SupportAndLegalScreen from '../screens/shared/SupportAndLegalScreen';

// Stores
import useNotificationStore from '../store/notificationStore';
import alertSoundService from '../services/alertSoundService';

// Global Overlays
import NotificationOverlay from '../components/NotificationOverlay';

const TYPE_META = {
  job:        { icon: 'work' },
  group:      { icon: 'groups' },
  payment:    { icon: 'currency-rupee' },
  attendance: { icon: 'fact-check' },
  machinery:  { icon: 'agriculture' },
  info:       { icon: 'info-outline' },
};

const getNotificationType = (item) => {
  const title = (item.title || '').toLowerCase();
  const body = (item.body || '').toLowerCase();
  const data = item.data || {};
  const screen = (data.screen || '').toLowerCase();

  if (screen.includes('machinery') || title.includes('machinery') || title.includes('booking') || body.includes('booked')) {
    return 'machinery';
  }
  if (screen.includes('payment') || title.includes('payment') || body.includes('paid') || title.includes('earning')) {
    return 'payment';
  }
  if (screen.includes('attendance') || title.includes('attendance') || body.includes('arrived') || body.includes('finished') || body.includes('check-in') || body.includes('check-out') || title.includes('arrived') || title.includes('finished') || title.includes('arriving')) {
    return 'attendance';
  }
  if (screen.includes('group') || title.includes('group') || body.includes('group') || body.includes('invited')) {
    return 'group';
  }
  if (screen.includes('job') || title.includes('job') || body.includes('job') || screen.includes('offer')) {
    return 'job';
  }
  return 'info';
};

const Stack = createNativeStackNavigator();

// ── Auth Stack ──
const AuthNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="Splash" component={SplashScreen} />
    <Stack.Screen name="LanguageSelection" component={LanguageSelectionScreen} />
    <Stack.Screen name="Register" component={RegisterScreen} />
    <Stack.Screen name="Login" component={LoginScreen} />
    <Stack.Screen name="OTP" component={OTPScreen} />
    <Stack.Screen name="RoleSelection" component={RoleSelectionScreen} />
    <Stack.Screen name="SupportAndLegal" component={SupportAndLegalScreen} />
  </Stack.Navigator>
);

// ── Farmer Stack ──
const FarmerNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="FarmerHome" component={FarmerHomeScreen} />
    <Stack.Screen name="FarmerHistory" component={FarmerHistoryScreen} />
    <Stack.Screen name="FarmerProfile" component={FarmerProfileScreen} />
    <Stack.Screen name="SelectWorkers" component={SelectWorkersScreen} />
    <Stack.Screen name="RequestSent" component={RequestSentScreen} />
    <Stack.Screen name="RequestAccepted" component={RequestAcceptedScreen} />
    <Stack.Screen name="ArrivalAlert" component={ArrivalAlertScreen} />
    <Stack.Screen name="QRAttendance" component={QRAttendanceScreen} />
    <Stack.Screen name="QRAttendanceOUT" component={QRAttendanceOUTScreen} />
    <Stack.Screen name="WorkInProgress" component={WorkInProgressScreen} />
    <Stack.Screen name="Payment" component={PaymentScreen} />
    <Stack.Screen name="RateWorker" component={RateWorkerScreen} />
    <Stack.Screen name="LiveMapDiscovery" component={LiveMapDiscoveryScreen} />
    <Stack.Screen name="LiveMapCall" component={LiveMapCallScreen} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="WorkCategories" component={WorkCategoriesScreen} />
    <Stack.Screen name="AIChatbot" component={AIChatbotScreen} />
    <Stack.Screen name="MachineryBooking" component={MachineryBookingScreen} />
    <Stack.Screen name="Dispute" component={DisputeScreen} />
    <Stack.Screen name="DisputeHistory" component={DisputeHistoryScreen} />
    <Stack.Screen name="CropWorkTypes" component={CropWorkTypesScreen} />
    <Stack.Screen name="FarmerWorkerProfile" component={FarmerWorkerProfileScreen} />
    <Stack.Screen name="SupportAndLegal" component={SupportAndLegalScreen} />
  </Stack.Navigator>
);

// ── Worker Stack ──
const WorkerNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="WorkerHome" component={WorkerHomeScreen} />
    <Stack.Screen name="JobOffer" component={JobOfferScreen} />
    <Stack.Screen name="Navigation" component={NavigationScreen} />
    <Stack.Screen name="QRScanner" component={QRScannerScreen} />
    <Stack.Screen name="AttendanceConfirmed" component={AttendanceConfirmedScreen} />
    <Stack.Screen name="WorkStatus" component={WorkStatusScreen} />
    <Stack.Screen name="WorkerStatus" component={WorkerStatusScreen} />
    <Stack.Screen name="RateFarmer" component={RateFarmerScreen} />
    <Stack.Screen name="WorkerProfile" component={WorkerProfileScreen} />
    <Stack.Screen name="JobCancelled" component={JobCancelledScreen} />
    <Stack.Screen name="WorkerBookings" component={WorkerBookingsScreen} />
    <Stack.Screen name="WorkerMachinery" component={WorkerMachineryScreen} />
    <Stack.Screen name="EarningsDashboard" component={EarningsDashboard} />
    <Stack.Screen name="EarningsHistory" component={EarningsHistoryScreen} />
    <Stack.Screen name="SettlementStatus" component={SettlementStatusScreen} />
    <Stack.Screen name="WorkerPaymentDetails" component={WorkerPaymentDetailsScreen} />
    <Stack.Screen name="Groups" component={GroupsScreen} />
    <Stack.Screen name="GroupDetail" component={GroupDetailScreen} />
    <Stack.Screen name="GroupChat" component={GroupChatScreen} />
    <Stack.Screen name="GroupMap" component={GroupMapScreen} />
    <Stack.Screen name="LiveMapDiscovery" component={LiveMapDiscoveryScreen} />
    <Stack.Screen name="LiveMapCall" component={LiveMapCallScreen} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="AIChatbot" component={AIChatbotScreen} />
    <Stack.Screen name="Dispute" component={DisputeScreen} />
    <Stack.Screen name="DisputeHistory" component={DisputeHistoryScreen} />
    <Stack.Screen name="ArrivalAlert" component={ArrivalAlertScreen} />
    <Stack.Screen name="MachineryBooking" component={MachineryBookingScreen} />
    <Stack.Screen name="QRAttendance" component={QRAttendanceScreen} />
    <Stack.Screen name="QRAttendanceOUT" component={QRAttendanceOUTScreen} />
    <Stack.Screen name="SupportAndLegal" component={SupportAndLegalScreen} />
  </Stack.Navigator>
);

// ── Leader Stack ──
const LeaderNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="LeaderHome" component={LeaderHomeScreen} />
    <Stack.Screen name="LeaderProfile" component={LeaderProfileScreen} />
    <Stack.Screen name="GroupSetup" component={GroupSetupScreen} />
    <Stack.Screen name="GroupJobOffer" component={GroupJobOfferScreen} />
    <Stack.Screen name="GroupQRAttendance" component={GroupQRAttendanceScreen} />
    <Stack.Screen name="GroupAttendanceConfirmed" component={GroupAttendanceConfirmedScreen} />
    <Stack.Screen name="RateFarmerLeader" component={RateFarmerLeaderScreen} />
    <Stack.Screen name="GroupWorkStatus" component={GroupWorkStatusScreen} />
    <Stack.Screen name="ManageGroup" component={ManageGroupScreen} />
    <Stack.Screen name="Groups" component={GroupsScreen} />
    <Stack.Screen name="GroupDetail" component={GroupDetailScreen} />
    <Stack.Screen name="GroupChat" component={GroupChatScreen} />
    <Stack.Screen name="AddMember" component={AddMemberScreen} />
    <Stack.Screen name="GroupMap" component={GroupMapScreen} />
    <Stack.Screen name="GroupNavigation" component={GroupNavigationScreen} />
    <Stack.Screen name="GroupCall" component={GroupCallScreen} />
    <Stack.Screen name="LiveMapDiscovery" component={LiveMapDiscoveryScreen} />
    <Stack.Screen name="LiveMapCall" component={LiveMapCallScreen} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="AIChatbot" component={AIChatbotScreen} />
    <Stack.Screen name="WorkerBookings" component={WorkerBookingsScreen} />
    <Stack.Screen name="WorkerMachinery" component={WorkerMachineryScreen} />
    <Stack.Screen name="Dispute" component={DisputeScreen} />
    <Stack.Screen name="DisputeHistory" component={DisputeHistoryScreen} />
    <Stack.Screen name="ArrivalAlert" component={ArrivalAlertScreen} />
    <Stack.Screen name="MachineryBooking" component={MachineryBookingScreen} />
    <Stack.Screen name="QRAttendance" component={QRAttendanceScreen} />
    <Stack.Screen name="QRAttendanceOUT" component={QRAttendanceOUTScreen} />
    <Stack.Screen name="EarningsDashboard" component={EarningsDashboard} />
    <Stack.Screen name="EarningsHistory" component={EarningsHistoryScreen} />
    <Stack.Screen name="SettlementStatus" component={SettlementStatusScreen} />
    <Stack.Screen name="WorkerPaymentDetails" component={WorkerPaymentDetailsScreen} />
    <Stack.Screen name="SupportAndLegal" component={SupportAndLegalScreen} />
  </Stack.Navigator>
);

// ── Machinery Owner Stack ──
const MachineryNavigator = () => (
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="MachineryHome" component={WorkerMachineryScreen} />
    <Stack.Screen name="Notifications" component={NotificationsScreen} />
    <Stack.Screen name="AIChatbot" component={AIChatbotScreen} />
    <Stack.Screen name="WorkerProfile" component={WorkerProfileScreen} />
    <Stack.Screen name="WorkerBookings" component={WorkerBookingsScreen} />
    <Stack.Screen name="WorkerMachinery" component={WorkerMachineryScreen} />
    <Stack.Screen name="QRScanner" component={QRScannerScreen} />
    <Stack.Screen name="AttendanceConfirmed" component={AttendanceConfirmedScreen} />
    <Stack.Screen name="WorkStatus" component={WorkStatusScreen} />
    <Stack.Screen name="RateFarmer" component={RateFarmerScreen} />
    <Stack.Screen name="Dispute" component={DisputeScreen} />
    <Stack.Screen name="DisputeHistory" component={DisputeHistoryScreen} />
    <Stack.Screen name="ArrivalAlert" component={ArrivalAlertScreen} />
    <Stack.Screen name="MachineryBooking" component={MachineryBookingScreen} />
    <Stack.Screen name="QRAttendance" component={QRAttendanceScreen} />
    <Stack.Screen name="QRAttendanceOUT" component={QRAttendanceOUTScreen} />
    <Stack.Screen name="SupportAndLegal" component={SupportAndLegalScreen} />
  </Stack.Navigator>
);

// ── Main Navigator ──
const AppNavigator = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const hydrated = useAuthStore((state) => state._hydrated);
  const rehydrate = useAuthStore((state) => state.rehydrate);
  const maintenanceMode = useConfigStore((state) => state.maintenanceMode);
  const maintenanceMessage = useConfigStore((state) => state.maintenanceMessage);
  const configLoading = useConfigStore((state) => state.loading);
  
  const navigationRef = useNavigationContainerRef();
  const [canGoBack, setCanGoBack] = useState(false);

  if (typeof window !== 'undefined') {
    window.__NAV_REF = navigationRef;
    window.__AUTH_STORE = useAuthStore;
  }

  useEffect(() => {
    rehydrate();
    useConfigStore.getState().fetchConfig();
    
    // Check and cache camera permission on startup once
    // Uses dynamic import — expo-camera crashes on web if imported at top level
    const checkInitialCameraPermission = async () => {
      try {
        const CameraModule = await import('expo-camera');
        const Camera = CameraModule.Camera || CameraModule.default;
        if (Camera?.getCameraPermissionsAsync) {
          const { status } = await Camera.getCameraPermissionsAsync();
          useAuthStore.getState().setCameraPermission(status);
        }
      } catch (err) {
        console.warn('Initial camera permission check failed:', err.message);
      }
    };
    checkInitialCameraPermission();
  }, []);

  // ── Register push notification token after login & listen for push events ─
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    let notificationListener = null;
    let responseListener = null;

    const navigateFromNotificationData = (data) => {
      if (data?.screen && navigationRef.current?.navigate) {
        const isLeader = user?.role === 'leader';
        if ((data.screen === 'JobOffer' || data.screen === 'GroupJobOffer') && isLeader) {
          navigationRef.current.navigate('GroupJobOffer', {
            groupId: data.groupId || data.params?.groupId || null,
            jobData: data.params?.jobData || data.params?.job || { ...data, id: data.jobId || data.params?.job?.id },
            workerCount: data.workersNeeded || data.params?.workerCount,
          });
        } else {
          navigationRef.current.navigate(data.screen, data.params || data);
        }
      }
    };

    const registerPush = async () => {
      if (Platform.OS === 'web') return;
      if (isExpoGo) {
        console.log('Push notifications are not supported in Expo Go (SDK 53+). Skipping registration.');
        return;
      }
      try {
        if (Platform.OS === 'android' && Notifications.setNotificationChannelAsync) {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'Dinasari Notifications',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#2E7D32',
            sound: 'default',
            enableVibrate: true,
            showBadge: true,
          });
        }

        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus !== 'granted') {
          console.warn('Push notification permission not granted');
          return;
        }

        const rawProjectId = Constants.expoConfig?.extra?.eas?.projectId;
        const projectId = rawProjectId !== 'placeholder-project-id' ? rawProjectId : undefined;

        let token = null;
        if (projectId) {
          try {
            const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
            token = tokenData?.data;
          } catch (expoErr) {
            console.warn('Expo push token retrieval failed, falling back to device push token:', expoErr.message);
          }
        }

        if (!token && Notifications.getDevicePushTokenAsync) {
          try {
            const deviceTokenData = await Notifications.getDevicePushTokenAsync();
            token = deviceTokenData?.data;
          } catch (deviceErr) {
            console.warn('Device push token retrieval failed:', deviceErr.message);
          }
        }

        if (token) {
          console.log('📲 Push Token Registered (Expo / FCM):', token);
          const profilePayload = { pushToken: token };

          // Also sync current GPS coordinates if location permission is already granted,
          // so matchWorkers can find this worker even if they haven't opened WorkerHome yet.
          try {
            const Location = await import('expo-location');
            const perm = await Location.getForegroundPermissionsAsync();
            if (perm?.status === 'granted') {
              const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
              if (loc?.coords?.latitude != null && loc?.coords?.longitude != null) {
                profilePayload.latitude = loc.coords.latitude;
                profilePayload.longitude = loc.coords.longitude;
              }
            }
          } catch (_) {}

          await authAPI.updateProfile(profilePayload);
        } else {
          console.warn("Could not retrieve push token. Skipping registration.");
        }
      } catch (err) {
        console.warn('Push token registration failed (non-fatal):', err.message);
      }
    };

    registerPush();

    if (Platform.OS !== 'web' && !isExpoGo) {
      try {
        // Cold-start launch from tapping a notification while app was closed
        if (Notifications.getLastNotificationResponseAsync) {
          Notifications.getLastNotificationResponseAsync()
            .then((response) => {
              const data = response?.notification?.request?.content?.data;
              if (data) {
                setTimeout(() => navigateFromNotificationData(data), 400);
              }
            })
            .catch(() => {});
        }

        // Foreground notification handler
        notificationListener = Notifications.addNotificationReceivedListener((notification) => {
          const content = notification?.request?.content;
          if (content) {
            const data = content.data || {};
            const type = getNotificationType({ title: content.title, body: content.body, data });
            useNotificationStore.getState().addNotification({
              id: notification.request.identifier || `push-${Date.now()}`,
              type,
              title: content.title || 'Dinasari Alert',
              body: content.body || '',
              icon: TYPE_META[type]?.icon || 'notifications',
              timestamp: new Date().toISOString(),
              read: false,
              data,
            });
          }
        });

        // User tapped on push notification (background/closed app)
        responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
          const data = response?.notification?.request?.content?.data;
          navigateFromNotificationData(data);
        });
      } catch (err) {
        console.warn('Push notification listeners setup error:', err.message);
      }
    }

    return () => {
      if (notificationListener?.remove) notificationListener.remove();
      if (responseListener?.remove) responseListener.remove();
    };
  }, [isAuthenticated, user?.id]);

  // ── On login: fetch any pending group invites missed while offline ──────────
  useEffect(() => {
    if (!isAuthenticated || !user?.id || user?.role !== 'worker') return;

    const loadPendingInvites = async () => {
      try {
        const res = await groupAPI.getPendingInvites();
        const invites = res?.data?.invites || [];
        invites.forEach((invite) => {
          const leaderName = invite.group?.leader?.name || 'A leader';
          const groupName = invite.group?.name || 'a group';
          useNotificationStore.getState().addNotification({
            id: `invite-${invite.id}`,   // stable id = no duplicates on re-login
            type: 'group',
            title: '\ud83e\udd1d Group Invitation',
            body: `${leaderName} invited you to join "${groupName}" — tap to accept or reject`,
            icon: 'groups',
            data: {
              screen: 'GroupDetail',
              params: { groupId: invite.group?.id, groupName },
              // carry invite id so tapping can trigger accept/reject
              inviteId: invite.id,
              groupId: invite.group?.id,
              leaderName,
              groupName,
            },
          });
        });
      } catch (e) {
        // non-fatal — user still navigates normally
        console.warn('Could not load pending invites:', e?.message);
      }
    };

    loadPendingInvites();
  }, [isAuthenticated, user?.id, user?.role]);

  // ── On login: load initial notifications from database into store ──────────
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    const loadNotifications = async () => {
      try {
        const { notificationService } = require('../services/api/notificationService');
        const res = await notificationService.getNotifications(0, 50);
        if (res.success && res.data?.notifications) {
          const store = useNotificationStore.getState();
          // Clear current store notifications first to avoid duplicates
          store.clearAll();
          res.data.notifications.forEach((n) => {
            const type = getNotificationType(n);
            store.addNotification({
              id: n.id,
              type,
              title: n.title,
              body: n.body,
              icon: TYPE_META[type]?.icon || 'notifications',
              timestamp: n.createdAt,
              read: n.isRead || false,
              data: n.data,
            });
          });
        }
      } catch (err) {
        console.warn('Could not load initial notifications:', err.message);
      }
    };

    loadNotifications();
  }, [isAuthenticated, user?.id]);

  // ── Global socket: connect + handle real-time notifications ─────────────────
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    socketService.connect();
    socketService.joinUserRoom(user.id);

    // ── Group invite (workers/leaders) ────────────────────────────
    const handleGroupInvite = (data) => {
      alertSoundService.playNotificationAlert('Group Invitation', `${data.leaderName} invited you to join ${data.groupName}`);

      useNotificationStore.getState().addNotification({
        type: 'group',
        title: '🤝 Group Invitation',
        body: `${data.leaderName} invited you to join "${data.groupName}"`,
        icon: 'groups',
        data: {
          screen: 'GroupDetail',
          params: { groupId: data.groupId, groupName: data.groupName },
          inviteId: data.inviteId,
          groupId: data.groupId,
          leaderName: data.leaderName,
          groupName: data.groupName,
        },
      });

      Alert.alert(
        '🤝 Group Invitation',
        `${data.leaderName} invited you to join group "${data.groupName}".\n\nWould you like to join?`,
        [
          {
            text: 'Reject ❌',
            style: 'destructive',
            onPress: async () => {
              try { await groupAPI.respondToInvite(data.groupId, data.inviteId, 'reject'); }
              catch (e) { console.warn('Reject invite failed:', e.message); }
            },
          },
          {
            text: 'Accept ✅',
            onPress: async () => {
              try {
                await groupAPI.respondToInvite(data.groupId, data.inviteId, 'accept');
                Alert.alert('🎉 Joined!', `You are now a member of "${data.groupName}".`);
              } catch (e) {
                Alert.alert('Error', 'Could not accept the invite. Please try again.');
              }
            },
          },
        ],
        { cancelable: false }
      );
    };
    socketService.onGroupInvite(handleGroupInvite);

    // ── Work done (farmer ended job) → workers scan checkout QR ────
    const handleWorkDone = (data) => {
      if (user?.role === 'worker') {
        alertSoundService.playAttendanceSuccess('out');
        const qrParams = { job: { id: data.jobId }, autoCheckout: true };
        useNotificationStore.getState().addNotification({
          type: 'attendance',
          title: '🌾 Work Completed!',
          body: 'The farmer marked work as done. Scan the check-out QR.',
          icon: 'fact-check',
          data: { screen: 'QRScanner', params: qrParams },
        });
        if (Platform.OS === 'web') {
          useNotificationStore.getState().showInAppBanner({
            title: '🌾 Work Completed!',
            body: 'The farmer has marked the work as done. Scan the check-out QR code now.',
            actionLabel: 'Scan Check-Out QR',
            screen: 'QRScanner',
            params: qrParams,
          });
        } else {
          Alert.alert(
            '🌾 Work Completed!',
            'The farmer has marked the work as done. Please scan the check-out QR code now.',
            [
              {
                text: 'Scan Check-Out QR',
                onPress: () => {
                  navigationRef.current?.navigate('QRScanner', qrParams);
                },
              },
            ],
            { cancelable: false }
          );
        }
      }
    };
    socketService.onWorkDone(handleWorkDone);

    // ── Job cancelled by farmer ─────────────────────────────────────
    const handleJobCancelled = (data) => {
      alertSoundService.playWarningAlert(data.workType ? `Job ${data.workType} was cancelled` : 'Job was cancelled');
      useNotificationStore.getState().addNotification({
        type: 'job',
        title: '❌ Job Cancelled',
        body: `A farmer cancelled the job: ${data.workType || 'Farm Work'}`,
        icon: 'cancel',
        data: null,
      });
    };
    socketService.onJobCancelled(handleJobCancelled);

    // ── New job offer pushed to worker or group leader ─────────────
    const handleNewOfferNotif = (offer) => {
      alertSoundService.playJobOfferAlert(offer.workType, offer.payPerDay, offer.jobId);
      const isLeaderOffer = user?.role === 'leader' || offer.workerType === 'group';
      const offerJob = { ...offer, id: offer.jobId };
      const targetScreen = isLeaderOffer ? 'GroupJobOffer' : 'JobOffer';
      const targetParams = isLeaderOffer
        ? {
            groupId: offer.groupId || null,
            jobData: offerJob,
            workerCount: offer.workersNeeded,
          }
        : { job: offerJob };
      const title = offer.reOpened ? '🔄 Job Available Again!' : '🌾 New Job Offer!';
      const body = `${offer.workType || 'Farm Work'} • ₹${offer.payPerDay}/day • ${offer.distanceLabel || 'Nearby'}`;

      useNotificationStore.getState().addNotification({
        type: 'job',
        title,
        body,
        icon: 'work',
        data: { screen: targetScreen, params: targetParams },
      });

      if (Platform.OS === 'web') {
        useNotificationStore.getState().showInAppBanner({
          title,
          body,
          actionLabel: 'View Offer',
          screen: targetScreen,
          params: targetParams,
        });
      }
    };
    socketService.onNewOffer(handleNewOfferNotif);

    // ── Job accepted by worker or group (for farmer) ───────────────
    const handleJobAccepted = (data) => {
      const displayName = data.isGroup
        ? (data.groupName || 'Group')
        : (data.workerName || 'Worker');

      alertSoundService.playJobAcceptedAlert({
        workerName: data.workerName,
        isGroup: data.isGroup,
        groupName: data.groupName,
        workType: data.workType,
        jobId: data.jobId,
      });

      useNotificationStore.getState().addNotification({
        type: 'job',
        title: '🎉 Worker Accepted Job!',
        body: `${displayName} accepted your request. Tap to view status.`,
        icon: 'check-circle',
        data: { screen: 'RequestAccepted', params: { jobId: data.jobId, job: data } },
      });

      if (user?.role === 'farmer') {
        const bodyMsg = `${displayName} accepted your job!\n\n${data.isFullyStaffed ? 'Your request is now fully staffed!' : `Workers joined: ${data.acceptedCount}/${data.workersNeeded}`}`;
        if (Platform.OS === 'web') {
          useNotificationStore.getState().showInAppBanner({
            title: '🎉 Job Accepted!',
            body: bodyMsg,
            actionLabel: 'View on Map 📍',
            screen: 'RequestAccepted',
            params: { jobId: data.jobId, job: data },
          });
        } else {
          Alert.alert(
            '🎉 Job Accepted!',
            bodyMsg,
            [
              {
                text: 'View on Map 📍',
                onPress: () => {
                  navigationRef.current?.navigate('RequestAccepted', {
                    jobId: data.jobId,
                    job: data,
                  });
                },
              },
              { text: 'OK', style: 'cancel' },
            ]
          );
        }
      }
    };
    socketService.onJobAccepted(handleJobAccepted);

    // ── Real-time notification updates from server ─────────────────
    const handleNewNotification = (notif) => {
      alertSoundService.playNotificationAlert(notif.title, notif.body, notif.data);
      const type = getNotificationType(notif);
      useNotificationStore.getState().addNotification({
        id: notif.id,
        type,
        title: notif.title,
        body: notif.body,
        icon: TYPE_META[type]?.icon || 'notifications',
        timestamp: notif.createdAt,
        read: notif.isRead || false,
        data: notif.data,
      });
    };
    socketService.on('notification:new', handleNewNotification);

    return () => {
      socketService.offGroupInvite(handleGroupInvite);
      socketService.offWorkDone(handleWorkDone);
      socketService.offJobCancelled(handleJobCancelled);
      socketService.offNewOffer(handleNewOfferNotif);
      socketService.offJobAccepted(handleJobAccepted);
      socketService.off('notification:new', handleNewNotification);
    };
  }, [isAuthenticated, user?.id, user?.role]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F2F4F0' }}>
        <CustomLoader size={48} color={colors.primary} />
      </View>
    );
  }

  if (maintenanceMode) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F2F4F0', padding: 24 }}>
        <View style={{ backgroundColor: '#FFF', borderRadius: 20, padding: 28, alignItems: 'center', maxWidth: 420, width: '100%', elevation: 4 }}>
          <MaterialIcons name="engineering" size={56} color="#D97706" />
          <Text style={{ fontSize: 22, fontWeight: '800', color: '#111827', marginTop: 14, textAlign: 'center' }}>
            Scheduled Maintenance
          </Text>
          <Text style={{ fontSize: 14, color: '#4B5563', marginTop: 10, textAlign: 'center', lineHeight: 21 }}>
            {maintenanceMessage}
          </Text>
          <TouchableOpacity
            onPress={() => useConfigStore.getState().fetchConfig()}
            disabled={configLoading}
            style={{ marginTop: 22, backgroundColor: colors.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 }}
          >
            <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}>
              {configLoading ? 'Checking...' : 'Retry Connection'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['left', 'right', 'bottom']}>
      <NavigationContainer 
        ref={navigationRef} 
        onStateChange={() => {
          setCanGoBack(navigationRef.canGoBack());
        }}
      >
        {!isAuthenticated ? (
          <AuthNavigator />
        ) : !user?.role ? (
          // Authenticated but no role yet (just completed OTP) → go pick a role
          <AuthNavigator />
        ) : user?.role === 'worker' ? (
          <WorkerNavigator />
        ) : user?.role === 'leader' ? (
          <LeaderNavigator />
        ) : user?.role === 'machinery' ? (
          <MachineryNavigator />
        ) : (
          <FarmerNavigator />
        )}
      </NavigationContainer>

      <NotificationOverlay navigationRef={navigationRef} />
    </SafeAreaView>
  );
};

export default AppNavigator;

