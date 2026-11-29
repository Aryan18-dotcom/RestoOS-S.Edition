"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bluetooth, Plus, Printer, RefreshCw, Trash2, Usb, Wifi } from "lucide-react";
import {
  printerConnections,
  readPrinterSettings,
  savePrinterSettings,
} from "@/lib/printer-settings";

const functions = ["Counter", "Kitchen", "KOT"];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function createPrinter() {
  return {
    id: crypto.randomUUID(),
    name: "",
    function: "Counter",
    connectionType: "wired",
    enabled: true,
    queueName: "",
  };
}

export default function PrinterSettings() {
  const [printers, setPrinters] = useState([]);
  const [message, setMessage] = useState("");
  const [availablePrinters, setAvailablePrinters] = useState([]);
  const [discovering, setDiscovering] = useState(false);

  const discoverPrinters = useCallback(async () => {
    setDiscovering(true);
    try {
      const response = await fetch("/api/branch-manager/printers");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not discover printers");
      setAvailablePrinters(result.printers);
      setMessage(result.printers.length
        ? `Found ${result.printers.length} printer${result.printers.length === 1 ? "" : "s"} on the POS server.`
        : "No printers are installed on the POS server.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setDiscovering(false);
    }
  }, []);

  useEffect(() => {
    try {
      setPrinters(readPrinterSettings());
    } catch (error) {
      setMessage(error.message);
    }
    discoverPrinters();
  }, [discoverPrinters]);

  function updatePrinter(id, changes) {
    const existing = printers.find((printer) => printer.id === id);
    if (existing && changes.connectionType && changes.connectionType !== existing.connectionType) {
      const connection = printerConnections.get(id);
      connection?.device?.close().catch(() => { });
      connection?.characteristic?.service?.device?.gatt?.disconnect();
      printerConnections.delete(id);
    }
    setPrinters((current) => current.map((printer) =>
      printer.id === id ? { ...printer, ...changes } : printer,
    ));
  }

  function save() {
    try {
      savePrinterSettings(printers);
      setMessage("Printer settings saved.");
    } catch (error) {
      setMessage(`Could not save printer settings: ${error.message}`);
    }
  }

  async function connectPrinter(printer) {
    try {
      if (printer.connectionType === "wired") {
        if (!navigator.usb) throw new Error("WebUSB is unavailable. Use a supported Chromium browser over HTTPS.");
        const device = await navigator.usb.requestDevice({ filters: [] });
        await device.open();
        if (!device.configuration) await device.selectConfiguration(1);
        printerConnections.set(printer.id, { device });
        updatePrinter(printer.id, {
          name: printer.name || device.productName || "USB printer",
          vendorId: device.vendorId,
          productId: device.productId,
        });
      } else if (printer.connectionType === "bluetooth") {
        if (!navigator.bluetooth) throw new Error("Web Bluetooth is unavailable. Use a supported Chromium browser over HTTPS.");
        const device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: ["000018f0-0000-1000-8000-00805f9b34fb"],
        });
        const server = await device.gatt.connect();
        const services = await server.getPrimaryServices();
        let characteristic = null;
        for (const service of services) {
          const characteristics = await service.getCharacteristics();
          characteristic = characteristics.find((entry) =>
            entry.properties.write || entry.properties.writeWithoutResponse,
          );
          if (characteristic) break;
        }
        if (!characteristic) {
          device.gatt.disconnect();
          throw new Error("No writable printer characteristic was exposed by this device.");
        }
        printerConnections.set(printer.id, { characteristic });
        updatePrinter(printer.id, {
          name: printer.name || device.name || "Bluetooth printer",
          bluetoothDeviceId: device.id,
        });
      } else {
        throw new Error("Wi-Fi printers use the Windows/browser print dialog; connect the printer in Windows first.");
      }
      setMessage(`${printer.name || printer.function} connected. Save settings to keep this assignment.`);
    } catch (error) {
      setMessage(error.message);
    }
  }

  function removePrinter(id) {
    const connection = printerConnections.get(id);
    connection?.device?.close().catch(() => { });
    connection?.characteristic?.service?.device?.gatt?.disconnect();
    printerConnections.delete(id);
    setPrinters((current) => current.filter((printer) => printer.id !== id));
  }

  function printWifiTest(printer) {
    const testWindow = window.open("", "_blank", "width=500,height=600");
    if (!testWindow) {
      setMessage("Allow pop-ups to open the Windows/browser printer picker.");
      return;
    }
    testWindow.document.write(`<!doctype html><html><head><title>Printer test</title><style>body{font:18px Arial,sans-serif;text-align:center;padding:40px}</style></head><body><h1>Printer test</h1><p>${escapeHtml(printer.name || printer.queueName || "Wi-Fi printer")}</p><p>Function: ${escapeHtml(printer.function)}</p><script>window.onload=()=>window.print();window.onafterprint=()=>window.close();</script></body></html>`);
    testWindow.document.close();
  }

  return (
    <main className="min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <Link href="/pos" className="inline-flex items-center gap-2 text-sm font-semibold text-forest">
          <ArrowLeft size={17} /> Back to POS
        </Link>
        <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-forest">POS setup</p>
            <h1 className="mt-1 text-3xl font-bold">Printer settings</h1>
            <p className="mt-2 max-w-2xl text-sm text-black/55">
              Assign printers to Counter, Kitchen, or KOT. Add separate printers for different stations.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setPrinters((current) => [...current, createPrinter()])} className="inline-flex items-center gap-2 rounded-lg border border-black/10 bg-white px-4 py-2.5 text-sm font-semibold">
              <Plus size={17} /> Add printer
            </button>
            <button onClick={discoverPrinters} disabled={discovering} className="inline-flex items-center gap-2 rounded-lg border border-black/10 bg-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
              <RefreshCw size={16} className={discovering ? "animate-spin" : ""} /> {discovering ? "Finding…" : "Refresh printers"}
            </button>
          </div>
        </header>

        <section className="mt-6 rounded-2xl border border-black/10 bg-white p-5">
          <h2 className="font-bold">Printers detected on the POS server</h2>
          <p className="mt-1 text-xs text-black/50">These are Windows printer queues installed on the machine running this app.</p>
          {discovering ? (
            <p className="mt-3 text-sm text-black/55">Searching installed printer queues…</p>
          ) : availablePrinters.length ? (
            <ul className="mt-3 divide-y divide-black/5">
              {availablePrinters.map((printer) => (
                <li key={printer.deviceId} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span className="font-medium">{printer.name}</span>
                  {printer.paperSizes?.length > 0 && (
                    <span className="text-xs text-black/45">{printer.paperSizes.join(", ")}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-black/55">No installed printers were found.</p>
          )}
        </section>

        <section className="mt-6 space-y-4">
          {!printers.length && (
            <div className="rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center">
              <Printer className="mx-auto text-forest" size={28} />
              <p className="mt-3 font-semibold">No printers configured</p>
              <p className="mt-1 text-sm text-black/50">Add a printer and choose its function and connection method.</p>
            </div>
          )}
          {printers.map((printer) => (
            <article key={printer.id} className="rounded-2xl border border-black/10 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-paper text-forest">
                    {printer.connectionType === "wired" ? <Usb size={19} /> : printer.connectionType === "bluetooth" ? <Bluetooth size={19} /> : <Wifi size={19} />}
                  </div>
                  <div>
                    <h2 className="font-bold">{printer.name || "New printer"}</h2>
                    <p className="text-xs text-black/45">{printerConnections.has(printer.id) ? "Connected" : printer.connectionType === "wifi" ? "Windows print dialog" : "Not connected"}</p>
                  </div>
                </div>
                <button onClick={() => removePrinter(printer.id)} aria-label={`Remove ${printer.name || "printer"}`} className="rounded-lg p-2 text-black/45 hover:bg-red-50 hover:text-red-700">
                  <Trash2 size={17} />
                </button>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-black/55">
                  PRINTER NAME
                  <input value={printer.name} onChange={(event) => updatePrinter(printer.id, { name: event.target.value })} placeholder="e.g. Counter receipt printer" className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm text-ink" />
                </label>
                <label className="text-xs font-semibold text-black/55">
                  PRINT FUNCTION
                  <select value={printer.function} onChange={(event) => updatePrinter(printer.id, { function: event.target.value })} className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm text-ink">
                    {functions.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-black/55">
                  CONNECTION METHOD
                  <select value={printer.connectionType} onChange={(event) => updatePrinter(printer.id, { connectionType: event.target.value })} className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm text-ink">
                    <option value="wired">Wired (USB)</option>
                    <option value="bluetooth">Bluetooth</option>
                    <option value="wifi">Wi-Fi (Windows printer queue)</option>
                  </select>
                </label>
                {printer.connectionType === "wifi" ? (
                  <label className="text-xs font-semibold text-black/55">
                    WINDOWS PRINTER QUEUE
                    <select value={printer.queueName} onChange={(event) => updatePrinter(printer.id, { queueName: event.target.value })} className="mt-1 w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm text-ink">
                      <option value="">Select an installed printer</option>
                      {printer.queueName && !availablePrinters.some((installed) => installed.name === printer.queueName) && (
                        <option value={printer.queueName}>{printer.queueName} (not currently detected)</option>
                      )}
                      {availablePrinters.map((installed) => (
                        <option key={installed.deviceId} value={installed.name}>{installed.name}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="flex items-end gap-2">
                    <button onClick={() => connectPrinter(printer)} className="rounded-lg bg-forest px-4 py-2.5 text-sm font-bold text-white">
                      Connect {printer.connectionType === "wired" ? "USB" : "Bluetooth"} printer
                    </button>
                  </div>
                )}
              </div>
              {printer.connectionType === "wifi" && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-3">
                  <p className="max-w-2xl text-xs leading-5 text-black/60">
                    Wi-Fi printers are managed by Windows. The browser cannot call Get-Printer or scan the network; each print opens the system printer dialog, where you choose an installed queue. Automatic Wi-Fi printing and saved queue selection need a local print service.
                  </p>
                  <button onClick={() => printWifiTest(printer)} className="shrink-0 rounded-lg border border-black/10 bg-white px-3 py-2 text-xs font-semibold">
                    Test print
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>

        {message && <p role="status" className="mt-4 rounded-lg bg-white p-3 text-sm text-black/70">{message}</p>}
        <div className="sticky bottom-4 mt-6 flex justify-end">
          <button onClick={save} className="rounded-xl bg-forest px-6 py-3 text-sm font-bold text-white shadow-lg">Save printer settings</button>
        </div>
      </div>
    </main>
  );
}
