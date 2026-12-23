import { describe, expect, it } from 'vitest';

import en from '../../../../../public/i18n/en.json';
import pt from '../../../../../public/i18n/pt.json';
import { NOTICE_SECTIONS } from './privacy-notice-page';

type Sections = Record<string, Record<string, string>>;

describe('Privacy notice texts', () => {
  for (const [language, file] of [['en', en], ['pt', pt]] as const) {
    it(`should have a title and every paragraph in ${language}`, () => {
      const sections = file.privacyNotice.sections as Sections;

      for (const section of NOTICE_SECTIONS) {
        expect(sections[section.key]?.['title'], `${language} ${section.key}`).toBeTruthy();

        for (let paragraph = 1; paragraph <= section.paragraphs; paragraph++) {
          expect(sections[section.key]?.[`p${paragraph}`], `${language} ${section.key}.p${paragraph}`).toBeTruthy();
        }

        // No paragraph left in the file that the page would not show.
        expect(sections[section.key][`p${section.paragraphs + 1}`]).toBeUndefined();
      }
    });
  }
});
