import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Platform, StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-get-random-values';

import { startEngine, onEngineStatus, loadSignalsFromDB, checkOutcomes } from './engine/engineManager';
import SignalsScreen     from './screens/SignalsScreen';
import PerformanceScreen from './screens/PerformanceScreen';
import MarketScreen      from './screens/MarketScreen';
import DemoScreen        from './screens/DemoScreen';
import SettingsScreen    from './screens/SettingsScreen';
import type { EngineStatus } from './shared/types';
import { COLORS } from './shared/theme';

const Tab = createBottomTabNavigator();

const NAV_THEME = {
  dark: true,
  colors: {
    primary:      COLORS.accent,
    background:   COLORS.bg,
    card:         COLORS.surface,
    text:         COLORS.text,
    border:       COLORS.border,
    notification: COLORS.accent,
  },
};

function LoadingScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={{ fontSize: 32, marginBottom: 16 }}>📡</Text>
      <Text style={{ color: COLORS.text, fontSize: 20, fontWeight: '900', marginBottom: 8 }}>Crypto Signal Pro</Text>
      <Text style={{ color: COLORS.textMuted, fontSize: 13 }}>Loading candle data from Binance…</Text>
    </View>
  );
}

export default function App() {
  const [ready, setReady]           = useState(false);
  const [startupGrace, setGrace]    = useState(true);  // never show red for first 20s
  const [status, setStatus] = useState<EngineStatus>({
    connected: false, bootstrapped: false, pairs: 0, streams: 0,
    mode: 'SHORT', marketTrend: 'bearish', btcPrice: 0, lastUpdate: 0,
  });

  useEffect(() => {
    const init = async () => {
      const unsub = onEngineStatus(s => {
        setStatus(s);
        if (s.bootstrapped && !ready) setReady(true);
      });

      // Start engine — bootstraps in background
      await startEngine();
      await loadSignalsFromDB();

      // Show UI after 3s regardless (shows "warming up" state)
      setTimeout(() => setReady(true), 3000);
      // Clear startup grace after 20s
      setTimeout(() => setGrace(false), 20_000);

      // Check outcomes every 5 min
      const outcomeTimer = setInterval(() => checkOutcomes(), 5 * 60 * 1000);

      return () => {
        unsub();
        clearInterval(outcomeTimer);
      };
    };

    let cleanup: (() => void) | undefined;
    init().then(fn => { cleanup = fn; });
    return () => cleanup?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
      <LoadingScreen />
    </SafeAreaProvider>
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
        <NavigationContainer theme={NAV_THEME}>
          <Tab.Navigator
            screenOptions={({ route }) => ({
              headerShown: false,
              tabBarStyle: { backgroundColor: COLORS.surface, borderTopColor: COLORS.border, height: 60, paddingBottom: 8, paddingTop: 6 },
              tabBarActiveTintColor:   COLORS.accent,
              tabBarInactiveTintColor: COLORS.textMuted,
              tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
              tabBarIcon: ({ color, focused }) => {
                const icons: Record<string, string> = { Signals: '📡', Market: '🌍', Performance: '📊', Demo: '💹', Settings: '⚙️' };
                return (
                  <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: focused ? 22 : 20, opacity: focused ? 1 : 0.6 }}>{icons[route.name]}</Text>
                    {/* Live dot — green=live, yellow=loading, red=offline (only after grace) */}
                    {route.name === 'Signals' && (
                      <View style={{
                        position: 'absolute', top: -2, right: -6,
                        width: 7, height: 7, borderRadius: 4,
                        backgroundColor: status.bootstrapped
                          ? COLORS.profit
                          : startupGrace
                          ? COLORS.warning
                          : COLORS.loss,
                      }} />
                    )}
                  </View>
                );
              },
            })}
          >
            <Tab.Screen name="Signals"     component={SignalsScreen} />
            <Tab.Screen name="Market"      component={MarketScreen} />
            <Tab.Screen name="Performance" component={PerformanceScreen} />
            <Tab.Screen name="Demo"        component={DemoScreen} />
            <Tab.Screen name="Settings"    component={SettingsScreen} />
          </Tab.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({});
