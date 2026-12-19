import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { TYPE_REFINEMENT_ENABLED } from './config.js';
import { FilterProvider } from './data/FilterContext.jsx';
import { LenisProvider } from './hooks/LenisContext.jsx';
import App from './App.jsx';
import './styles/globals.css';

if (TYPE_REFINEMENT_ENABLED) {
  document.documentElement.setAttribute('data-type-refine', 'true');
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LenisProvider>
        <FilterProvider>
          <App />
        </FilterProvider>
      </LenisProvider>
    </MotionConfig>
  </StrictMode>
);
