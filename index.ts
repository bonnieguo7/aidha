import { registerRootComponent } from 'expo';

// Here rather than in a screen: iOS can start the app in the background, with no
// screens, to run the task this defines.
import './src/lib/departureFence';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
