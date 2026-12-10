import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import '@fontsource-variable/bricolage-grotesque/standard.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource-variable/shantell-sans/wght.css';
import './styles/digits.css';
import './styles/global.css';
import { MotionPreferenceProvider } from './lib/motionPreference';
import { DataProvider } from './data/DataProvider';
import { SessionMeterProvider } from './components/SessionMeter';
import { router } from './router';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionPreferenceProvider>
      <DataProvider>
        <SessionMeterProvider>
          <RouterProvider router={router} />
        </SessionMeterProvider>
      </DataProvider>
    </MotionPreferenceProvider>
  </StrictMode>,
);
