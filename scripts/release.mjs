import { readFileSync } from 'node:fs';

export const RELEASED = ['openwiz', 'wizskills'];

export function readVersions(file = new URL('../release.json', import.meta.url)) {
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8')); } catch (error) { throw new Error(`release.json: not readable as JSON: ${error.message}`); }
  return Object.fromEntries(RELEASED.map(name => {
    const version = data?.[name];
    if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`release.json: ${name} must be a released version like 0.1.4`);
    return [name, version];
  }));
}

export function fill(text, versions = readVersions()) {
  return text.replace(/\{\{([^{}]*)\}\}/g, (slot, name) => {
    if (!Object.hasOwn(versions, name)) throw new Error(`unknown release slot ${slot}: release.json fills ${RELEASED.map(field => `{{${field}}}`).join(' and ')}`);
    return versions[name];
  });
}
