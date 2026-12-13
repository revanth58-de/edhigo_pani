/**
 * Unit Tests for AlertSoundService, SocketService room tracking/cleanup,
 * and Worker/Leader Job Offer Alert Integration.
 */
import fs from 'fs';
import path from 'path';

const mockSpeechSpeak = jest.fn();
const mockSpeechStop = jest.fn();
jest.mock('expo-speech', () => ({
  speak: (...args) => mockSpeechSpeak(...args),
  stop: (...args) => mockSpeechStop(...args),
}));

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'Success', Warning: 'Warning' },
  ImpactFeedbackStyle: { Heavy: 'Heavy', Medium: 'Medium' },
}));

const mockSoundCreate = jest.fn(() =>
  Promise.resolve({
    sound: {
      setOnPlaybackStatusUpdate: jest.fn(),
      unloadAsync: jest.fn(() => Promise.resolve()),
    },
  })
);
jest.mock('expo-av', () => ({
  Audio: {
    setAudioModeAsync: jest.fn(() => Promise.resolve()),
    Sound: { createAsync: (...args) => mockSoundCreate(...args) },
  },
}));

const mockAuthState = {
  language: 'en',
  user: { id: 'u-1', language: 'te' }, // stale user.language should NOT override app language
  accessToken: 'jwt-token-123',
};
jest.mock('../src/store/authStore', () => {
  const store = (selector) => (typeof selector === 'function' ? selector(mockAuthState) : mockAuthState);
  store.getState = () => mockAuthState;
  return { __esModule: true, default: store };
});

const mockSocketEvents = {};
const mockSocketInstance = {
  connected: true,
  on: jest.fn((ev, cb) => {
    mockSocketEvents[ev] = mockSocketEvents[ev] || [];
    mockSocketEvents[ev].push(cb);
  }),
  off: jest.fn((ev, cb) => {
    if (!cb) delete mockSocketEvents[ev];
    else if (mockSocketEvents[ev]) {
      mockSocketEvents[ev] = mockSocketEvents[ev].filter((fn) => fn !== cb);
    }
  }),
  emit: jest.fn(),
  disconnect: jest.fn(),
};
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => mockSocketInstance),
}));

describe('AlertSoundService & SocketService Reliability', () => {
  let alertSoundService;
  let socketService;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(mockSocketEvents).forEach((k) => delete mockSocketEvents[k]);
    mockAuthState.language = 'en';
    mockAuthState.user = { id: 'u-1', language: 'te' };
    jest.resetModules();
    alertSoundService = require('../src/services/alertSoundService').default;
    socketService = require('../src/services/socketService').socketService;
  });

  test('1. alertSoundService uses top-level authStore.language (not stale user.language)', async () => {
    await alertSoundService.playJobOfferAlert('Harvesting', 500, 'job-lang-1');

    expect(mockSoundCreate).toHaveBeenCalledTimes(1);
    expect(mockSpeechStop).toHaveBeenCalledTimes(1);
    expect(mockSpeechSpeak).toHaveBeenCalledWith(
      'New Job Posted! Harvesting is available now.',
      expect.objectContaining({ language: 'en-IN' })
    );

    // Switch to Hindi
    mockAuthState.language = 'hi';
    await alertSoundService.playJobOfferAlert('Sowing', 450, 'job-lang-2');
    expect(mockSpeechSpeak).toHaveBeenLastCalledWith(
      expect.stringContaining('नया काम पोस्ट हुआ! Sowing'),
      expect.objectContaining({ language: 'hi-IN' })
    );
  });

  test('2. playNotificationAlert does not cut off playJobOfferAlert within 5s window', async () => {
    await alertSoundService.playJobOfferAlert('Harvesting', 500, 'job-collide-1');
    mockSpeechSpeak.mockClear();
    mockSpeechStop.mockClear();

    // Generic notification arrives immediately after job:new-offer
    await alertSoundService.playNotificationAlert(
      '🌾 New Job Available!',
      'Harvesting work · ₹500/day',
      { jobId: 'job-collide-1' }
    );

    expect(mockSpeechStop).not.toHaveBeenCalled();
    expect(mockSpeechSpeak).not.toHaveBeenCalled();
  });

  test('3. playJobAcceptedAlert deduplicates same jobId across AppNavigator and RequestSentScreen', async () => {
    await alertSoundService.playJobAcceptedAlert({ workerName: 'Raju', jobId: 'job-dup-1' });
    await alertSoundService.playJobAcceptedAlert({ workerName: 'Raju', jobId: 'job-dup-1' });

    expect(mockSoundCreate).toHaveBeenCalledTimes(1);
    expect(mockSpeechSpeak).toHaveBeenCalledTimes(1);
  });

  test('4. socketService.off(event, cb) preserves sibling global listeners & rejoins user room on reconnect', () => {
    socketService.connect();
    socketService.joinUserRoom('u-1');
    expect(mockSocketInstance.emit).toHaveBeenCalledWith('user:join', 'u-1');

    const globalHandler = jest.fn();
    const screenHandler = jest.fn();
    socketService.onNewOffer(globalHandler);
    socketService.onNewOffer(screenHandler);

    // Screen cleanup removes only its own handler
    socketService.offNewOffer(screenHandler);
    expect(mockSocketEvents['job:new-offer']).toEqual([globalHandler]);

    // Simulate socket reconnect
    mockSocketInstance.emit.mockClear();
    (mockSocketEvents['connect'] || []).forEach((cb) => cb());
    expect(mockSocketInstance.emit).toHaveBeenCalledWith('user:join', 'u-1');
  });

  test('5. WorkerHomeScreen & JobOfferScreen pass exact callbacks to socket off* methods (never global wipeout)', () => {
    const workerHomeSrc = fs.readFileSync(
      path.join(__dirname, '../src/screens/worker/WorkerHomeScreen.js'),
      'utf8'
    );
    expect(workerHomeSrc).not.toContain('navigationRef.current');
    expect(workerHomeSrc).toContain('socketService.offJobTaken(handleJobTaken)');
    expect(workerHomeSrc).toContain('socketService.offNewOffer(handleNewOffer)');

    const jobOfferSrc = fs.readFileSync(
      path.join(__dirname, '../src/screens/worker/JobOfferScreen.js'),
      'utf8'
    );
    expect(jobOfferSrc).toContain('socketService.offJobCancelled(handleJobCancelled)');
  });

  test('6. configStore hydrates admin runtime settings and handles 503 maintenanceMode', async () => {
    const mockGetConfig = jest.fn().mockResolvedValueOnce({
      data: {
        data: {
          maintenanceMode: false,
          notificationsEnabled: true,
          telemetryPingInterval: 45,
          telemetryDistanceThreshold: 35,
          machineryCommission: 12,
          machineryBaseRates: { Tractor: 950, Harvester: 1750 },
        },
      },
    });
    jest.doMock('../src/services/api', () => ({
      configAPI: { getConfig: mockGetConfig },
    }));
    const useConfigStore = require('../src/store/configStore').default;

    await useConfigStore.getState().fetchConfig();
    expect(useConfigStore.getState().telemetryPingInterval).toBe(45);
    expect(useConfigStore.getState().telemetryDistanceThreshold).toBe(35);
    expect(useConfigStore.getState().getMachineryBaseRate('Tractor')).toBe(950);
    expect(useConfigStore.getState().maintenanceMode).toBe(false);

    // Maintenance mode 503 response
    mockGetConfig.mockRejectedValueOnce({
      response: {
        status: 503,
        data: { maintenanceMode: true, error: 'Scheduled upgrade in progress' },
      },
    });
    await useConfigStore.getState().fetchConfig();
    expect(useConfigStore.getState().maintenanceMode).toBe(true);
    expect(useConfigStore.getState().maintenanceMessage).toBe('Scheduled upgrade in progress');
  });

  test('7. notificationStore manages interactive web/in-app activeBanner state', () => {
    const useNotificationStore = require('../src/store/notificationStore').default;
    useNotificationStore.getState().showInAppBanner({
      title: '🌾 New Job Offer!',
      body: 'Harvesting • ₹500/day',
      actionLabel: 'View Offer',
      screen: 'JobOffer',
      params: { job: { id: 'j-1' } },
    });

    expect(useNotificationStore.getState().activeBanner).toEqual(
      expect.objectContaining({
        title: '🌾 New Job Offer!',
        screen: 'JobOffer',
        actionLabel: 'View Offer',
      })
    );

    useNotificationStore.getState().dismissInAppBanner();
    expect(useNotificationStore.getState().activeBanner).toBeNull();
  });
});
