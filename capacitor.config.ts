import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.tributum.app",
  appName: "TRIBUTUM",
  webDir: "public",
  bundledWebRuntime: false,
  server: {
    androidScheme: "https",
  },
};

export default config;
