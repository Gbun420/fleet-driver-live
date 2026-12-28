import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SettingsModal } from '@/components/SettingsModal';
import { DEFAULT_SETTINGS } from '@/config/constants';

const props = {
  settings: DEFAULT_SETTINGS,
  onClose: () => {}, onSaveSettings: async () => {}, onDataImported: () => {},
};

describe('settings modal', () => {
  it('does not cover the dashboard when closed', () => {
    expect(renderToStaticMarkup(<SettingsModal {...props} isOpen={false} />)).toBe('');
  });
  it('accepts displayed percentage units and reports fuel-adjusted effective share', () => {
    const html = renderToStaticMarkup(<SettingsModal {...props} isOpen settings={{
      ...DEFAULT_SETTINGS, vehicleProfile: 'hybrid', fuelDeductionRate: 0.1,
    }} />);
    expect(html).toContain('max="50"');
    expect(html).toContain('max="100"');
    expect(html).not.toContain('max="0.5"');
    expect(html).toContain('36% of passenger fares');
  });
});
