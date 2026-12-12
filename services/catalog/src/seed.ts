export const accessoryTypes = [
  { slug: "back-covers", category: "Back cover", name: "Back covers", description: "Slim back covers matched to device dimensions and camera cut-outs." },
  { slug: "protective-cases", category: "Case", name: "Protective cases", description: "Shock-absorbing rugged cases; verify exact model variant and button layout." },
  { slug: "tempered-glass", category: "Tempered glass", name: "Tempered glass", description: "Edge-to-edge or flat tempered glass matched to screen size and curvature." },
  { slug: "screen-protectors", category: "Screen protection", name: "Screen protectors", description: "Film and anti-glare protectors for flat, curved, or foldable displays." },
  { slug: "fast-chargers", category: "Charger", name: "Fast chargers", description: "Wall adapters matched to the phone's supported wired charging wattage." },
  { slug: "usb-cables", category: "USB cable", name: "USB cables", description: "Data and fast-charging cables matched to the phone's USB connector type." },
  { slug: "wireless-chargers", category: "Wireless charger", name: "Wireless chargers", description: "Qi / MagSafe-compatible pads for phones with wireless charging hardware." },
  { slug: "power-banks", category: "Power bank", name: "Power banks", description: "Portable battery packs sized for your phone's battery capacity and PD input." },
  { slug: "earphones", category: "Earphones", name: "Earphones", description: "Wired 3.5mm, USB-C, or true wireless earphones matched to your phone's ports." },
  { slug: "headphones", category: "Headphones", name: "Headphones", description: "Over-ear and on-ear Bluetooth or wired headphones." },
  { slug: "camera-protectors", category: "Camera protector", name: "Camera lens protectors", description: "Lens rings and glass guards sized for the rear camera module." },
  { slug: "car-chargers", category: "Car charger", name: "Car chargers", description: "12V/24V USB-C PD car adapters for fast on-road charging." },
  { slug: "magnetic-accessories", category: "Magnetic accessory", name: "Magnetic accessories", description: "Magnetic rings, wallets, and mounts for Qi2 / magnetic-case phones." },
  { slug: "gaming-accessories", category: "Gaming accessory", name: "Gaming accessories", description: "Clip-on coolers and controllers matched to device width and USB-C." },
  { slug: "smartphone-stands", category: "Stand", name: "Smartphone stands", description: "Desk and MagSafe-style stands compatible with any smartphone." },
] as const;

export type CompatibilityStatus =
  | "verified_compatible"
  | "manufacturer_listed"
  | "potentially_compatible"
  | "incompatible"
  | "unknown";

export function evaluateAccessoryCompatibility(
  attributes: Record<string, string>,
  wiredChargingW: number | null,
  accessorySlug: string,
): { compatibility: CompatibilityStatus; notes: string } {
  const usb = (attributes.usb_port ?? "").toLowerCase();
  const wireless = (attributes.wireless_charging ?? "").trim().toLowerCase();
  const jack = (attributes.headphone_jack ?? "").trim().toLowerCase();
  const hasDimensions = Boolean(attributes.height_mm && attributes.width_mm);

  switch (accessorySlug) {
    case "wireless-chargers": {
      if (!wireless) return { compatibility: "unknown", notes: "Wireless charging support not documented in source." };
      if (wireless === "no" || wireless === "none") {
        return { compatibility: "incompatible", notes: "Source indicates no wireless charging hardware." };
      }
      return { compatibility: "verified_compatible", notes: `Supports wireless charging (${attributes.wireless_charging}).` };
    }
    case "usb-cables": {
      if (usb.includes("type-c") || usb.includes("usb-c")) {
        return { compatibility: "verified_compatible", notes: `Uses ${attributes.usb_port}.` };
      }
      if (usb.includes("lightning")) {
        return { compatibility: "verified_compatible", notes: "Uses Apple Lightning connector (check MFi certification)." };
      }
      if (usb) return { compatibility: "potentially_compatible", notes: `Connector listed as ${attributes.usb_port}.` };
      return { compatibility: "unknown", notes: "USB connector type not documented." };
    }
    case "fast-chargers":
    case "car-chargers": {
      if (wiredChargingW !== null) {
        return {
          compatibility: "verified_compatible",
          notes: `Match adapter to >= ${wiredChargingW}W (${attributes.wired_charging || `${wiredChargingW}W`}).`,
        };
      }
      return { compatibility: "potentially_compatible", notes: "Charging wattage not specified; standard USB PD works safely." };
    }
    case "earphones": {
      if (jack === "yes" || jack.includes("3.5")) {
        return { compatibility: "verified_compatible", notes: "Includes 3.5mm audio jack plus Bluetooth support." };
      }
      if (jack === "no") {
        return { compatibility: "potentially_compatible", notes: "No 3.5mm jack — use Bluetooth or USB-C/Lightning audio." };
      }
      return { compatibility: "potentially_compatible", notes: "Bluetooth audio supported; verify wired port compatibility." };
    }
    case "back-covers":
    case "protective-cases":
    case "tempered-glass":
    case "screen-protectors":
    case "camera-protectors": {
      if (hasDimensions) {
        return {
          compatibility: "potentially_compatible",
          notes: `Search model-specific fit (${attributes.height_mm}×${attributes.width_mm} mm); confirm variant cut-outs.`,
        };
      }
      return { compatibility: "unknown", notes: "Confirm exact model name and variant cut-outs with seller." };
    }
    case "smartphone-stands":
    case "power-banks":
    case "headphones":
      return { compatibility: "potentially_compatible", notes: "Universally compatible; verify charging speed or audio codec." };
    default:
      return { compatibility: "potentially_compatible", notes: "Confirm physical fit and protocol support with seller." };
  }
}
