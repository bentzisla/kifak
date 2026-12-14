import { describe, expect, it } from "vitest";
import { extraLessonOrder, type CourseBundle } from "./bundle";

const lesson = (id: string) => ({ id, type: "intro", newItems: [], reviewItems: [], exercises: [] });

// Only what the function reads: the course's sections, and the units on disk (given here out of course order; u04 has
// no content yet).
const bundle = {
  course: { sections: [{ units: [{ id: "u01" }, { id: "u02" }] }, { units: [{ id: "u03" }, { id: "u04" }] }] },
  units: [
    { id: "u03", lessonsData: [lesson("u03.l1")], extrasData: [lesson("u03.l2")] },
    { id: "u02", lessonsData: [lesson("u02.l1"), lesson("u02.l2")], extrasData: [lesson("u02.l4"), lesson("u02.l3")] },
    { id: "u01", lessonsData: [lesson("u01.l1")] },
  ],
} as unknown as CourseBundle;

describe("extraLessonOrder", () => {
  it("lists the extension lessons by the course's unit order, each unit's in the order of its `extras`, without the path lessons", () => {
    expect(extraLessonOrder(bundle)).toEqual(["u02.l4", "u02.l3", "u03.l2"]);
  });
});
