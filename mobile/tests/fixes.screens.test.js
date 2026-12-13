import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockNavigation = {
  navigate: mockNavigate,
  goBack: mockGoBack,
  canGoBack: () => true,
};

jest.mock('../src/services/api', () => ({
  chatAPI: {
    askAI: jest.fn(() => Promise.resolve({ data: { reply: 'There are 8 workers available nearby.' } })),
  },
  notificationAPI: {
    subscribe: jest.fn(() => Promise.resolve({ data: { success: true } })),
  },
}));

jest.mock('../src/hooks/useSpeech', () => ({
  useSpeech: () => ({ speak: jest.fn(), stop: jest.fn() }),
}));

jest.mock('../src/components/MapDashboard', () => {
  const { View, Text } = require('react-native');
  return function MockMapDashboard({ markers }) {
    return (
      <View testID="mock-map-dashboard">
        <Text>{`Markers:${markers?.length || 0}`}</Text>
      </View>
    );
  };
});

describe('Fixes Verification: AIChatbotScreen, GroupCallScreen, SupportAndLegalScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('AIChatbotScreen calls backend chatAPI.askAI and renders live reply', async () => {
    const AIChatbotScreen = require('../src/screens/shared/AIChatbotScreen').default;
    const { chatAPI } = require('../src/services/api');

    const { getByPlaceholderText, getByTestId, getByText } = render(
      <AIChatbotScreen navigation={mockNavigation} />
    );

    const input = getByPlaceholderText('Type your question...');
    fireEvent.changeText(input, 'Any workers near me?');

    const sendIcon = getByTestId('send');
    await act(async () => {
      fireEvent.press(sendIcon);
    });

    await waitFor(() => {
      expect(chatAPI.askAI).toHaveBeenCalledWith('Any workers near me?');
      expect(getByText('There are 8 workers available nearby.')).toBeTruthy();
    });
  });

  test('GroupCallScreen renders MapDashboard and wires emergency Alert', () => {
    const GroupCallScreen = require('../src/screens/leader/GroupCallScreen').default;
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const route = {
      params: {
        groupId: 'g-1',
        job: {
          id: 'job-1',
          workType: 'Harvesting',
          farmLatitude: 16.5,
          farmLongitude: 80.6,
          farmer: { name: 'Rao Farmer', phone: '9876543210' },
        },
      },
    };

    const { getByTestId, getByText } = render(
      <GroupCallScreen navigation={mockNavigation} route={route} />
    );

    expect(getByTestId('mock-map-dashboard')).toBeTruthy();
    expect(getByText('Markers:1')).toBeTruthy();

    fireEvent.press(getByTestId('warning'));
    expect(alertSpy).toHaveBeenCalledWith(
      'Emergency & Safety',
      expect.any(String),
      expect.any(Array)
    );
  });

  test('SupportAndLegalScreen calls notificationAPI.subscribe instead of setTimeout mock', async () => {
    const SupportAndLegalScreen = require('../src/screens/shared/SupportAndLegalScreen').default;
    const { notificationAPI } = require('../src/services/api');
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const { getByPlaceholderText, getByTestId } = render(
      <SupportAndLegalScreen navigation={mockNavigation} />
    );

    const emailInput = getByPlaceholderText('Email address');
    fireEvent.changeText(emailInput, 'farmer@dinasari.co.in');

    await act(async () => {
      fireEvent.press(getByTestId('arrow-forward'));
    });

    await waitFor(() => {
      expect(notificationAPI.subscribe).toHaveBeenCalledWith('farmer@dinasari.co.in');
      expect(alertSpy).toHaveBeenCalledWith(
        'Success',
        expect.stringContaining('Thank you for subscribing'),
        expect.any(Array)
      );
    });
  });
});
