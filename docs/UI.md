# UI review

Updated 7 December 2026 using [LLM UI Smells & How to Avoid Them](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb).

The workspace is organized around asking a question, reading the answer, checking sources and reopening a conversation. It uses system sans-serif type, neutral white/gray surfaces and one green accent for primary actions, links and focus. No fonts, animation libraries or other dependencies were added.

| Guideline                                        | Applied change                                                                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove decorative eyebrows                       | Sentence-case labels; removed the tiny uppercase slogan and tracking-spaced labels.                                                                                                               |
| Remove marketing copy                            | Replaced the large serif hero with “What would you like to know?”; removed sidebar and footer slogans.                                                                                            |
| Show meaningful state                            | Removed the permanent “Web + memory” badge. Loading, streaming, errors and interrupted-answer notices remain. The only pulsing indicator is shown during actual work and respects reduced motion. |
| Use purposeful containers                        | Replaced three-column suggestion/source cards with text actions and numbered source rows. Borders separate regions, form controls and inspectable details.                                        |
| Avoid the cream/serif counter-template           | White canvas, neutral gray sidebar, system sans-serif headings and readable body/metadata sizes. No gradients, blur, shadows or hover movement.                                                   |
| Keep icons functional                            | Retained navigation, search, send/stop, copy, delete and source-link icons; removed decorative sparkles, repeated chat glyphs and badge ornaments.                                                |
| Keep implementation details out of the workspace | Removed stack promotion and backend names from routine errors. Configuration instructions remain inside the explicit demo setup dialog. Relevant data-sharing information remains in About.       |

Home suggestions fill the composer and focus it; the user reviews the question before sending. Live suggestions no longer imply a pre-existing synthetic shortlist. Recorded demo content stays clearly disclosed. Source timestamps, original passages, account access limits and deletion warnings remain because they affect how users interpret evidence or retain their data.

## Executed checks

- TypeScript, production build and all 56 deterministic tests passed.
- Inspected home, conversation/recall and source-dialog screenshots through the in-app browser at the default desktop viewport (1280×720), then mobile viewports 390×844 and 320×568. Temporary viewport overrides were reset.
- Verified a suggestion fills the field without sending; clicked Send and inspected streamed/final recall with original context.
- Opened compact source rows and read the saved passage/timestamps; Escape dismissed the dialog.
- Checked mobile navigation/new thread, keyboard Enter submission and Stop. The interrupted-answer notice appeared.
- Measured document width against viewport width at 390px and 320px: no horizontal page overflow. The comparison table remained within its containing width.
- Inspected the narrow-screen setup dialog; content stays scrollable inside the viewport. No captured browser console errors.

Checks used a separate local demo copy without API credentials. No user conversations were deleted or changed, and no paid model/search requests were made for this UI verification. The existing live local server was left running. The checked-in Playwright scenarios were updated for the new labels and suggestion behavior, but the CLI suite was not executed; this record describes the interactive browser checks actually performed.

## Remaining limits

This is not a complete accessibility certification or screen-reader audit. Email sign-in, clipboard permissions, deletion and every browser/device combination were not re-tested. Search/answer quality is unchanged by the visual redesign; source rows and valid citation numbers do not establish factual support.
