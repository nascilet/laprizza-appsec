import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { AuthService } from './auth.service';
import { PERMISSION_MATRIX, PermissionService, can, holdersOf, managementRolesWith } from './permissions';

// AA08 - operational permission matrix in the SPA.
describe('operational permission matrix', () => {
  it('should treat a user without roles as a guest', () => {
    expect(holdersOf(null)).toEqual(['Guest']);
    expect(holdersOf([])).toEqual(['Guest']);
  });

  it('should accept the role spellings of the management area', () => {
    expect(holdersOf(['Restaurant Staff', 'customer'])).toEqual(['Staff', 'Customer']);
  });

  it('should let guests and customers order, but not staff, managers or administrators', () => {
    expect(can(null, 'SUBMIT_OWN_ORDER')).toBe(true);
    expect(can(['Customer'], 'SUBMIT_OWN_ORDER')).toBe(true);
    expect(can(['Staff'], 'SUBMIT_OWN_ORDER')).toBe(false);
    expect(can(['Manager'], 'SUBMIT_OWN_ORDER')).toBe(false);
    expect(can(['Administrator'], 'SUBMIT_OWN_ORDER')).toBe(false);
  });

  it('should keep guests away from queues, planning, execution and the viewer', () => {
    for (const permission of ['VIEW_ORDERS_AND_QUEUE', 'MANAGE_PREPARATION_PLANS', 'VIEW_ACTIVE_PLAN',
      'RECORD_PREPARATION_PROGRESS', 'VIEW_KITCHEN_VIEWER'] as const) {
      expect(can(null, permission), permission).toBe(false);
    }
  });

  it('should keep the privacy policy and the public catalogue public', () => {
    expect(can(null, 'VIEW_PRIVACY_POLICY')).toBe(true);
    expect(can(null, 'VIEW_PUBLIC_CATALOGUE')).toBe(true);
  });

  it('should give administrators account management but no restaurant management', () => {
    expect(can(['Administrator'], 'MANAGE_ACCOUNTS')).toBe(true);

    for (const permission of ['MANAGE_CATALOGUE', 'MANAGE_KITCHEN_RESOURCES', 'MANAGE_PREPARATION_PLANS',
      'VIEW_ORDERS_AND_QUEUE', 'RECORD_PREPARATION_PROGRESS', 'VIEW_KITCHEN_VIEWER'] as const) {
      expect(can(['Administrator'], permission), permission).toBe(false);
    }
  });

  it('should let staff consult kitchen work and record progress, and only managers plan', () => {
    expect(can(['Staff'], 'VIEW_ORDERS_AND_QUEUE')).toBe(true);
    expect(can(['Staff'], 'RECORD_PREPARATION_PROGRESS')).toBe(true);
    expect(can(['Staff'], 'MANAGE_PREPARATION_PLANS')).toBe(false);
    expect(can(['Manager'], 'MANAGE_PREPARATION_PLANS')).toBe(true);
  });

  it('should list the management roles that hold a permission', () => {
    expect(managementRolesWith('VIEW_KITCHEN_VIEWER')).toEqual(['manager', 'staff']);
    expect(managementRolesWith('MANAGE_ACCOUNTS')).toEqual(['administrator']);
    expect(managementRolesWith('SUBMIT_OWN_ORDER')).toEqual([]);
  });

  it('should give every permission at least one holder', () => {
    Object.entries(PERMISSION_MATRIX).forEach(([permission, holders]) => {
      expect(holders.length, permission).toBeGreaterThan(0);
    });
  });

  it('should answer for the signed-in user and follow role changes', () => {
    const user = signal<{ roles: string[] } | null>({ roles: ['Manager'] });
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { user } }] });
    const permissions = TestBed.inject(PermissionService);

    expect(permissions.can('MANAGE_PREPARATION_PLANS')).toBe(true);

    user.set({ roles: ['Staff'] });
    expect(permissions.can('MANAGE_PREPARATION_PLANS')).toBe(false);

    user.set(null);
    expect(permissions.can('SUBMIT_OWN_ORDER')).toBe(true);
  });
});
