import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Temporarily disabled components (not in use)
    ".temp-disabled/**",
  ]),
  // Prevent re-introducing schema barrel imports via @/lib/api
  // Schemas must be imported directly from their specific file to avoid
  // vitest --changed cascade (one schema change → all 957 tests).
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/api",
              importNames: [
                // books
                "bookStatusSchema", "createBookSchema", "updateBookSchema", "reorderBooksSchema",
                // ai / section-wizard / whiteboard
                "temperaturePresetSchema", "reasoningEffortSchema", "bookTypeSchema",
                "scribomateBookDataSchema", "aiBaseRequestSchema", "bookCreatorRequestSchema",
                "sectionContextSchema", "sectionWizardBaseSchema", "sectionWizardBeatsSchema",
                "sectionWizardDraftsSchema", "sectionWizardCritiqueSchema",
                "sectionWizardRewriteSchema", "sectionWizardRewriteFocusedSchema",
                "sectionWizardSummarySchema", "whiteboardBaseSchema", "whiteboardExtractDnaSchema",
                "whiteboardGenerateSeedSchema", "whiteboardExtractSchema",
                "whiteboardAdaptiveMessageSchema", "whiteboardGenerateBlurbSchema",
                "whiteboardGenerateStoryPreviewSchema", "whiteboardGenerateWildIdeasSchema",
                // purchases / referrals / compliance / admin
                "checkoutSchema", "couponValidateSchema", "purchaseInitiateSchema",
                "checkoutLsSchema", "purchaseConfirmSchema",
                "partnerStatusSchema", "commissionStatusSchema", "payoutMethodSchema",
                "payoutDetailsSchema", "partnerCreateSchema", "partnerUpdateSchema",
                "commissionActionSchema", "commissionUpdateSchema", "partnerCouponCodeSchema",
                "partnerCouponCreateSchema", "payoutProcessSchema", "referralCodeCreateSchema",
                "tosAcceptSchema", "adminCouponCreateSchema", "adminCouponUpdateSchema",
                "couponTypeSchema",
                // settings / world-lore / video / compression / text
                "imageGalleryQuerySchema", "worldLoreSchema", "worldLoreValidateRequestSchema",
                "worldLoreExtractFactsRequestSchema", "generateMomentVideoPromptRequestSchema",
                "initiateMomentVideoRequestSchema", "momentVideoHistoryParamsSchema",
                "compressEntityRequestSchema", "synonymRequestSchema",
                // illustration
                "extractCharactersUnifiedRequestSchema",
              ],
              message:
                "Import schemas directly from their specific file (e.g. '@/lib/api/schemas/ai.schema'), not from the '@/lib/api' barrel. This prevents vitest --changed from running all 900+ tests on every schema change.",
            },
          ],
        },
      ],
    },
  },
  // Custom rules for design token enforcement
  {
    files: ["src/**/*.tsx", "src/**/*.ts"],
    rules: {
      // Warn about hardcoded gray/white colors - use semantic tokens instead
      // Matches: bg-gray-*, text-gray-*, border-gray-*, bg-white, dark:bg-gray-*
      "no-restricted-syntax": [
        "warn",
        {
          selector: "Literal[value=/(?:bg-gray|text-gray|border-gray|bg-white|dark:bg-gray|dark:text-gray|dark:border-gray)/]",
          message: "Avoid hardcoded gray/white colors. Use semantic design tokens instead: bg-panel, bg-highlight, bg-surface, text-text-primary, text-text-secondary, text-text-muted, border-border. See docs/design-tokens.md",
        },
        // Forbid raw <img src={dynamicExpr}> — every user-owned media URL in
        // this codebase is either a GDrive fileId or a proxy URL, which the
        // browser can't fetch directly. Use <GDriveImage> / <GDriveAudio> /
        // <GDriveVideo> so the OAuth blob-cache + reconnect-banner path
        // runs. Literal-string src values (`<img src="/static/foo.png" />`)
        // are unaffected; only JSX expression containers trigger.
        //
        // Legitimate exceptions (Supabase/overlay URLs, data: URIs, admin
        // proxies) should use an inline `// eslint-disable-next-line` with
        // a one-liner explaining the source.
        {
          selector: "JSXOpeningElement[name.name='img'] > JSXAttribute[name.name='src'] > JSXExpressionContainer",
          message: "Use <GDriveImage src={…}> instead of raw <img src={…}> for user-owned media. A raw <img> bypasses the OAuth blob-cache — bare GDrive fileIds resolve as relative URLs → 404, and auth failures skip the reconnect banner. If the URL is an external/Supabase/data: source, add `// eslint-disable-next-line no-restricted-syntax` with a brief reason.",
        },
        // Force-Update-Gate: bare fetch('/api/...') bypasses apiFetch and skips
        // the X-Min-Client-Version header check → User mit alter PWA-Session
        // bekommt nach Breaking-Deploy keinen Force-Reload-Modal sondern einen
        // Crash. Alle internen API-Calls MÜSSEN apiFetch nutzen.
        // Legitime Ausnahme: apiFetch.ts selbst (intern via fetch implementiert).
        // Externe URLs (Supabase-Storage, Google APIs, etc.) sind unaffected,
        // weil der Selector nur auf Literals startend mit "/api/" matched.
        {
          selector: "CallExpression[callee.name='fetch'][arguments.0.type='Literal'][arguments.0.value=/^\\u002Fapi\\u002F/]",
          message: "Use apiFetch from @/lib/api/apiFetch for internal /api/* calls — bare fetch() skips the Force-Update version check.",
        },
        {
          selector: "CallExpression[callee.name='fetch'][arguments.0.type='TemplateLiteral'][arguments.0.quasis.0.value.cooked=/^\\u002Fapi\\u002F/]",
          message: "Use apiFetch from @/lib/api/apiFetch for internal /api/* calls — bare fetch() skips the Force-Update version check.",
        },
      ],
    },
  },
]);

export default eslintConfig;
