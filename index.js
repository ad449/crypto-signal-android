/**
 * index.js — React Native entry point
 * Registers the root component and handles background notification events
 */

import { AppRegistry } from 'react-native';
import notifee, { EventType } from '@notifee/react-native';
import App from './src/App';
import { name as appName } from './app.json';

// ── Background notification event handler ─────────────────────────────────────
// Called when user taps a notification while app is fully closed
notifee.onBackgroundEvent(async ({ type, detail }) => {
  const { notification, pressAction } = detail;

  if (type === EventType.ACTION_PRESS && pressAction?.id === 'dismiss') {
    // User dismissed — clear the notification
    if (notification?.id) {
      await notifee.cancelNotification(notification.id);
    }
  }
  // 'view' action and default press — let the app open naturally
});

// Register main component
AppRegistry.registerComponent(appName, () => App);
