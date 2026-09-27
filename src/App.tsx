/**
 * App.tsx — Root component
 *
 * Handles:
 *  - Engine startup + loading screen during bootstrap
 *  - Notification permission request (Android 13+)
 *  - Bottom tab navigation (Signals / Performance / Settings)
 *  - Engine status passed down to all screens
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  Platform, Alert, PermissionsAndroid, StatusBar,
  View, StyleSheet,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import notifee from '@notifee/react-native';

import { startEngine, stopEngine, onEngineStatus } from './engine/engineManager';
import type { EngineStatus } from './engine/websocket';

import SignalsScreen     from './screens/SignalsScreen';
import PerformanceScreen from './screens/PerformanceScreen';
import SettingsScreen    from './screens/SettingsScreen';
import LoadingScreen     from './components/LoadingScreen';
import { COLORS, FONTS } from './shared/theme';

const Tab = createBottomTabNavigator();

export default function App() {
  const [engineStatus,  setEngineStatus]  = useState<EngineStatus>({
    connected: false, bootstrapped: false, pairs: 0, streams: 0, lastUpdate: 0,
  });
  const [appReady, setAppReady] = useState(false);

  // ── Request notification permission (Android 13+) ─────────────────────────
  const requestNotifPermission = useCallback(async () => {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
          {
            title:   'Enable Signal Notifications',
            message: 'Get instant alerts when high-confidence trading signals fire.',
            buttonPositive: 'Allow',
            buttonNegative: 'Not now',
          },
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          console.log('[App] Notification permission denied');
        }
      } catch (e) {
        console.warn('[App] Permission request error:', e);
      }
    }
    // iOS / Android <13 — notifee handles its own permission flow
    if (Platform.OS === 'ios') {
      await notifee.requestPermission();
    }
  }, []);

  // ── Start engine on mount ─────────────────────────────────────────────────
  useEffect(() => {
    const init = async () => {
      await requestNotifPermission();
      // Subscribe to engine status updates
      const unsub = onEngineStatus(s => {
        setEngineStatus(s);
        if (s.bootstrapped && !appReady) setAppReady(true);
      });
      // Start the engine (bootstraps in background, returns quickly)
      startEngine().catch(e => {
        console.error('[App] Engine start error:', e);
        Alert.alert(
          'Engine Error',
          'Failed to start trading engine. Check internet connection and restart.',
          [{ text: 'OK' }],
        );
      });
      // Show main UI after 3s even if not bootstrapped (shows warming-up state)
      setTimeout(() => setAppReady(true), 3000);
      return unsub;
    };

    let cleanup: (() => void) | undefined;
    init().then(fn => { cleanup = fn; });
    return () => {
      cleanup?.();
      stopEngine();
    };
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  // ── Show loading screen only for first ~3s ────────────────────────────────
  if (!appReady) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
        <LoadingScreen
          pairs={engineStatus.pairs}
          streams={engineStatus.streams}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
      <NavigationContainer theme={NAV_THEME}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown:    false,
            tabBarStyle:    styles.tabBar,
            tabBarActiveTintColor:   COLORS.accent,
            tabBarInactiveTintColor: COLORS.textMuted,
            tabBarLabelStyle: { ...FONTS.medium, fontSize: 11, marginBottom: 4 },
            tabBarIcon: ({ focused, color }) => (
              <TabIcon name={route.name} color={color} focused={focused}
                       engineStatus={engineStatus} />
            ),
          })}
        >
          <Tab.Screen
            name="Signals"
            component={SignalsScreen}
            options={{ tabBarLabel: 'Signals' }}
          />
          <Tab.Screen
            name="Performance"
            component={PerformanceScreen}
            options={{ tabBarLabel: 'Performance' }}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ tabBarLabel: 'Settings' }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

// ─── Tab icon ─────────────────────────────────────────────────────────────────
function TabIcon({ name, color, focused, engineStatus }: {
  name: string; color: string; focused: boolean; engineStatus: EngineStatus;
}) {
  const icons: Record<string, string> = {
    Signals:     '📡',
    Performance: '📊',
    Settings:    '⚙️',
  };
  const icon = icons[name] ?? '•';

  // Show status dot on Signals tab
  const showDot = name === 'Signals';
  const dotColor = engineStatus.connected && engineStatus.bootstrapped
    ? COLORS.profit
    : engineStatus.connected
    ? COLORS.warning
    : COLORS.loss;

  return (
    <View style={tabIconStyles.container}>
      <View>
        {/* eslint-disable-next-line react-native/no-inline-styles */}
        <View style={[tabIconStyles.iconBox, focused && { backgroundColor: COLORS.accent + '22' }]}>
          {/* Text emoji icon */}
          <View style={tabIconStyles.emoji}>
            {/* Plain colored box fallback if emoji doesn't render */}
          </View>
        </View>
      </View>
      {showDot && (
        <View style={[tabIconStyles.dot, { backgroundColor: dotColor }]} />
      )}
    </View>
  );
}

// ─── Navigation theme ─────────────────────────────────────────────────────────
const NAV_THEME = {
  dark: true,
  colors: {
    primary:        COLORS.accent,
    background:     COLORS.bg,
    card:           COLORS.surface,
    text:           COLORS.text,
    border:         COLORS.border,
    notification:   COLORS.accent,
  },
};

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  tabBar: {
    backgroundColor:  COLORS.surface,
    borderTopColor:   COLORS.border,
    borderTopWidth:   1,
    height:           60,
    paddingBottom:    8,
    paddingTop:       6,
    elevation:        0,
  },
});

const tabIconStyles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  iconBox:   { borderRadius: 8, padding: 4 },
  emoji:     { width: 22, height: 22 },
  dot:       { width: 6, height: 6, borderRadius: 3,
               position: 'absolute', top: -2, right: -4 },
});
