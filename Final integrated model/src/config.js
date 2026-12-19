/**
 * Shared application configuration & constants.
 * Edit TEAM_NAME here to set your team name in the footer.
 */

export const TEAM_NAME = 'PROMETHUS';

/** Toggle between procedural SatelliteCanvasV2 (true) and legacy SatelliteCanvas (false). */
export const USE_SATELLITE_V2 = true;

/** Select procedural satellite version: 1 = legacy, 2 = V2, 3 = V3 aerospace detail. */
export const SATELLITE_VERSION = 3;

/** Multiplier for V3 satellite fitScale (1.0 restores baseline size, orbit included). */
export const SATELLITE_SCALE_BOOST = 1.12;

/** Step 1: +15% Lightformer reflection intensity and -0.05 bus roughness on V3. */
export const SATELLITE_SPECULAR_BOOST = true;

/** Step 2: Replace V2 THREE.Line wire with TubeGeometry (radius 0.008). */
export const V2_TUBE_HARNESS = true;

/** Step 3: Add 8 radial rear dish ribs and darker dish backing on V2. */
export const V2_DISH_RIBS = true;

/** Step 4: Upgrade V2 foil bump texture from 256px to 512px with softer irregular crinkles. */
export const V2_FOIL_BUMP_512 = true;

/** Step 5: Reduce active V3 orbit ring radius by ~8% (3.35 -> 3.08 * fitScale) for small screens. */
export const ORBIT_RING_COMPACT = true;

/** Step 6: Faint moving monochrome specular sheen across solar panels as satellite rotates. */
export const SOLAR_SHEEN_ENABLED = true;

/** Step 7: Raise InterludeBand image opacity to 0.6 with left-to-right dark gradient veil. */
export const INTERLUDE_ENHANCED_VEIL = true;

/** Step 8: 700ms one-time viewport fade-in for existing images (respects reduced motion). */
export const IMAGE_FADE_IN_ENABLED = true;

/** Step 9: Raise Hero Earth limb background opacity by +0.04 (0.20 -> 0.24 dark, 0.09 -> 0.13 light). */
export const HERO_LIMB_BOOST = true;

/** Hero background image mode: 'night-colour' | 'night' | 'limb'. */
export const HERO_BG_IMAGE = 'night-colour';

/** Step 10: Global typography CSS rules (balance, pretty, kerning, optical-sizing). */
export const TYPE_REFINEMENT_ENABLED = true;

/** Step 11: Raise lowest-contrast essential labels (chart notes, captions, section meta) from #6B6B6B to #A3A3A3. */
export const ESSENTIAL_LABEL_CONTRAST = true;

/** Step 12: Raise Hero cursor grid glow from 0.08 to 0.12 in dark theme only. */
export const HERO_GRID_GLOW_BOOST = true;

/** Step 13: Show 56px VIEW cursor outline when hovering Insights figures and Interlude image. */
export const CURSOR_VIEW_STATE = true;

/** Step 14: 180ms background-color and color transition on body/surfaces during theme toggle. */
export const THEME_TRANSITION_ENABLED = true;

/** Step 15: Sync Telemetry sticky filter bar top offset (56px <-> 0px) when TopNav hides on scroll. */
export const STICKY_FILTER_NAV_SYNC = true;

/** Toggle editorial monochrome imagery across Hero, Interlude, Insights, and Footer. */
export const IMAGES_ENABLED = true;

/** Toggle controlled colour treatment on photographs (Hero/Footer Earth night + cold blue CSS tint). */
export const IMAGE_COLOUR = true;

/** Default cold blue CSS tint opacity for Figure and Interlude photographs. */
export const IMAGE_TINT_OPACITY = 0.18;

/** Toggle subtle frosted glassmorphism on Hero info grid and Overview panels. */
export const GLASS_PANELS = true;

/** Toggle minimal seeded starfield layer in Hero and Footer (dark theme only). */
export const HERO_STARS = true;

/** Toggle transparent 3D satellite frame & WebGL canvas over the Hero Earth background. */
export const TRANSPARENT_SATELLITE_FRAME = true;

/** Toggle faint upper-right nebula depth layer behind the Footer Earth image (dark theme only). */
export const FOOTER_NEBULA = true;

/** Select footer background image: 'nebula' | 'earth'. */
export const FOOTER_IMAGE = 'nebula';

/** Toggle the 1.2s session-once mono intro curtain on initial visit. */
export const INTRO_ENABLED = true;

/** Single source of truth for the anomaly score threshold (0.00 - 1.00). */
export const ANOMALY_THRESHOLD = 0.7;

/**
 * Shared satellite health derivation used by both Overview and TopNav.
 */
export function computeHealthStatus(alerts = [], latestScore = 0) {
  let hasCrit = false;
  let hasHigh = false;
  for (let i = 0; i < alerts.length; i++) {
    if (alerts[i].severity === 'CRIT') hasCrit = true;
    else if (alerts[i].severity === 'HIGH') hasHigh = true;
  }

  if (hasCrit || latestScore >= 0.85) return 'CRITICAL';
  if (hasHigh || latestScore >= 0.5) return 'DEGRADED';
  return 'NOMINAL';
}
