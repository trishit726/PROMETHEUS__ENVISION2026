/**
 * Strict monochrome design tokens for Spacecraft Anomaly Intelligence.
 * Only the 10 approved greyscale hex values are permitted anywhere in the app.
 */

export const PALETTE = {
  black: '#000000',
  void: '#0A0A0A',
  ink: '#111111',
  graphite: '#1A1A1A',
  rule: '#2A2A2A',
  ash: '#6B6B6B',
  silver: '#A3A3A3',
  mist: '#D4D4D4',
  paper: '#F2F2F2',
  white: '#FFFFFF',
};

export const FONTS = {
  display: '"Instrument Serif", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
};

export const MOTION = {
  easeOut: [0.16, 1, 0.3, 1],
  revealDuration: 0.65,
  lineDuration: 0.8,
  invertTransition: '120ms linear',
};

export const CHART_MONOCHROME = {
  dark: {
    bg: PALETTE.black,
    paper: PALETTE.void,
    grid: PALETTE.rule,
    axis: PALETTE.ash,
    text: PALETTE.silver,
    textStrong: PALETTE.white,
    series: [
      { color: PALETTE.white, dash: 'solid', width: 1.75 },
      { color: PALETTE.mist, dash: 'dash', width: 1.25 },
      { color: PALETTE.silver, dash: 'dot', width: 1.25 },
      { color: PALETTE.ash, dash: 'dashdot', width: 1.25 },
    ],
  },
  light: {
    bg: PALETTE.white,
    paper: PALETTE.paper,
    grid: PALETTE.mist,
    axis: PALETTE.ash,
    text: PALETTE.ash,
    textStrong: PALETTE.black,
    series: [
      { color: PALETTE.black, dash: 'solid', width: 1.75 },
      { color: PALETTE.graphite, dash: 'dash', width: 1.25 },
      { color: PALETTE.ash, dash: 'dot', width: 1.25 },
      { color: PALETTE.silver, dash: 'dashdot', width: 1.25 },
    ],
  },
};
