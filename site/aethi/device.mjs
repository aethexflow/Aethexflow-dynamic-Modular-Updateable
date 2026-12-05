const key = 'aethexflow.aethi.device.v1';
const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let device;

export function getDevice() {
  if (device) return device;
  const id = crypto.randomUUID();
  try {
    const existing = localStorage.getItem(key);
    if (existing && validId.test(existing)) return device = { id: existing, persistent: true };
    localStorage.setItem(key, id);
    return device = { id, persistent: true };
  } catch {
    return device = { id, persistent: false };
  }
}
