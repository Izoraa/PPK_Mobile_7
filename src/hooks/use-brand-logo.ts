import { useColorScheme } from '@/hooks/use-color-scheme';

const logos = {
  wordmark: {
    light: require('@/assets/logos/logo_LCI.png'),
    dark: require('@/assets/logos/logo_putih.png'),
  },
  symbol: {
    light: require('@/assets/logos/LCI_standalone.png'),
    dark: require('@/assets/logos/LCI_standalone_white.png'),
  },
};

export function useBrandLogo(variant: keyof typeof logos) {
  return logos[variant][useColorScheme()];
}
