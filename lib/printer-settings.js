export const PRINTER_SETTINGS_KEY = "resto-printer-settings";

export const printerConnections = new Map();

export function readPrinterSettings() {
  if (typeof window === "undefined") return [];
  const saved = window.localStorage.getItem(PRINTER_SETTINGS_KEY);
  if (!saved) return [];
  const settings = JSON.parse(saved);
  if (!Array.isArray(settings)) throw new Error("Saved printer settings are invalid.");
  return settings;
}

export function savePrinterSettings(settings) {
  window.localStorage.setItem(PRINTER_SETTINGS_KEY, JSON.stringify(settings));
}
