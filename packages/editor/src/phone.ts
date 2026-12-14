/**
 * The Phone preview in the game pane: the game drawn on a real device's screen size (in CSS pixels, so the
 * player lays out exactly as it would there) and scaled to fit the pane. A device list, a custom size, and
 * a rotate button for games a phone can turn either way.
 */
import type { Orientation } from '@emaki/format';

/** A screen size in CSS pixels, held upright (w < h). */
export interface Device {
  id: string;
  name: string;
  w: number;
  h: number;
}

export const DEVICES: readonly Device[] = [
  { id: 'phone', name: 'Phone 19.5:9', w: 390, h: 844 },
  { id: 'android', name: 'Android 20:9', w: 412, h: 915 },
  { id: 'small', name: 'Small phone', w: 360, h: 780 },
  { id: 'phone-16-9', name: 'Phone 16:9', w: 375, h: 667 },
  { id: 'tablet-4-3', name: 'Tablet 4:3', w: 768, h: 1024 },
  { id: 'tablet-16-10', name: 'Tablet 16:10', w: 800, h: 1280 },
];
export const CUSTOM = 'custom';
export const MIN_SIDE = 200;
export const MAX_SIDE = 4000;

export interface PhoneSettings {
  on: boolean;
  device: string;
  custom: { w: number; h: number };
  /** Turned sideways, for games that run either way (a locked game ignores it). */
  sideways: boolean;
}

export const DEFAULTS: PhoneSettings = { on: false, device: 'phone', custom: { w: 390, h: 844 }, sideways: false };

const clampSide = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(MAX_SIDE, Math.max(MIN_SIDE, v))) : fallback;

/** Settings from storage, with anything missing or wrong replaced by the defaults. */
export function readSettings(json: string | null, legacyOn: string | null = null): PhoneSettings {
  let raw: Partial<PhoneSettings> = {};
  try { raw = json ? JSON.parse(json) as Partial<PhoneSettings> : {}; } catch { /* use the defaults */ }
  if (typeof raw !== 'object' || raw === null) raw = {};
  const device = typeof raw.device === 'string' && (raw.device === CUSTOM || DEVICES.some((d) => d.id === raw.device))
    ? raw.device : DEFAULTS.device;
  return {
    on: typeof raw.on === 'boolean' ? raw.on : legacyOn === 'on',
    device,
    custom: { w: clampSide(raw.custom?.w, DEFAULTS.custom.w), h: clampSide(raw.custom?.h, DEFAULTS.custom.h) },
    sideways: raw.sideways === true,
  };
}

/** Whether the screen is sideways: a locked game always runs its own way; any other turns as asked. */
export function isSideways(orientation: Orientation, settings: PhoneSettings): boolean {
  if (orientation === 'landscape') return true;
  if (orientation === 'portrait') return false;
  return settings.sideways;
}

/** The screen's size in CSS pixels, the way it's held. */
export function screenSize(settings: PhoneSettings, sideways: boolean): { w: number; h: number } {
  const d = settings.device === CUSTOM ? settings.custom : DEVICES.find((x) => x.id === settings.device) ?? DEVICES[0]!;
  const short = Math.min(d.w, d.h), long = Math.max(d.w, d.h);
  return sideways ? { w: long, h: short } : { w: short, h: long };
}

/** How much to scale a screen (with its bezel on each side) to fit the space, keeping a margin round it. */
export function fitScale(screen: { w: number; h: number }, space: { w: number; h: number }, bezel: number, margin: number): number {
  const s = Math.min((space.w - 2 * margin) / (screen.w + 2 * bezel), (space.h - 2 * margin) / (screen.h + 2 * bezel));
  return Math.max(0.05, s);
}

const STORE_KEY = 'emaki-editor:phone-preview';
/** Where the on/off switch was kept before devices came in. */
const LEGACY_KEY = 'emaki-editor:phone';
const BEZEL = 10;
const MARGIN = 12;

/** The Phone button, its options in the game pane's head, and the frame the player is mounted in. */
export class PhonePreview {
  private settings: PhoneSettings;
  private orientation: Orientation = 'any';
  private aspect = 16 / 9;
  private readonly options: HTMLElement;
  private readonly select: HTMLSelectElement;
  private readonly customBox: HTMLElement;
  private readonly customW: HTMLInputElement;
  private readonly customH: HTMLInputElement;
  private readonly rotate: HTMLButtonElement;
  private readonly size: HTMLElement;

  private readonly host: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly changed: () => void;

  constructor(host: HTMLElement, frame: HTMLElement, button: HTMLButtonElement, changed: () => void) {
    this.host = host;
    this.frame = frame;
    this.button = button;
    this.changed = changed;
    let stored: string | null = null, legacy: string | null = null;
    try { stored = localStorage.getItem(STORE_KEY); legacy = localStorage.getItem(LEGACY_KEY); } catch { /* storage unavailable */ }
    this.settings = readSettings(stored, legacy);

    this.options = document.createElement('span');
    this.options.className = 'phone-options';

    this.select = document.createElement('select');
    this.select.className = 'phone-device';
    this.select.title = 'Which screen to preview on, in CSS pixels';
    this.select.setAttribute('aria-label', 'Device');
    for (const d of DEVICES) this.select.append(new Option(`${d.name} · ${d.w}×${d.h}`, d.id));
    this.select.append(new Option('Custom size…', CUSTOM));
    this.select.addEventListener('change', () => this.set({ device: this.select.value }));

    this.customBox = document.createElement('span');
    this.customBox.className = 'phone-custom';
    const side = (label: string): HTMLInputElement => {
      const input = document.createElement('input');
      input.type = 'number';
      input.min = String(MIN_SIDE);
      input.max = String(MAX_SIDE);
      input.step = '1';
      input.setAttribute('aria-label', label);
      input.title = `${label} in CSS pixels (${MIN_SIDE}–${MAX_SIDE})`;
      input.addEventListener('change', () => this.set({
        custom: { w: clampSide(Number(this.customW.value), this.settings.custom.w), h: clampSide(Number(this.customH.value), this.settings.custom.h) },
      }));
      return input;
    };
    this.customW = side('Width');
    this.customH = side('Height');
    const times = document.createElement('span');
    times.textContent = '×';
    this.customBox.append(this.customW, times, this.customH);

    this.rotate = document.createElement('button');
    this.rotate.type = 'button';
    this.rotate.className = 'pane-toggle phone-rotate';
    this.rotate.innerHTML = '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M12 7a5 5 0 1 1-2-4M12 1v3H9" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    this.rotate.append('Rotate');
    this.rotate.addEventListener('click', () => this.set({ sideways: !this.settings.sideways }));

    this.size = document.createElement('span');
    this.size.className = 'phone-size';
    this.size.setAttribute('role', 'status');

    this.options.append(this.select, this.customBox, this.rotate, this.size);
    button.after(this.options);
    button.addEventListener('click', () => this.set({ on: !this.settings.on }));
    new ResizeObserver(() => this.scale()).observe(host);
    // Set up before the rest of the editor (and before any game): nothing on stage to tell yet.
    this.render(false);
  }

  /** The game's header changed: its orientation decides which way a locked game's screen is held. */
  setGame(orientation: Orientation, aspect: number): void {
    if (orientation === this.orientation && aspect === this.aspect) return;
    this.orientation = orientation;
    this.aspect = aspect;
    this.render();
  }

  private set(change: Partial<PhoneSettings>): void {
    this.settings = { ...this.settings, ...change };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.settings)); } catch { /* storage unavailable */ }
    this.render();
  }

  private render(notify = true): void {
    const { on } = this.settings;
    const sideways = isSideways(this.orientation, this.settings);
    this.button.setAttribute('aria-pressed', String(on));
    this.button.title = on ? 'Back to the game at its own shape' : 'Show the game on a phone or tablet screen';
    this.options.hidden = !on;
    this.frame.classList.toggle('phone', on);
    if (!on) {
      this.frame.style.removeProperty('width');
      this.frame.style.removeProperty('height');
      this.frame.style.removeProperty('--phone-scale');
      this.frame.style.setProperty('--frame-aspect', String(this.aspect));
      if (notify) this.changed();
      return;
    }
    this.select.value = this.settings.device;
    this.customBox.hidden = this.settings.device !== CUSTOM;
    this.customW.value = String(this.settings.custom.w);
    this.customH.value = String(this.settings.custom.h);
    const locked = this.orientation !== 'any';
    this.rotate.disabled = locked;
    this.rotate.setAttribute('aria-pressed', String(sideways));
    this.rotate.title = locked
      ? `This game is ${this.orientation} only (orientation: ${this.orientation}${this.orientation === 'landscape' ? ', or a canvas:' : ''}), so its phone app always runs ${sideways ? 'sideways' : 'upright'}`
      : sideways ? 'Hold the phone upright' : 'Turn the phone sideways';
    const screen = screenSize(this.settings, sideways);
    this.frame.style.width = `${screen.w}px`;
    this.frame.style.height = `${screen.h}px`;
    this.scale(notify);
  }

  /** Fit the screen into the pane: the player keeps the device's own size and is drawn smaller or larger. */
  private scale(notify = true): void {
    if (!this.settings.on) return;
    const screen = screenSize(this.settings, isSideways(this.orientation, this.settings));
    const cs = getComputedStyle(this.host);
    const space = {
      w: this.host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      h: this.host.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
    };
    if (space.w <= 0 || space.h <= 0) return;
    const s = fitScale(screen, space, BEZEL, MARGIN);
    this.frame.style.setProperty('--phone-scale', String(s));
    this.size.textContent = `${screen.w}×${screen.h} · ${Math.round(s * 100)}%`;
    if (notify) this.changed();
  }
}
