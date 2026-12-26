import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar, useColorScheme } from 'react-native';
import tokens from '@smartpantry/design-system/native';
import { Connection } from './Connection';

// Sprint 1 demonstriert den Wiederholungsfall ohne Backend-Zugriff (#46).
let attempt = 0;
const demoRequest: typeof fetch = async () => {
  const available = ++attempt > 1;
  await new Promise(resolve => setTimeout(resolve, 750));
  return new Response(JSON.stringify({ status: available ? 'UP' : 'DOWN' }),
    { status: available ? 200 : 503 });
};

export function App() {
  const dark = useColorScheme() === 'dark';
  const colors = tokens[dark ? 'dark' : 'light'];
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <Connection request={demoRequest} demo />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
