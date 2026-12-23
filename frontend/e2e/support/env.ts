import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Reads the bootstrap accounts from backend/.env (the same file the back end
 * uses to create them on first start). Variables already set in the
 * environment win, so CI can supply them as secrets instead of a file.
 */
const BACKEND_ENV = resolve(__dirname, '../../../backend/.env');

function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};

  const values: Record<string, string> = {};

  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;

    values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }

  return values;
}

const fileValues = parseEnvFile(BACKEND_ENV);

function read(name: string): string {
  const value = process.env[name] ?? fileValues[name];

  if (!value) {
    throw new Error(
      `${name} is not set. Define it in backend/.env or in the environment.`
    );
  }

  return value;
}

export type Role =
  | 'administrator'
  | 'manager'
  | 'staff'
  | 'customer'
  | 'managerCustomer';

export interface Account {
  email: string;
  password: string;
  name: string;
}

const PREFIX: Record<Role, string> = {
  administrator: 'BOOTSTRAP_ADMINISTRATOR',
  manager: 'BOOTSTRAP_MANAGER',
  staff: 'BOOTSTRAP_STAFF',
  customer: 'BOOTSTRAP_CUSTOMER',
  managerCustomer: 'BOOTSTRAP_MANAGER_CUSTOMER'
};

export function account(role: Role): Account {
  const prefix = PREFIX[role];

  return {
    email: read(`${prefix}_EMAIL`),
    password: read(`${prefix}_PASSWORD`),
    name: read(`${prefix}_NAME`)
  };
}

export const ROLES = Object.keys(PREFIX) as Role[];

/** Saved session (cookies) of each role, produced by auth.setup.ts. */
export function storageStateFor(role: Role): string {
  return resolve(__dirname, `../../playwright/.auth/${role}.json`);
}
