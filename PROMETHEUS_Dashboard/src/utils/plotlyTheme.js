import { CHART_MONOCHROME, FONTS, PALETTE } from '../styles/tokens';

/**
 * Shared monochrome Plotly theme helper.
 * Applies JetBrains Mono 10px, faint gridlines, black/white 1px hover labels,
 * transparent backgrounds, and minimal modebar with scrollZoom disabled.
 */
export function getPlotlyTheme(theme = 'dark') {
  const isLight = theme === 'light';
  const palette = isLight ? CHART_MONOCHROME.light : CHART_MONOCHROME.dark;

  return {
    isLight,
    palette,
    primary: isLight ? PALETTE.black : PALETTE.white,
    inverse: isLight ? PALETTE.white : PALETTE.black,
    muted: isLight ? PALETTE.ash : PALETTE.silver,
    hoverlabel: {
      bgcolor: isLight ? PALETTE.white : PALETTE.black,
      bordercolor: isLight ? PALETTE.black : PALETTE.white,
      font: {
        family: FONTS.mono,
        size: 10,
        color: isLight ? PALETTE.black : PALETTE.white,
      },
    },
    baseLayout: {
      autosize: true,
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: {
        family: FONTS.mono,
        size: 10,
        color: palette.text,
      },
    },
    axisDefaults: {
      linecolor: palette.grid,
      linewidth: 1,
      mirror: true,
      gridcolor: palette.grid,
      gridwidth: 1,
      zeroline: false,
      tickfont: {
        family: FONTS.mono,
        size: 10,
        color: palette.text,
      },
    },
    minimalConfig: {
      responsive: true,
      displaylogo: false,
      scrollZoom: false,
      displayModeBar: 'hover',
      modeBarButtonsToRemove: [
        'select2d',
        'lasso2d',
        'toImage',
        'autoScale2d',
        'hoverClosestCartesian',
        'hoverCompareCartesian',
        'toggleSpikelines',
        'zoomIn2d',
        'zoomOut2d',
      ],
    },
  };
}
