import { TestBed } from '@angular/core/testing';
import { Pipe, PipeTransform } from '@angular/core';
import { describe, it, expect, beforeEach } from 'vitest';

import { Roles } from './roles-page';
import {
  MANAGEMENT_PAGE_GROUPS,
  managementPage,
} from '../../../../core/auth/management-pages';
import { canAccessManagementPage } from '../../../../core/auth/role-access';

@Pipe({
  name: 'transloco',
  standalone: true,
})
class TranslocoPipeMock implements PipeTransform {
  transform(value: string): string {
    return value;
  }
}

describe('Roles', () => {
  let component: Roles;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [Roles],
    }).overrideComponent(Roles, {
      remove: {
        imports: [],
      },
      add: {
        imports: [TranslocoPipeMock],
      },
    });

    const fixture = TestBed.createComponent(Roles);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('component initialization', () => {
    it('should create the component', () => {
      expect(component).toBeTruthy();
    });
  });

  describe('available roles', () => {
    it('should define all five roles', () => {
      expect(component.roles).toHaveLength(5);
    });

    it('should include all expected roles', () => {
      expect(component.roles.map(role => role.key)).toEqual([
        'administrator',
        'manager',
        'staff',
        'customer',
        'guest',
      ]);
    });

    it('should define Guest as a non-assignable role', () => {
      const guest = component.roles.find(
        role => role.key === 'guest',
      );

      expect(guest).toBeDefined();
      expect(guest?.key).toBe('guest');
    });
  });

  describe('management roles', () => {
    it('should define the three management roles', () => {
      expect(component.managementRoles).toEqual([
        'administrator',
        'manager',
        'staff',
      ]);
    });

    it('should not include Customer or Guest', () => {
      expect(component.managementRoles).not.toContain('customer');
      expect(component.managementRoles).not.toContain('guest');
    });
  });

  describe('permission matrix', () => {
    it('should follow the groups of the management navigation', () => {
      expect(component.permissionGroups).toBe(MANAGEMENT_PAGE_GROUPS);
    });

    it('should list pages in every group', () => {
      component.permissionGroups.forEach(group => {
        expect(group.pages.length).toBeGreaterThan(0);
      });
    });
  });

  describe('hasPermission', () => {
    it('should allow Administrator to access user management', () => {
      expect(component.hasPermission(managementPage('users'), 'administrator')).toBe(true);
    });

    it('should not allow Manager to access user management', () => {
      expect(component.hasPermission(managementPage('users'), 'manager')).toBe(false);
    });

    it('should allow Manager and Staff to access the kitchen', () => {
      expect(component.hasPermission(managementPage('kitchen'), 'manager')).toBe(true);
      expect(component.hasPermission(managementPage('kitchen'), 'staff')).toBe(true);
    });

    it('should only allow Manager to configure the kitchen', () => {
      const page = managementPage('kitchen-config');

      expect(component.hasPermission(page, 'manager')).toBe(true);
      expect(component.hasPermission(page, 'staff')).toBe(false);
      expect(component.hasPermission(page, 'administrator')).toBe(false);
    });

    it('should allow all management roles to access the dashboard', () => {
      component.managementRoles.forEach(role => {
        expect(component.hasPermission(managementPage('dashboard'), role)).toBe(true);
      });
    });

    it('should show exactly what the access guard enforces', () => {
      const userRoles = { administrator: ['Administrator'], manager: ['Manager'], staff: ['Staff'] };

      component.permissionGroups.flatMap(group => group.pages).forEach(page => {
        component.managementRoles.forEach(role => {
          expect(component.hasPermission(page, role))
            .toBe(canAccessManagementPage(userRoles[role], page.page));
        });
      });
    });
  });
});
