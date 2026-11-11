import courseJson from '../../../../generated/content/web-course.json';

/**
 * The course compiled into the web app: `web-course.json`, Section 0/1 only, whatever `APP_BUNDLE` says. Every later
 * unit is fetched at startup from the content packs deployed with the same build (packs/store.web.ts), so the entry
 * JS does not carry the whole course and each unit is cached by the browser on its own until its content changes.
 */
export const bundledCourseJson: unknown = courseJson;
