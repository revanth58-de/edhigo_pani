import { create } from 'zustand';
import { configAPI } from '../services/api';

const DEFAULT_BASE_RATES = {
  Tractor: 800,
  Harvester: 1500,
  'Pump Set': 200,
  Plough: 350,
  Sprayer: 250,
  Thresher: 900,
};

const DEFAULT_CONFIG = {
  maintenanceMode: false,
  notificationsEnabled: true,
  telemetryPingInterval: 30,
  telemetryDistanceThreshold: 20,
  platformCommission: 5,
  machineryCommission: 10,
  machineryBaseRates: DEFAULT_BASE_RATES,
};

const useConfigStore = create((set, get) => ({
  ...DEFAULT_CONFIG,
  maintenanceMessage: 'DINASARI is currently undergoing scheduled maintenance. Please try again shortly.',
  loaded: false,
  loading: false,

  setMaintenanceMode: (enabled, message) => {
    set((state) => ({
      maintenanceMode: Boolean(enabled),
      maintenanceMessage: message || state.maintenanceMessage,
    }));
  },

  fetchConfig: async () => {
    if (get().loading) return get();
    set({ loading: true });
    try {
      const res = await configAPI.getConfig();
      const data = res?.data?.data;
      if (data) {
        set({
          maintenanceMode: Boolean(data.maintenanceMode),
          notificationsEnabled: data.notificationsEnabled !== false,
          telemetryPingInterval: Number(data.telemetryPingInterval) || 30,
          telemetryDistanceThreshold: Number(data.telemetryDistanceThreshold) || 20,
          platformCommission: Number(data.platformCommission) ?? 5,
          machineryCommission: Number(data.machineryCommission) ?? 10,
          machineryBaseRates: {
            ...DEFAULT_BASE_RATES,
            ...(data.machineryBaseRates && typeof data.machineryBaseRates === 'object'
              ? data.machineryBaseRates
              : {}),
          },
          loaded: true,
          loading: false,
        });
      } else {
        set({ loaded: true, loading: false });
      }
    } catch (err) {
      if (err?.response?.status === 503 && err?.response?.data?.maintenanceMode) {
        set({
          maintenanceMode: true,
          maintenanceMessage:
            err.response.data.error ||
            'DINASARI is currently undergoing scheduled maintenance. Please try again shortly.',
          loaded: true,
          loading: false,
        });
      } else {
        set({ loading: false });
      }
    }
    return get();
  },

  getMachineryBaseRate: (machineType) => {
    const rates = get().machineryBaseRates || DEFAULT_BASE_RATES;
    return Number(rates[machineType]) || DEFAULT_BASE_RATES[machineType] || 800;
  },
}));

export default useConfigStore;
