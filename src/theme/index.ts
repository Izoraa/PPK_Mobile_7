const navy = '#132B48';
const gold = '#F2C94C';

export const colors = {
  primary: navy,
  primaryDark: '#0A1D34',
  primaryLight: '#EAF0F7',
  onPrimary: '#FFFFFF',
  brandSurface: navy,
  onBrand: '#FFFFFF',
  onBrandMuted: '#D3DFED',
  accent: gold,
  onAccent: navy,
  accentLight: '#FFF4D1',
  accentText: '#634600',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceSubtle: '#F8FAFC',
  card: '#FFFFFF',
  text: '#101828', // Brand Ink
  textMuted: '#5B6578', // Brand Slate Muted
  link: '#1D4ED8',
  border: '#E6EAF2', // Subtle Card Border
  borderStrong: '#C6D1DE',
  infoBg: '#EAF0F7',
  infoBorder: '#C3D4E7',
  infoText: navy,
  disabledBg: '#E6EAF2',
  disabledText: '#475467',
  scrim: 'rgba(16, 24, 40, 0.55)',
  success: '#12B76A',
  successBg: '#ECFDF3',
  successBorder: '#A6F4C5',
  successText: '#027A48',
  neutral: '#667085',
  neutralBg: '#F2F4F7',
  neutralBorder: '#D0D5DD',
  neutralText: '#344054',
  danger: '#D92D20',
  dangerAction: '#B42318',
  onDanger: '#FFFFFF',
  dangerBg: '#FEF3F2',
  dangerBorder: '#FECDCA',
  dangerText: '#B42318',
  warning: '#F79009',
  warningBg: '#FFFAEB',
  warningBorder: '#FEDF89',
  warningText: '#B54708',
};

export type Palette = typeof colors;

export const darkColors: Palette = {
  ...colors,
  primary: '#BBD9F4',
  primaryDark: '#E0EDF9',
  primaryLight: '#233B56',
  onPrimary: '#10253D',
  brandSurface: '#10253D',
  accentLight: '#403418',
  accentText: '#FFE39A',
  background: '#0D1826',
  surface: '#17283B',
  surfaceSubtle: '#132236',
  card: '#17283B',
  text: '#F2F5FC',
  textMuted: '#B5C0D4',
  link: '#9AC4FF',
  border: '#2C3950',
  borderStrong: '#52617B',
  infoBg: '#233B56',
  infoBorder: '#476680',
  infoText: '#BBD9F4',
  disabledBg: '#2A364B',
  disabledText: '#ACB8CA',
  scrim: 'rgba(0, 0, 0, 0.68)',
  success: '#70DBA4',
  successBg: '#15392D',
  successBorder: '#326850',
  successText: '#A3F1C6',
  neutral: '#B5C0D4',
  neutralBg: '#242F43',
  neutralBorder: '#485870',
  neutralText: '#D6DEED',
  danger: '#FEA79E',
  dangerAction: '#FFB4AA',
  onDanger: '#451512',
  dangerBg: '#492525',
  dangerBorder: '#84453E',
  dangerText: '#FFC2B8',
  warning: '#FFD071',
  warningBg: '#3B2D17',
  warningBorder: '#755727',
  warningText: '#FFDE98',
};

// Fixed contrast for assets whose pixels are independent of the app theme.
export const mediaColors = {
  logoBackground: '#FFFFFF',
  logoTile: '#FFF4D1',
  qrBackground: '#FFFFFF',
  cameraBackground: '#101828',
  cameraText: '#FFFFFF',
  cameraTextShadow: '#000000',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
};

export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
};

export const typography = {
  screenTitle: { fontSize: 26, lineHeight: 34, fontWeight: '700' },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 21 },
  caption: { fontSize: 12, lineHeight: 17 },
  control: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
} as const;

export const dimensions = {
  touchTarget: 48,
  formWidth: 480,
  panelWidth: 420,
  contentWidth: 800,
} as const;

export const shadows = {
  sm: {
    shadowColor: navy,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  lg: {
    shadowColor: navy,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 6,
  },
};
