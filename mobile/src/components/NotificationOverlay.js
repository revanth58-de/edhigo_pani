import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { colors } from '../theme/colors';
import useAuthStore from '../store/authStore';
import useNotificationStore from '../store/notificationStore';
import alertSoundService from '../services/alertSoundService';

const isExpoGo = Platform.OS !== 'web' && (
  Constants.appOwnership === 'expo' ||
  Constants.appOwnership === 'expo-go' ||
  Constants.executionEnvironment === 'storeClient'
);

const NotificationOverlay = ({ navigationRef }) => {
  const user = useAuthStore(state => state.user);
  const appLanguage = useAuthStore(state => state.language);
  const activeBanner = useNotificationStore(state => state.activeBanner);
  const dismissInAppBanner = useNotificationStore(state => state.dismissInAppBanner);
  const [visible, setVisible] = useState(false);
  const [notification, setNotification] = useState(null);

  useEffect(() => {
    const handleIncoming = (title, body, data) => {
      console.log('🔔 Custom UI Triggered for Notification:', title, body);
      setNotification({ title, body, data });
      setVisible(true);

      // Play voice-over via shared alertSoundService (respects app language + dedup)
      if (body || title) {
        alertSoundService.playNotificationAlert(title, body, data);
      }
    };

    if (Platform.OS === 'web' || isExpoGo) return;

    try {
      const sub1 = Notifications.addNotificationReceivedListener(noti => {
        const { title, body, data } = noti.request.content;
        handleIncoming(title, body, data);
      });

      const sub2 = Notifications.addNotificationResponseReceivedListener(response => {
        const { title, body, data } = response.notification.request.content;
        handleIncoming(title, body, data);
      });

      return () => {
        if (sub1) sub1.remove();
        if (sub2) sub2.remove();
      };
    } catch (err) {
      console.warn('Failed to bind native notification listeners:', err.message);
    }
  }, [appLanguage, user?.language]);

  const currentAlert = visible && notification ? notification : activeBanner;
  if (!currentAlert) return null;

  const handleDismiss = () => {
    setVisible(false);
    setNotification(null);
    dismissInAppBanner();
    alertSoundService.stop(); // Stop reading if they quickly dismiss
  };

  const handlePrimaryAction = () => {
    const targetScreen = currentAlert.screen || currentAlert.data?.screen;
    const targetParams = currentAlert.params || currentAlert.data?.params || currentAlert.data;
    handleDismiss();
    if (targetScreen && navigationRef?.current?.navigate) {
      navigationRef.current.navigate(targetScreen, targetParams);
    }
  };

  return (
    <Modal transparent animationType="fade" visible={Boolean(currentAlert)} onRequestClose={handleDismiss}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.emoji}>🔔</Text>
          <Text style={styles.title}>{currentAlert.title || 'New Notification'}</Text>
          <Text style={styles.body}>{currentAlert.body}</Text>

          {(currentAlert.screen || currentAlert.data?.screen) ? (
            <TouchableOpacity style={[styles.button, { marginBottom: 10 }]} onPress={handlePrimaryAction} activeOpacity={0.8}>
              <Text style={styles.buttonText}>{currentAlert.actionLabel || 'Open'}</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[
              styles.button,
              (currentAlert.screen || currentAlert.data?.screen) && { backgroundColor: '#E5E7EB' },
            ]}
            onPress={handleDismiss}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.buttonText,
                (currentAlert.screen || currentAlert.data?.screen) && { color: '#374151' },
              ]}
            >
              {(currentAlert.screen || currentAlert.data?.screen) ? 'Dismiss' : 'Got It / సరే'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 10,
  },
  emoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#111827',
    textAlign: 'center',
    marginBottom: 12,
  },
  body: {
    fontSize: 16,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 32,
  },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
    width: '100%',
  },
  buttonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});

export default NotificationOverlay;
