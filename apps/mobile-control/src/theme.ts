import { Platform, useColorScheme } from "react-native";

export const TOUCH_TARGET_MIN = Platform.OS === "android" ? 48 : 44;

export interface AppThemeColors {
  // Alabaster / Dark Canvas Surfaces
  canvas: string;
  surface: string;
  surfaceLow: string;
  surfaceMid: string;
  surfaceHigh: string;
  surfaceHighest: string;
  surfaceSubtle: string;

  // Borders & Text
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  muted: string;

  // Deep Berry Brand Primary
  primary: string;
  primaryDark: string;
  primarySoft: string;
  inversePrimary: string;

  // Obsidian Contrast Surface
  header: string;
  headerSubtle: string;
  obsidian: string;
  obsidianCard: string;
  obsidianBorder: string;
  obsidianText: string;
  obsidianMuted: string;

  // Semantic Status (Stitch Exact)
  emerald: string;
  emeraldSoft: string;
  emeraldText: string;

  amber: string;
  amberSoft: string;
  amberText: string;
  amberBorder: string;

  danger: string;
  dangerSoft: string;
  dangerText: string;
  dangerBorder: string;

  // Obsidian status dots
  statusDotLive: string;
  statusDotPolling: string;
  statusDotOffline: string;

  violet: string;
  violetSoft: string;
  white: string;
  shadow: string;
  badgeOverlay: string;
  ripple: string;
  rippleOnPrimary: string;
}

export interface AppTheme {
  isDark: boolean;
  colors: AppThemeColors;
  radius: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    full: number;
  };
  shadow: {
    card: {
      shadowColor: string;
      shadowOffset: { width: number; height: number };
      shadowOpacity: number;
      shadowRadius: number;
      elevation: number;
    };
  };
}

const SHARED_RADIUS = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
};

export const lightTheme: AppTheme = {
  isDark: false,
  colors: {
    canvas: "#F7F9FF",
    surface: "#FFFFFF",
    surfaceLow: "#F1F4F9",
    surfaceMid: "#EBEEF3",
    surfaceHigh: "#E5E8EE",
    surfaceHighest: "#E0E3E8",
    surfaceSubtle: "#F1F4F9",

    border: "#C3C7CC",
    borderStrong: "#74777C",
    text: "#181C20",
    textSecondary: "#43474C",
    muted: "#5C6066",

    primary: "#780037",
    primaryDark: "#9D174D",
    primarySoft: "#FDE7EF",
    inversePrimary: "#FFB1C3",

    header: "#181C20",
    headerSubtle: "#262A2E",
    obsidian: "#181C20",
    obsidianCard: "#262A2E",
    obsidianBorder: "#43474C",
    obsidianText: "#EEF1F6",
    obsidianMuted: "#A8ABB1",

    emerald: "#15803D",
    emeraldSoft: "#DCFCE7",
    emeraldText: "#14532D",

    amber: "#B45309",
    amberSoft: "#FEF3C7",
    amberText: "#78350F",
    amberBorder: "#F5D08A",

    danger: "#BA1A1A",
    dangerSoft: "#FFDAD6",
    dangerText: "#93000A",
    dangerBorder: "#F5B5AF",

    statusDotLive: "#87D990",
    statusDotPolling: "#FDE68A",
    statusDotOffline: "#FFB4AB",

    violet: "#780037",
    violetSoft: "#FDE7EF",
    white: "#FFFFFF",
    shadow: "#181C20",
    badgeOverlay: "rgba(255,255,255,0.25)",
    ripple: "rgba(120, 0, 55, 0.14)",
    rippleOnPrimary: "rgba(255, 255, 255, 0.22)",
  },
  radius: SHARED_RADIUS,
  shadow: {
    card: {
      shadowColor: "#181C20",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 2,
      elevation: 1,
    },
  },
};

export const darkTheme: AppTheme = {
  isDark: true,
  colors: {
    canvas: "#101418",
    surface: "#1C2024",
    surfaceLow: "#262A2E",
    surfaceMid: "#313539",
    surfaceHigh: "#313539",
    surfaceHighest: "#3B4046",
    surfaceSubtle: "#262A2E",

    border: "#43474C",
    borderStrong: "#74777C",
    text: "#EEF1F6",
    textSecondary: "#A8ABB1",
    muted: "#A8ABB1",

    primary: "#9D174D",
    primaryDark: "#780037",
    primarySoft: "#3F1226",
    inversePrimary: "#FFB1C3",

    header: "#0B0F12",
    headerSubtle: "#181C20",
    obsidian: "#0B0F12",
    obsidianCard: "#181C20",
    obsidianBorder: "#43474C",
    obsidianText: "#EEF1F6",
    obsidianMuted: "#A8ABB1",

    emerald: "#85D78F",
    emeraldSoft: "#0A361A",
    emeraldText: "#A7F3D0",

    amber: "#FBBF24",
    amberSoft: "#3B2806",
    amberText: "#FDE68A",
    amberBorder: "#78350F",

    danger: "#FFB4AB",
    dangerSoft: "#4C1014",
    dangerText: "#FFDAD6",
    dangerBorder: "#93000A",

    statusDotLive: "#85D78F",
    statusDotPolling: "#FDE68A",
    statusDotOffline: "#FFB4AB",

    violet: "#9D174D",
    violetSoft: "#3F1226",
    white: "#FFFFFF",
    shadow: "#000000",
    badgeOverlay: "rgba(255,255,255,0.22)",
    ripple: "rgba(255, 177, 195, 0.18)",
    rippleOnPrimary: "rgba(255, 255, 255, 0.22)",
  },
  radius: SHARED_RADIUS,
  shadow: {
    card: {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.25,
      shadowRadius: 3,
      elevation: 1,
    },
  },
};

export const theme: AppTheme = lightTheme;

export function useAppTheme(): AppTheme {
  const scheme = useColorScheme();
  return scheme === "dark" ? darkTheme : lightTheme;
}
