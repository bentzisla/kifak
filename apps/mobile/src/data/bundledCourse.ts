import courseJson from '../../../../generated/content/app-course.json';

/**
 * The course compiled into the iOS / Android app (`pnpm build-content`): `app-course.json`, the whole course unless
 * the build has `APP_BUNDLE=section1` (then Section 0/1 only, the rest arrives as downloaded packs).
 * The web app imports `bundledCourse.web.ts` instead.
 */
export const bundledCourseJson: unknown = courseJson;
