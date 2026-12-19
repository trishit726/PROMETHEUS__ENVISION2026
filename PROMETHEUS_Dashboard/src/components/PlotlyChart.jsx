import createPlotlyComponent from 'react-plotly.js/factory';
import Plotly from 'plotly.js-dist-min';

/**
 * Shared Plotly React component bound to plotly.js-dist-min so Vite
 * bundles cleanly without Node polyfills.
 */
const Plot = createPlotlyComponent(Plotly);

export { Plot };
