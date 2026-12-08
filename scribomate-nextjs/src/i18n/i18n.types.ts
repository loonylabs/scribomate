/**
 * i18n Type Definitions
 */

export type SupportedLanguage = 'en' | 'de';

/**
 * Translatable content - can be a translation key or direct string
 */
export interface Translatable {
  i18nKey: string;
  default?: string;
  params?: Record<string, string | number>;
}

export interface TranslationNamespace {
  common: CommonTranslations;
  auth: AuthTranslations;
  nav: NavTranslations;
  settings: SettingsTranslations;
  book: BookTranslations;
  whiteboard: WhiteboardTranslations;
  errors: ErrorTranslations;
}

export interface CommonTranslations {
  loading: string;
  save: string;
  cancel: string;
  delete: string;
  edit: string;
  create: string;
  confirm: string;
  close: string;
  back: string;
  next: string;
  previous: string;
  submit: string;
  search: string;
  filter: string;
  sort: string;
  refresh: string;
  retry: string;
  yes: string;
  no: string;
  ok: string;
  error: string;
  success: string;
  warning: string;
  info: string;
}

export interface AuthTranslations {
  login: string;
  logout: string;
  register: string;
  forgotPassword: string;
  resetPassword: string;
  email: string;
  password: string;
  confirmPassword: string;
  rememberMe: string;
  signInWith: string;
  signUpWith: string;
  orContinueWith: string;
  alreadyHaveAccount: string;
  dontHaveAccount: string;
  createAccount: string;
}

export interface NavTranslations {
  home: string;
  books: string;
  whiteboard: string;
  assistant: string;
  settings: string;
  profile: string;
  help: string;
  about: string;
}

export interface SettingsTranslations {
  title: string;
  subtitle: string;
  account: {
    title: string;
    manage: { title: string; desc: string };
    preferences: { title: string; desc: string };
  };
  billing: {
    title: string;
    credits: { title: string; desc: string };
    usage: { title: string; desc: string };
  };
  legal: {
    title: string;
    terms: { title: string; desc: string };
    privacy: { title: string; desc: string };
    imprint: { title: string; desc: string };
  };
  manage: string;
  badges: {
    new: string;
    beta: string;
    pro: string;
  };
}

export interface BookTranslations {
  title: string;
  newBook: string;
  continueBook: string;
  myBooks: string;
  bookTitle: string;
  chapter: string;
  section: string;
  page: string;
  generate: string;
  regenerate: string;
  export: string;
}

export interface WhiteboardTranslations {
  title: string;
  dialog: string;
  decomposition: string;
  wildIdeas: string;
  extraction: string;
  prompts: string;
  naming: string;
  start: string;
  continue: string;
  reset: string;
}

export interface ErrorTranslations {
  generic: string;
  network: string;
  unauthorized: string;
  forbidden: string;
  notFound: string;
  serverError: string;
  validationError: string;
  timeout: string;
  rateLimited: string;
}

export default TranslationNamespace;
