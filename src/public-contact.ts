/**
 * Contact details and links the candidate chose to publish. They are the only email address and the only
 * Google Drive links allowed in answers (src/guard.ts) and in public files (scripts/check-profile.ts).
 */
export const CONTACT_EMAIL = "p4tryk.olszewski@gmail.com";
export const DEMO_VIDEOS = [
  "https://drive.google.com/file/d/1vI_lfZDGujkWo1trSiqg4PgjaW5W9eot/view?usp=sharing",
  "https://drive.google.com/file/d/1-ftYxQeX0qmaXe42tg6wjNAu2wJqieZq/view?usp=sharing",
] as const;
export const PUBLISHED = [CONTACT_EMAIL, ...DEMO_VIDEOS];
