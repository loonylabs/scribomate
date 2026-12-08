/**
 * Target Age Group Configuration for Children's Books
 *
 * Defines age group options for the Whiteboard flow.
 * Children's books span ages 2-13, with vastly different writing
 * requirements per group. This config drives the UI picker and
 * prompt adaptation.
 *
 * Scope: Whiteboard flow only. Book Creator, Story Spark, Agent unaffected.
 */

/**
 * Valid target age groups for children's books.
 * These are the selectable values in the age group picker.
 */
export const TargetAgeGroup = {
  BoardBook: '2-3',
  PictureBook: '4-6',
  EarlyReader: '7-8',
  MiddleGrade: '9-11',
  UpperMiddleGrade: '12-13',
} as const;

export type TargetAgeGroup = (typeof TargetAgeGroup)[keyof typeof TargetAgeGroup];

/** Disabled pill hint for Young Adult (not selectable) */
export const YOUNG_ADULT_HINT_AGE = '14-17' as const;

/** All valid age group values */
export const VALID_TARGET_AGE_GROUPS: TargetAgeGroup[] = Object.values(TargetAgeGroup);

/** Type guard */
export function isValidTargetAgeGroup(value: string): value is TargetAgeGroup {
  return VALID_TARGET_AGE_GROUPS.includes(value as TargetAgeGroup);
}

/** Metadata for a single age group option */
export interface AgeGroupOption {
  value: TargetAgeGroup | typeof YOUNG_ADULT_HINT_AGE;
  labelDe: string;
  labelEn: string;
  publishingCategoryDe: string;
  publishingCategoryEn: string;
  disabled: boolean;
  tooltipDe?: string;
  tooltipEn?: string;
}

/**
 * All age group options including the disabled Young Adult hint.
 * Used by the AgeGroupSelector component.
 */
export const AGE_GROUP_OPTIONS: AgeGroupOption[] = [
  {
    value: TargetAgeGroup.BoardBook,
    labelDe: '2–3',
    labelEn: '2–3',
    publishingCategoryDe: 'Pappbilderbuch',
    publishingCategoryEn: 'Board book',
    disabled: false,
  },
  {
    value: TargetAgeGroup.PictureBook,
    labelDe: '4–6',
    labelEn: '4–6',
    publishingCategoryDe: 'Bilderbuch',
    publishingCategoryEn: 'Picture book',
    disabled: false,
  },
  {
    value: TargetAgeGroup.EarlyReader,
    labelDe: '7–8',
    labelEn: '7–8',
    publishingCategoryDe: 'Erstleser',
    publishingCategoryEn: 'Early reader',
    disabled: false,
  },
  {
    value: TargetAgeGroup.MiddleGrade,
    labelDe: '9–11',
    labelEn: '9–11',
    publishingCategoryDe: 'Mittelstufe',
    publishingCategoryEn: 'Middle grade',
    disabled: false,
  },
  {
    value: TargetAgeGroup.UpperMiddleGrade,
    labelDe: '12–13',
    labelEn: '12–13',
    publishingCategoryDe: 'Tween',
    publishingCategoryEn: 'Upper middle grade',
    disabled: false,
  },
  {
    value: YOUNG_ADULT_HINT_AGE,
    labelDe: '14–17',
    labelEn: '14–17',
    publishingCategoryDe: 'Jugendbuch',
    publishingCategoryEn: 'Young Adult',
    disabled: true,
    tooltipDe: 'Nutze den Buchtyp "Jugendbuch" für diese Zielgruppe',
    tooltipEn: 'Use the "Young Adult" book type for this age group',
  },
];
